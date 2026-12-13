/* 独家御膳房 · 后台管理逻辑（极简版）
 * 只做四件事：上传照片、编辑名称、选择分类、添加备注。保存时一并提交到 GitHub。
 */
(function () {
  'use strict';

  var DRAFT_KEY = 'yushanfang_admin_draft_v1';
  var PHOTO_KEY = 'yushanfang_admin_photo_v1';
  var $ = function (id) { return document.getElementById(id); };
  var state = { data: null, current: null, search: '', pendingPhoto: null };

  function toast(msg, ms) {
    var old = document.querySelector('.toast'); if (old) old.remove();
    var el = document.createElement('div'); el.className = 'toast'; el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, ms || 2400);
  }
  function setMsg(text, ok) {
    var el = $('configMsg'); el.textContent = text; el.className = 'msg' + (ok ? ' ok' : '');
  }
  function catName(id) {
    var c = state.data && state.data.categories.find(function (x) { return x.id === id; });
    return c ? c.name : id;
  }

  /* ---------- 草稿 ---------- */
  function saveDraft() {
    if (!state.data) return;
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ data: state.data, currentId: state.current && state.current.id }));
      if (state.pendingPhoto) localStorage.setItem(PHOTO_KEY, state.pendingPhoto);
      else localStorage.removeItem(PHOTO_KEY);
    } catch (e) { /* 容量超限时静默 */ }
  }
  function loadDraft() {
    try {
      var d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
      if (d && d.data && Array.isArray(d.data.recipes)) {
        d.pendingPhoto = localStorage.getItem(PHOTO_KEY) || null;
        return d;
      }
    } catch (e) { /* noop */ }
    return null;
  }

  /* ---------- 配置 ---------- */
  function renderConfig() {
    var c = GitHub.config || {};
    $('cfgOwner').value = c.owner || '';
    $('cfgRepo').value = c.repo || '';
    $('cfgBranch').value = c.branch || 'main';
    $('cfgToken').value = c.token || '';
    updateRepoBadge();
  }
  function updateRepoBadge() {
    var badge = $('repoBadge');
    if (GitHub.isConfigured()) {
      badge.textContent = '已连接 ' + GitHub.config.owner + '/' + GitHub.config.repo;
      badge.className = 'repo-badge ok';
      $('pagesHint').textContent = '网站地址：' + GitHub.pagesUrl();
    } else {
      badge.textContent = '未连接 GitHub';
      badge.className = 'repo-badge';
      $('pagesHint').textContent = '未配置时仍可编辑，但提交需要配置 Token。';
    }
  }

  /* ---------- 列表 ---------- */
  function renderList() {
    var q = state.search.trim().toLowerCase();
    var list = state.data.recipes.filter(function (r) {
      return !q || (r.name || '').toLowerCase().indexOf(q) >= 0;
    });
    $('recipeCount').textContent = '(' + state.data.recipes.length + ')';
    $('recipeList').innerHTML = list.length ? list.map(function (r) {
      return '<div class="recipe-item' + (state.current && state.current.id === r.id ? ' active' : '') + '" data-id="' + r.id + '">' +
        '<span class="e">' + (r.emoji || '🍽️') + '</span>' +
        '<span class="n"><strong>' + escHtml(r.name) + '</strong><small>' + escHtml(catName(r.category)) + (r.photo ? ' · 📷' : '') + '</small></span></div>';
    }).join('') : '<p class="hint" style="padding:14px">没有匹配的菜</p>';
  }
  function escHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ---------- 表单 ---------- */
  function renderCategoryOptions() {
    $('fCategory').innerHTML = state.data.categories.map(function (c) {
      return '<option value="' + escHtml(c.id) + '">' + escHtml(c.emoji || '') + ' ' + escHtml(c.name) + '</option>';
    }).join('');
  }
  function renderPhotoPreview() {
    var r = state.current, box = $('photoPreview');
    var src = state.pendingPhoto || (r && r.photo);
    if (src) box.innerHTML = '<img src="' + escHtml(src) + '" alt="菜品照片">';
    else box.innerHTML = '<span>暂无照片</span>';
  }
  function fillForm() {
    var r = state.current;
    if (!r) {
      $('editTitle').textContent = '新增菜品';
      $('btnDelete').hidden = true;
      $('fName').value = ''; $('fDesc').value = '';
      if (state.data.categories[0]) $('fCategory').value = state.data.categories[0].id;
      renderPhotoPreview();
      return;
    }
    $('editTitle').textContent = '编辑：' + r.name;
    $('btnDelete').hidden = false;
    $('fName').value = r.name || '';
    $('fCategory').value = r.category || (state.data.categories[0] || {}).id || '';
    $('fDesc').value = r.description || '';
    renderPhotoPreview();
  }
  function syncFormToData() {
    var r = state.current; if (!r) return;
    r.name = $('fName').value.trim() || '未命名菜品';
    r.category = $('fCategory').value;
    r.description = $('fDesc').value.trim();
    saveDraft();
  }
  function selectRecipe(id) {
    syncFormToData();
    state.current = state.data.recipes.find(function (r) { return r.id === id; }) || null;
    state.pendingPhoto = null;
    fillForm(); renderList(); saveDraft();
  }

  /* ---------- 图片 ---------- */
  function isHeic(file) { return /heic|heif/i.test((file.type || '') + ' ' + (file.name || '')); }
  function compressImage(file, maxSize) {
    maxSize = maxSize || 1200;
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        var img = new Image();
        img.onload = function () {
          var scale = Math.min(1, maxSize / Math.max(img.width, img.height));
          var w = Math.max(1, Math.round(img.width * scale)), h = Math.max(1, Math.round(img.height * scale));
          var c = document.createElement('canvas'); c.width = w; c.height = h;
          c.getContext('2d').drawImage(img, 0, 0, w, h);
          resolve(c.toDataURL('image/jpeg', 0.82));
        };
        img.onerror = function () { reject(new Error('decode-failed')); };
        img.src = reader.result;
      };
      reader.onerror = function () { reject(new Error('read-failed')); };
      reader.readAsDataURL(file);
    });
  }
  function stagePhoto(file) {
    if (!state.current) { toast('请先选中或新增一道菜'); return; }
    if (isHeic(file)) toast('iPhone 的 HEIC 照片可能无法预览，请在相册里选「兼容 JPEG」或重新拍照', 5000);
    var label = $('btnGalleryPhoto'), old = label.textContent;
    label.textContent = '处理中…';
    compressImage(file).then(function (dataUrl) {
      label.textContent = old;
      state.pendingPhoto = dataUrl; renderPhotoPreview(); saveDraft();
      toast('照片已就绪，点「保存到 GitHub」后上传');
    }).catch(function (e) {
      label.textContent = old;
      toast(e.message === 'decode-failed' ? '这张图片无法预览（HEIC 请转 JPEG）' : '读取图片失败，请重试', 4500);
    });
  }
  function uploadPendingPhotos() {
    if (!state.pendingPhoto || !state.current) return Promise.resolve();
    var dish = state.current;
    var safe = String(dish.name || 'dish').replace(/[^\w\u4e00-\u9fa5-]/g, '_').slice(0, 40);
    var path = 'assets/food/' + safe + '-' + Date.now() + '.jpg';
    return GitHub.putImage(path, state.pendingPhoto, '上传照片：' + dish.name).then(function (res) {
      if (!res.ok) throw new Error('照片上传失败：' + res.error);
      dish.photo = path;
      state.pendingPhoto = null;
      try { localStorage.removeItem(PHOTO_KEY); } catch (e) { /* noop */ }
    });
  }

  /* ---------- 保存 / 刷新 ---------- */
  function saveToGithub() {
    if (!state.current) { toast('请先新增或选择一道菜'); return; }
    syncFormToData();
    if (!GitHub.isConfigured()) { toast('请先展开「连接设置」配置 GitHub', 4500); return; }
    var btn = $('btnSave'), oldLabel = btn.textContent;
    btn.textContent = '提交中…'; btn.disabled = true; $('saveTip').textContent = '正在处理照片…';
    uploadPendingPhotos().then(function () {
      var text = JSON.stringify(state.data, null, 2);
      $('saveTip').textContent = '正在提交…';
      return GitHub.getFile('data/recipes.json').then(function (r) {
        if (!r.ok && r.status !== 404) throw new Error(r.error);
        return GitHub.putTextWithSha('data/recipes.json', text,
          '更新菜品：' + (state.current ? state.current.name : 'Yan&Yao Bistro'), r.ok ? r.sha : null);
      });
    }).then(function (res) {
      btn.textContent = oldLabel; btn.disabled = false;
      if (!res.ok) { $('saveTip').textContent = '保存失败：' + res.error; toast('保存失败：' + res.error, 5000); return; }
      $('saveTip').textContent = '已提交 · ' + new Date().toLocaleString('zh-CN');
      localStorage.removeItem(DRAFT_KEY);
      Store.saveCache(state.data);
      renderPhotoPreview(); renderList();
      toast('已保存到 GitHub，网页端刷新后生效');
    }).catch(function (e) {
      btn.textContent = oldLabel; btn.disabled = false;
      $('saveTip').textContent = '保存失败：' + e.message;
      toast('保存失败：' + e.message, 5000);
    });
  }
  function reloadFromRepo() {
    if (!confirm('从仓库重新加载会覆盖当前未提交的编辑。确定继续？')) return;
    if (!GitHub.isConfigured()) {
      fetch('data/recipes.json?t=' + Date.now()).then(function (r) { return r.json(); })
        .then(applyLoaded).catch(function (e) { toast('加载失败：' + e.message); });
      return;
    }
    GitHub.getFile('data/recipes.json').then(function (r) {
      if (!r.ok) { toast('加载失败：' + r.error, 4000); return; }
      try { applyLoaded(JSON.parse(r.text)); } catch (e) { toast('仓库里的 JSON 解析失败'); }
    });
  }
  function applyLoaded(json) {
    state.data = json; state.current = null; state.pendingPhoto = null;
    Store.saveCache(json); localStorage.removeItem(DRAFT_KEY);
    renderCategoryOptions(); renderList(); fillForm();
    toast('已从仓库重新加载');
  }

  /* ---------- 事件 ---------- */
  function bindEvents() {
    $('toggleSetup').onclick = function () { $('setupBody').hidden = !$('setupBody').hidden; };
    $('saveConfig').onclick = function () {
      GitHub.saveConfig({
        owner: $('cfgOwner').value.trim(), repo: $('cfgRepo').value.trim(),
        branch: $('cfgBranch').value.trim() || 'main', token: $('cfgToken').value.trim()
      });
      updateRepoBadge(); setMsg('配置已保存在本机浏览器。', true);
    };
    $('testConfig').onclick = function () {
      GitHub.saveConfig({
        owner: $('cfgOwner').value.trim(), repo: $('cfgRepo').value.trim(),
        branch: $('cfgBranch').value.trim() || 'main', token: $('cfgToken').value.trim()
      });
      setMsg('正在测试…');
      GitHub.testConnection().then(function (r) {
        updateRepoBadge();
        if (r.ok) setMsg('连接成功：' + (r.data.full_name || 'OK'), true);
        else setMsg('连接失败：' + r.error);
      });
    };
    $('clearConfig').onclick = function () {
      if (!confirm('清除本机保存的 GitHub 配置？')) return;
      GitHub.clearConfig(); renderConfig(); setMsg('配置已清除。');
    };

    $('adminSearch').addEventListener('input', function (e) { state.search = e.target.value; renderList(); });
    $('recipeList').addEventListener('click', function (e) {
      var item = e.target.closest('.recipe-item');
      if (item) selectRecipe(item.getAttribute('data-id'));
    });
    $('btnAdd').onclick = function () {
      syncFormToData();
      var r = {
        id: 'dish_' + Date.now(), name: '新菜品',
        category: (state.data.categories[0] || {}).id || 'signature',
        emoji: '🍽️', photo: '', color: '#C0392B', description: '',
        ingredients: [], steps: [], tags: [], recommended: false,
        order: state.data.recipes.length + 1, rating: 0, editedAt: ''
      };
      state.data.recipes.push(r);
      state.current = r; state.pendingPhoto = null;
      fillForm(); renderList(); saveDraft();
      $('fName').focus(); $('fName').select();
      toast('已新增，填写后点保存到 GitHub');
    };
    $('btnDelete').onclick = function () {
      if (!state.current || !confirm('确定删除「' + state.current.name + '」？删除后仍需点保存才会生效。')) return;
      state.data.recipes = state.data.recipes.filter(function (r) { return r.id !== state.current.id; });
      state.current = null; state.pendingPhoto = null;
      fillForm(); renderList(); saveDraft();
      toast('已从列表移除，记得点保存');
    };

    ['fName', 'fCategory', 'fDesc'].forEach(function (id) {
      $(id).addEventListener('input', syncFormToData);
      $(id).addEventListener('change', syncFormToData);
    });

    $('btnChoosePhoto').onclick = function () { $('photoCapture').click(); };
    $('btnGalleryPhoto').onclick = function () { $('photoFile').click(); };
    $('photoFile').addEventListener('change', function (e) {
      if (e.target.files && e.target.files[0]) stagePhoto(e.target.files[0]);
      e.target.value = '';
    });
    $('photoCapture').addEventListener('change', function (e) {
      if (e.target.files && e.target.files[0]) stagePhoto(e.target.files[0]);
      e.target.value = '';
    });
    $('btnRemovePhoto').onclick = function () {
      if (!state.current) return;
      state.current.photo = ''; state.pendingPhoto = null;
      renderPhotoPreview(); saveDraft();
      toast('已移除照片，记得点保存');
    };
    $('btnReload').onclick = reloadFromRepo;
    $('btnSave').onclick = saveToGithub;
  }

  /* ---------- 启动 ---------- */
  GitHub.loadConfig();
  renderConfig();
  Store.init().then(function () {
    var draft = loadDraft();
    if (draft) {
      state.data = draft.data;
      state.current = state.data.recipes.find(function (r) { return r.id === draft.currentId; }) || null;
      state.pendingPhoto = draft.pendingPhoto || null;
      toast('已恢复上次未保存的编辑');
    } else {
      state.data = JSON.parse(JSON.stringify(Store.data));
    }
    renderCategoryOptions(); renderList(); fillForm(); bindEvents();
  });
})();
