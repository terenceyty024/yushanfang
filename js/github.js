/* 独家御膳房 · GitHub Contents API 封装
 * 配置仅保存在本机浏览器 localStorage，不会上传到任何第三方。
 */
(function (global) {
  'use strict';

  var CFG_KEY = 'yushanfang_github_v1';
  var API = 'https://api.github.com';

  function utf8B64(str) {
    var bytes = new TextEncoder().encode(str), bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }
  function b64Utf8(b64) {
    var bin = atob(String(b64).replace(/\s/g, '')), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  var GitHub = {
    config: null,

    loadConfig: function () {
      try { this.config = JSON.parse(localStorage.getItem(CFG_KEY) || 'null'); }
      catch (e) { this.config = null; }
      return this.config;
    },
    saveConfig: function (cfg) {
      this.config = cfg;
      localStorage.setItem(CFG_KEY, JSON.stringify(cfg));
    },
    clearConfig: function () {
      this.config = null;
      localStorage.removeItem(CFG_KEY);
    },
    isConfigured: function () {
      var c = this.config;
      return !!(c && c.owner && c.repo && c.token);
    },

    _headers: function () {
      var c = this.config || {};
      var h = { 'Accept': 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
      if (c.token) h['Authorization'] = 'Bearer ' + c.token;
      return h;
    },

    request: function (path, options) {
      var self = this;
      options = options || {};
      var url = API + path;
      if (options.params) {
        var qs = Object.keys(options.params).map(function (k) {
          return encodeURIComponent(k) + '=' + encodeURIComponent(options.params[k]);
        }).join('&');
        url += (path.indexOf('?') >= 0 ? '&' : '?') + qs;
      }
      var init = { method: options.method || 'GET', headers: self._headers() };
      if (options.body) {
        init.headers['Content-Type'] = 'application/json';
        init.body = JSON.stringify(options.body);
      }
      // 国内访问 GitHub 可能很慢甚至不通：加超时，避免一直转圈像"没反应"
      var controller = null, timer = null;
      if (typeof AbortController !== 'undefined') {
        controller = new AbortController();
        init.signal = controller.signal;
        timer = setTimeout(function () { controller.abort(); }, 15000);
      }
      function clearTimer() { if (timer) { clearTimeout(timer); timer = null; } }
      return fetch(url, init).then(function (res) {
        clearTimer();
        return res.text().then(function (text) {
          var data = null;
          try { data = text ? JSON.parse(text) : null; } catch (e) { data = { message: text }; }
          if (!res.ok) {
            var msg = data && data.message ? data.message : ('HTTP ' + res.status);
            if (res.status === 401) msg = 'Token 无效或已过期（401）';
            if (res.status === 403) msg = '权限不足或触发频率限制（403）';
            if (res.status === 404) msg = '仓库不存在，或 Token 没有该仓库权限（404）';
            return { ok: false, error: msg, status: res.status };
          }
          return { ok: true, data: data, status: res.status };
        });
      }).catch(function (err) {
        clearTimer();
        var name = err && err.name ? err.name : '';
        var detail = err && err.message ? err.message : String(err || '');
        if (name === 'AbortError') {
          return { ok: false, error: '连接超时（15 秒）：国内访问 GitHub 可能不通，请换 WiFi/手机热点后重试' };
        }
        return { ok: false, error: '网络请求失败：' + detail + '（国内访问 GitHub 可能不稳，可换 WiFi/热点重试）' };
      });
    },

    testConnection: function () {
      var c = this.config || {};
      return this.request('/repos/' + encodeURIComponent(c.owner) + '/' + encodeURIComponent(c.repo));
    },

    getFile: function (path) {
      var c = this.config || {};
      return this.request('/repos/' + encodeURIComponent(c.owner) + '/' + encodeURIComponent(c.repo) +
        '/contents/' + path, { params: { ref: c.branch || 'main' } })
        .then(function (r) {
          if (!r.ok) return r;
          return { ok: true, sha: r.data.sha, text: b64Utf8(r.data.content), data: r.data };
        });
    },

    putText: function (path, text, message) {
      var c = this.config || {};
      var body = { message: message || 'Update via 独家御膳房', content: utf8B64(text), branch: c.branch || 'main' };
      return this.request('/repos/' + encodeURIComponent(c.owner) + '/' + encodeURIComponent(c.repo) +
        '/contents/' + path, { method: 'PUT', body: body });
    },

    putTextWithSha: function (path, text, message, sha) {
      var c = this.config || {};
      var body = { message: message || 'Update via 独家御膳房', content: utf8B64(text), branch: c.branch || 'main' };
      if (sha) body.sha = sha;
      return this.request('/repos/' + encodeURIComponent(c.owner) + '/' + encodeURIComponent(c.repo) +
        '/contents/' + path, { method: 'PUT', body: body });
    },

    // 一次提交多个文件：多张照片 + JSON 只产生一个 commit，避免逐个排队和版本号冲突
    // files: [{ path:'assets/food/x.jpg', content:'<base64>' }, ...]
    commitFiles: function (files, message) {
      var self = this, c = this.config || {};
      var branch = c.branch || 'main';
      var base = '/repos/' + encodeURIComponent(c.owner) + '/' + encodeURIComponent(c.repo);
      var headSha = '', baseTree = '';
      return self.request(base + '/git/ref/heads/' + branch).then(function (r) {
        if (!r.ok) throw new Error(r.error || '读取分支失败');
        headSha = r.data.object.sha;
        return self.request(base + '/git/commits/' + headSha);
      }).then(function (r) {
        if (!r.ok) throw new Error(r.error || '读取提交失败');
        baseTree = r.data.tree.sha;
        var chain = Promise.resolve(), tree = [];
        (files || []).forEach(function (f) {
          chain = chain.then(function () {
            return self.request(base + '/git/blobs', {
              method: 'POST', body: { content: f.content, encoding: 'base64' }
            }).then(function (br) {
              if (!br.ok) throw new Error(br.error || '写入文件失败：' + f.path);
              tree.push({ path: f.path, mode: '100644', type: 'blob', sha: br.data.sha });
            });
          });
        });
        return chain.then(function () { return tree; });
      }).then(function (tree) {
        return self.request(base + '/git/trees', {
          method: 'POST', body: { base_tree: baseTree, tree: tree }
        });
      }).then(function (r) {
        if (!r.ok) throw new Error(r.error || '创建文件树失败');
        return self.request(base + '/git/commits', {
          method: 'POST',
          body: { message: message || '批量更新', tree: r.data.sha, parents: [headSha] }
        });
      }).then(function (r) {
        if (!r.ok) throw new Error(r.error || '创建提交失败');
        var newSha = r.data.sha;
        return self.request(base + '/git/refs/heads/' + branch, {
          method: 'PATCH', body: { sha: newSha, force: false }
        }).then(function (rr) {
          if (!rr.ok) throw new Error(rr.error || '更新分支失败（可能有并发提交，请重试）');
          return { ok: true, sha: newSha };
        });
      });
    },

    // dataUrl: 'data:image/jpeg;base64,xxxx'
    putImage: function (path, dataUrl, message) {
      var c = this.config || {};
      var content = String(dataUrl).split(',')[1] || '';
      var body = { message: message || 'Upload image via 独家御膳房', content: content, branch: c.branch || 'main' };
      return this.request('/repos/' + encodeURIComponent(c.owner) + '/' + encodeURIComponent(c.repo) +
        '/contents/' + path, { method: 'PUT', body: body });
    },

    rawUrl: function (path) {
      var c = this.config || {};
      return 'https://raw.githubusercontent.com/' + c.owner + '/' + c.repo + '/' + (c.branch || 'main') + '/' + path;
    },

    pagesUrl: function () {
      var c = this.config || {};
      return 'https://' + c.owner + '.github.io/' + c.repo + '/';
    }
  };

  global.GitHub = GitHub;
})(window);
