/* 独家御膳房 · 后台管理逻辑
 * 手机上可直接拍照/选图编辑菜谱：选图先本地压缩预览，点保存时随菜谱一起提交。
 */
(function () {
  'use strict';

  var DRAFT_KEY = 'yushanfang_admin_draft_v1';
  var PHOTO_KEY = 'yushanfang_admin_photo_v1';
  var $ = function (id) { return document.getElementById(id); };
  var state = { data: null, current: null, search: '', pendingPhoto: null };

  function toast(msg, ms) {
    var old = document.querySelector('.toast');
    if (old) old.remove();
    var el = document.createElement('div'); el.className = 'toast'; el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, ms || 2400);
  }
  function setMsg(text, ok) {
    var el = $('configMsg'); el.textContent = text; el.className = 'msg' + (ok ? ' ok' : '');
  }
  function lines(text) {
    return String(text || '').split(/\n/).map(function (s) { return s.trim(); }).filter(Boolean);
  }
  function splitTags(text) {
    return String(text || '').split(/[,，、]/).map(function (s) { return s.trim(); }).filter(Boolean);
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

  /* ---------- 配置区 ---------- */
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
      var c = GitHub.config;
      badge.textContent = '已连接 ' + c.owner + '/' + c.repo;
      badge.className = 'repo-badge ok';
      $('pagesHint').textContent = '网站地址：' + GitHub.pagesUrl();
    } else {
      badge.textContent = '未连接 GitHub';
      badge.className = 'repo-badge';
      $('pagesHint').textContent = '未配置时仍可编辑菜谱和选图，但提交需要配置 Token。';
    }
  }

  /* ---------- 列表 ---------- */
  function renderList() {
    var q = state.search.trim().toLowerCase();
    var list = state.data.recipes.filter(function (r) {
      return !q || (r.name || '').toLowerCase().indexOf(q) >= 0 || (r.description || '').toLowerCase().indexOf(q) >= 0;
    });
    $('recipeCount').textContent = '(' + state.data.recipes.length + ')';
    $('recipeList').innerHTML = list.length ? list.map(function (r) {
      return '<div class="recipe-item' + (state.current && state.current.id === r.id ? ' active' : '') + '" data-id="' + r.id + '">' +
        '<span class="e">' + (r.emoji || '🍽️') + '</span>' +
        '<span class="n"><strong>' + r.name + '</strong><small>' + catName(r.category) + (r.recommended ? ' · ★招牌' : '') + (r.photo ? ' · 📷' : '') + '</small></span></div>';
    }).join('') : '<p class="hint" style="padding:14px">没有匹配的菜</p>';
  }

  /* ---------- 编辑表单 ---------- */
  function renderCategoryOptions() {
    $('fCategory').innerHTML = state.data.categories.map(function (c) {
      return '<option value="' + c.id + '">' + c.emoji + ' ' + c.name + '</option>';
    }).join('');
  }

  function renderPhotoPreview() {
    var r = state.current;
    var box = $('photoPreview');
    var status = $('photoStatus');
    var src = state.pendingPhoto || (r && r.photo);
    if (src) {
      box.innerHTML = '<img src="' + src + '" alt="菜品照片">';
      if (status) {
        status.textContent = state.pendingPhoto ? '（新照片待上传 · 点保存后生效）' : '（已保存 · 点保存后更新）';
        status.style.color = state.pendingPhoto ? '#c0392b' : '';
      }
    } else {
      box.innerHTML = '<span>暂无照片</span>';
      if (status) { status.textContent = '（可拍照或从相册选图，点保存时一起上传）'; status.style.color = ''; }
    }
  }

  function fillForm() {
    var r = state.current;
    if (!r) {
      $('editTitle').textContent = '编辑菜谱';
      $('btnDelete').hidden = true;
      $('fName').value = ''; $('fEmoji').value = ''; $('fColor').value = '#C0392B';
      $('fTags').value = ''; $('fOrder').value = '1'; $('fDesc').value = '';
      $('fRecommended').checked = false; $('fIngredients').value = ''; $('fSteps').value = '';
      renderPhotoPreview();
      return;
    }
    $('editTitle').textContent = '编辑：' + r.name;
    $('btnDelete').hidden = false;
    $('fName').value = r.name || '';
    $('fCategory').value = r.category || state.data.categories[0].id;
    $('fEmoji').value = r.emoji || '';
    $('fColor').value = /^#[0-9a-fA-F]{6}$/.test(r.color || '') ? r.color : '#C0392B';
    $('fTags').value = (r.tags || []).join(', ');
    $('fOrder').value = r.order || 1;
    $('fDesc').value = r.description || '';
    $('fRecommended').checked = !!r.recommended;
    $('fIngredients').value = (r.ingredients || []).join('\n');
    $('fSteps').value = (r.steps || []).join('\n');
    renderPhotoPreview();
  }

  function syncFormToData() {
    var r = state.current;
    if (!r) return;
    r.name = $('fName').value.trim() || '未命名菜品';
    r.category = $('fCategory').value;
    r.emoji = $('fEmoji').value.trim() || '🍽️';
    r.color = $('fColor').value || '#C0392B';
    r.tags = splitTags($('fTags').value);
    r.order = parseInt($('fOrder').value, 10) || 1;
    r.description = $('fDesc').value.trim();
    r.recommended = $('fRecommended').checked;
    r.ingredients = lines($('fIngredients').value);
    r.steps = lines($('fSteps').value);
    saveDraft();
  }

  function selectRecipe(id) {
    syncFormToData();
    var next = state.data.recipes.find(function (r) { return r.id === id; }) || null;
    // 待上传照片跟随目标菜，切换时清空（避免串到别的菜）
    state.pendingPhoto = null;
    state.current = next;
    try { var saved = localStorage.getItem(PHOTO_KEY + '_' + id); if (saved) state.pendingPhoto = saved; } catch (e) { /* noop */ }
    fillForm();
    renderList();
    saveDraft();
  }

  /* ---------- 图片 ---------- */
  function isHeic(file) {
    return /heic|heif/i.test((file.type || '') + ' ' + (file.name || ''));
  }

  function compressImage(file, maxSize) {
    maxSize = maxSize || 1200;
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        var img = new Image();
        img.onload = function () {
          var scale = Math.min(1, maxSize / Math.max(img.width, img.height));
          var w = Math.max(1, Math.round(img.width * scale));
          var h = Math.max(1, Math.round(img.height * scale));
          var c = document.createElement('canvas');
          c.width = w; c.height = h;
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

  // 选图/拍照：仅本地压缩暂存并预览，不上传
  function stagePhoto(file) {
    if (!state.current) { toast('请先选中或新增一道菜'); return; }
    if (isHeic(file)) {
      toast('iPhone 的 HEIC 照片可能无法预览，请在相册里选「兼容 JPEG」或重新拍照', 5000);
    }
    var label = $('btnChoosePhoto');
    var old = label.textContent;
    label.textContent = '处理中…';
    compressImage(file).then(function (dataUrl) {
      label.textContent = old;
      state.pendingPhoto = dataUrl;
      renderPhotoPreview();
      saveDraft();
      toast('照片已就绪，点「保存到 GitHub」后上传');
    }).catch(function (e) {
      label.textContent = old;
      var msg = e.message === 'decode-failed'
        ? '这张图片无法预览（HEIC 等格式请转 JPEG 后再选）'
        : '读取图片失败，请重试';
      toast(msg, 4500);
    });
  }

  // 保存前把所有待上传照片推到仓库，返回菜名->路径 的映射处理
  function uploadPendingPhotos() {
    if (!state.pendingPhoto || !state.current) return Promise.resolve();
    var dish = state.current;
    var safe = String(dish.name || 'dish').replace(/[^\w\u4e00-\u9fa5-]/g, '_').slice(0, 40);
    var path = 'assets/food/' + safe + '-' + Date.now() + '.jpg';
    return GitHub.putImage(path, state.pendingPhoto, '上传照片：' + dish.name).then(function (res) {
      if (!res.ok) throw new Error('照片上传失败：' + res.error);
      dish.photo = path;
      state.pendingPhoto = null;
      try { localStorage.removeItem(PHOTO_KEY); localStorage.removeItem(PHOTO_KEY + '_' + dish.id); } catch (e) { /* noop */ }
    });
  }

  /* ---------- 导入 / 导出 / 保存 ---------- */
  function exportJson() {
    syncFormToData();
    var text = JSON.stringify(state.data, null, 2);
    var blob = new Blob([text], { type: 'application/json;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'recipes.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    toast('已导出 recipes.json');
  }

  function importJson(file) {
    var reader = new FileReader();
    reader.onload = function () {
      var raw;
      try { raw = JSON.parse(reader.result); }
      catch (e) { toast('JSON 格式错误'); return; }
      if (!raw || !Array.isArray(raw.recipes)) { toast('文件里没有 recipes 列表'); return; }
      if (!confirm('导入将覆盖当前编辑区的数据（尚未提交到 GitHub）。确定继续？')) return;
      raw.meta = Object.assign({}, state.data.meta, raw.meta || {});
      raw.categories = Array.isArray(raw.categories) && raw.categories.length ? raw.categories : state.data.categories;
      raw.recipes.forEach(function (r, i) {
        r.id = r.id || ('imported_' + i);
        r.name = r.name || '未命名菜品';
        r.category = r.category || raw.categories[0].id;
        r.emoji = r.emoji || '🍽️';
        r.photo = r.photo || '';
        r.color = r.color || '#C0392B';
        r.description = r.description || '';
        r.tags = Array.isArray(r.tags) ? r.tags : (typeof r.tags === 'string' ? splitTags(r.tags) : []);
        r.ingredients = Array.isArray(r.ingredients) ? r.ingredients : lines(r.ingredients);
        r.steps = Array.isArray(r.steps) ? r.steps : lines(r.steps);
        r.recommended = !!r.recommended;
        r.order = typeof r.order === 'number' ? r.order : i + 1;
      });
      state.data = raw;
      state.current = null;
      state.pendingPhoto = null;
      renderCategoryOptions(); renderList(); fillForm(); saveDraft();
      toast('已导入 ' + raw.recipes.length + ' 道菜，确认无误后点保存到 GitHub');
    };
    reader.readAsText(file, 'utf-8');
  }

  function saveToGithub() {
    syncFormToData();
    if (!GitHub.isConfigured()) {
      toast('请先配置 GitHub，或用「导出」手动替换 data/recipes.json', 4500);
      return;
    }
    var btn = $('btnSave');
    var oldLabel = btn.textContent;
    btn.textContent = '提交中…'; btn.disabled = true;
    $('saveTip').textContent = '正在处理照片…';

    uploadPendingPhotos().then(function () {
      var text = JSON.stringify(state.data, null, 2);
      $('saveTip').textContent = '正在提交菜谱…';
      return GitHub.getFile('data/recipes.json').then(function (r) {
        if (!r.ok && r.status !== 404) throw new Error(r.error);
        return GitHub.putTextWithSha('data/recipes.json', text,
          '更新菜谱：' + (state.current ? state.current.name : '独家御膳房'), r.ok ? r.sha : null);
      });
    }).then(function (res) {
      btn.textContent = oldLabel; btn.disabled = false;
      if (!res.ok) {
        $('saveTip').textContent = '保存失败：' + res.error;
        toast('保存失败：' + res.error, 5000);
        return;
      }
      $('saveTip').textContent = '已提交 · ' + new Date().toLocaleString('zh-CN');
      localStorage.removeItem(DRAFT_KEY);
      try { localStorage.removeItem(PHOTO_KEY); } catch (e) { /* noop */ }
      Store.saveCache(state.data);
      renderPhotoPreview();
      renderList();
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
        .then(function (json) { applyLoaded(json); }).catch(function (e) { toast('加载失败：' + e.message); });
      return;
    }
    GitHub.getFile('data/recipes.json').then(function (r) {
      if (!r.ok) { toast('加载失败：' + r.error, 4000); return; }
      try { applyLoaded(JSON.parse(r.text)); }
      catch (e) { toast('仓库里的 JSON 解析失败'); }
    });
  }
  function applyLoaded(json) {
    state.data = json;
    state.current = null;
    state.pendingPhoto = null;
    Store.saveCache(json);
    localStorage.removeItem(DRAFT_KEY);
    try { localStorage.removeItem(PHOTO_KEY); } catch (e) { /* noop */ }
    renderCategoryOptions(); renderList(); fillForm();
    toast('已从仓库重新加载');
  }

  /* ---------- 事件 ---------- */
  function bindEvents() {
    $('toggleSetup').onclick = function () { $('setupBody').hidden = !$('setupBody').hidden; };

    $('saveConfig').onclick = function () {
      GitHub.saveConfig({
        owner: $('cfgOwner').value.trim(),
        repo: $('cfgRepo').value.trim(),
        branch: $('cfgBranch').value.trim() || 'main',
        token: $('cfgToken').value.trim()
      });
      updateRepoBadge();
      setMsg('配置已保存在本机浏览器。', true);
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
        id: 'dish_' + Date.now(), name: '新菜品', category: state.data.categories[0].id,
        emoji: '🍽️', photo: '', color: '#C0392B', description: '', ingredients: [], steps: [],
        tags: [], recommended: false, order: state.data.recipes.length + 1
      };
      state.data.recipes.push(r);
      state.current = r;
      state.pendingPhoto = null;
      fillForm(); renderList(); saveDraft();
      $('fName').focus(); $('fName').select();
      toast('已新增，填写后点保存到 GitHub');
    };
    $('btnDelete').onclick = function () {
      if (!state.current || !confirm('确定删除「' + state.current.name + '」？删除后仍需点保存才会生效。')) return;
      state.data.recipes = state.data.recipes.filter(function (r) { return r.id !== state.current.id; });
      state.current = null;
      state.pendingPhoto = null;
      fillForm(); renderList(); saveDraft();
      toast('已从列表移除，记得点保存');
    };

    ['fName', 'fCategory', 'fEmoji', 'fColor', 'fTags', 'fOrder', 'fDesc', 'fRecommended', 'fIngredients', 'fSteps']
      .forEach(function (id) { $(id).addEventListener('input', syncFormToData); $(id).addEventListener('change', syncFormToData); });

    // 拍照 / 相册选图：都先本地暂存预览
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
      state.current.photo = '';
      state.pendingPhoto = null;
      renderPhotoPreview(); saveDraft();
      toast('已移除照片，记得点保存');
    };

    $('btnExport').onclick = exportJson;
    $('btnImport').onclick = function () { $('importFile').click(); };
    $('importFile').addEventListener('change', function (e) {
      if (e.target.files && e.target.files[0]) importJson(e.target.files[0]);
      e.target.value = '';
    });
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
    renderCategoryOptions();
    renderList();
    fillForm();
    bindEvents();
  });
})();
