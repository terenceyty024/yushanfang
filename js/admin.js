/* 独家御膳房 · 后台管理逻辑
 * 菜品增删改 + 分类管理（新建/改名/删除/菜品迁移） + 一菜多图；
 * 所有改动先存草稿，点「保存到 GitHub」时统一提交。
 */
(function () {
  'use strict';

  var DRAFT_KEY = 'yushanfang_admin_draft_v1';
  var PHOTO_KEY = 'yushanfang_admin_photos_v2';
  var LEGACY_PHOTO_KEY = 'yushanfang_admin_photo_v1';
  var $ = function (id) { return document.getElementById(id); };
  var state = {
    data: null,
    current: null,
    search: '',
    catFilter: '',
    migrateIndex: -1,
    pendingPhotos: [],
    removedPhotos: [],
    visiblePhotos: []
  };

  function toast(msg, ms) {
    var old = document.querySelector('.toast'); if (old) old.remove();
    var el = document.createElement('div'); el.className = 'toast'; el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, ms || 2500);
  }
  function setMsg(text, ok) {
    var el = $('configMsg'); el.textContent = text; el.className = 'msg' + (ok ? ' ok' : '');
  }
  function catName(id) {
    var c = state.data && state.data.categories.find(function (x) { return x.id === id; });
    return c ? c.name : '未分类';
  }
  function catCount(id) {
    return state.data.recipes.filter(function (r) { return r.category === id; }).length;
  }
  function escHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ---------- 数据兼容：photo -> photos ---------- */
  function getPhotos(r) {
    if (!r) return [];
    var arr = Array.isArray(r.photos) ? r.photos.filter(Boolean).slice() : [];
    if (!arr.length && r.photo) arr = [r.photo];
    return arr;
  }
  function ensureDataShape(data) {
    if (!data) return;
    if (!Array.isArray(data.categories)) data.categories = [];
    if (!Array.isArray(data.recipes)) data.recipes = [];
    data.recipes.forEach(function (r) {
      r.photos = getPhotos(r);
      r.photo = r.photos[0] || '';
    });
  }
  function stampOf(data) {
    var m = data && data.meta ? data.meta : {};
    var n = Date.parse(m.savedAt || m.updatedAt || '');
    return isNaN(n) ? 0 : n;
  }
  function utf8B64(str) {
    var bytes = new TextEncoder().encode(str), bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  /* ---------- 草稿 ---------- */
  function saveDraft() {
    if (!state.data) return;
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({
        data: state.data,
        currentId: state.current && state.current.id,
        pendingPhotos: state.pendingPhotos,
        removedPhotos: state.removedPhotos
      }));
      if (state.pendingPhotos.length) localStorage.setItem(PHOTO_KEY, JSON.stringify(state.pendingPhotos));
      else localStorage.removeItem(PHOTO_KEY);
      localStorage.removeItem(LEGACY_PHOTO_KEY);
    } catch (e) { /* 容量超限时静默，照片仍保留在内存中 */ }
  }
  function loadDraft() {
    try {
      var d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
      if (!d || !d.data || !Array.isArray(d.data.recipes)) return null;
      ensureDataShape(d.data);
      d.pendingPhotos = Array.isArray(d.pendingPhotos) ? d.pendingPhotos : [];
      d.removedPhotos = Array.isArray(d.removedPhotos) ? d.removedPhotos : [];
      if (!d.pendingPhotos.length) {
        var saved = null;
        try { saved = JSON.parse(localStorage.getItem(PHOTO_KEY) || 'null'); } catch (e) { saved = null; }
        if (Array.isArray(saved)) d.pendingPhotos = saved;
        else {
          var legacy = localStorage.getItem(LEGACY_PHOTO_KEY);
          if (legacy) d.pendingPhotos = [legacy];
        }
      }
      return d;
    } catch (e) { return null; }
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

  /* ---------- 菜品列表 + 分类筛选 ---------- */
  function renderCatFilter() {
    if (state.catFilter && !state.data.categories.some(function (c) { return c.id === state.catFilter; })) {
      state.catFilter = '';
    }
    var html = '<button type="button" class="cat-filter-chip' + (!state.catFilter ? ' active' : '') +
      '" data-filter="">全部 <span>' + state.data.recipes.length + '</span></button>';
    state.data.categories.forEach(function (c) {
      html += '<button type="button" class="cat-filter-chip' + (state.catFilter === c.id ? ' active' : '') +
        '" data-filter="' + escHtml(c.id) + '">' + escHtml(c.emoji || '') + ' ' + escHtml(c.name) +
        ' <span>' + catCount(c.id) + '</span></button>';
    });
    $('catFilter').innerHTML = html;
  }
  function renderList() {
    var q = state.search.trim().toLowerCase();
    var list = state.data.recipes.filter(function (r) {
      var catOk = !state.catFilter || r.category === state.catFilter;
      var qOk = !q || (r.name || '').toLowerCase().indexOf(q) >= 0;
      return catOk && qOk;
    });
    $('recipeCount').textContent = '(' + list.length + (list.length !== state.data.recipes.length ? '/' + state.data.recipes.length : '') + ')';
    $('recipeList').innerHTML = list.length ? list.map(function (r) {
      var photos = getPhotos(r);
      var n = photos.length;
      return '<div class="recipe-item' + (state.current && state.current.id === r.id ? ' active' : '') + '" data-id="' + escHtml(r.id) + '">' +
        (photos.length
          ? '<span class="e"><img src="' + escHtml(photos[0]) + '" alt="菜品照片"></span>'
          : '<span class="e placeholder">' + (r.emoji || '🍽️') + '</span>') +
        '<span class="n"><strong>' + escHtml(r.name) + '</strong><small>' + escHtml(catName(r.category)) +
        (n ? ' · 📷' + n : '') + '</small></span></div>';
    }).join('') : '<p class="hint" style="padding:14px">没有匹配的菜</p>';
  }

  /* ---------- 分类管理：改名 / 新增 / 删除 / 迁移 ---------- */
  function renderCategoryManager() {
    var box = $('catNameList');
    if (!state.data.categories.length) { box.innerHTML = '<p class="hint">暂无分类，点下方「新增分类」创建。</p>'; return; }
    box.innerHTML = state.data.categories.map(function (c, i) {
      return '<div class="cat-row">' +
        '<input class="cat-emoji-input" type="text" data-cat-emoji="' + i + '" value="' + escHtml(c.emoji || '') + '" maxlength="4" title="分类图标">' +
        '<input class="cat-name-input" type="text" data-cat-name="' + i + '" value="' + escHtml(c.name || '') + '" placeholder="分类名称">' +
        '<span class="cat-count">' + catCount(c.id) + '道</span>' +
        '<button type="button" class="cat-del" data-cat-del="' + i + '" title="删除分类" aria-label="删除分类">✕</button>' +
        '</div>';
    }).join('');
  }
  function commitCatChange(msg) {
    renderCatFilter(); renderCategoryOptions(); renderList(); saveDraft();
    if (msg) toast(msg + '，记得点「保存到 GitHub」', 3200);
  }
  function addCategory() {
    var id = 'cat_' + Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36);
    state.data.categories.push({ id: id, name: '新分类', emoji: '🍽️', color: '#8b6fb0', desc: '' });
    renderCategoryManager(); commitCatChange('已新增分类');
    var inputs = $('catNameList').querySelectorAll('input[data-cat-name]');
    if (inputs.length) { var last = inputs[inputs.length - 1]; last.focus(); last.select(); }
  }
  function askDeleteCategory(index) {
    var c = state.data.categories[index];
    if (!c) return;
    if (state.data.categories.length <= 1) { toast('至少要保留一个分类', 3500); return; }
    var n = catCount(c.id);
    if (!n) {
      if (!confirm('确定删除空分类「' + c.name + '」？')) return;
      doDeleteCategory(index, null);
      return;
    }
    var others = state.data.categories.filter(function (x, i) { return i !== index; });
    state.migrateIndex = index;
    $('migrateText').textContent = '「' + c.name + '」下还有 ' + n + ' 道菜。请选择转移到哪个分类，然后才会删除它：';
    $('migrateTarget').innerHTML = others.map(function (x) {
      return '<option value="' + escHtml(x.id) + '">' + escHtml(x.emoji || '') + ' ' + escHtml(x.name) + '（现有 ' + catCount(x.id) + ' 道）</option>';
    }).join('');
    $('catMigrate').hidden = false;
    $('catMigrate').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function doDeleteCategory(index, targetId) {
    var c = state.data.categories[index];
    if (!c) return;
    if (targetId) {
      state.data.recipes.forEach(function (r) { if (r.category === c.id) r.category = targetId; });
    }
    state.data.categories.splice(index, 1);
    state.migrateIndex = -1;
    $('catMigrate').hidden = true;
    if (state.catFilter === c.id) state.catFilter = '';
    if (state.current && state.current.category === c.id && !targetId) {
      state.current.category = (state.data.categories[0] || {}).id || '';
    }
    renderCategoryManager();
    renderCategoryOptions();
    fillForm();
    commitCatChange('分类已删除' + (targetId ? '，菜品已转移' : ''));
  }

  /* ---------- 表单 ---------- */
  function renderCategoryOptions() {
    var sel = $('fCategory'), keep = sel.value;
    sel.innerHTML = state.data.categories.map(function (c) {
      return '<option value="' + escHtml(c.id) + '">' + escHtml(c.emoji || '') + ' ' + escHtml(c.name) + '</option>';
    }).join('');
    if (keep && state.data.categories.some(function (c) { return c.id === keep; })) sel.value = keep;
  }
  function renderPhotoPreview() {
    var box = $('photoPreview');
    var all = state.current ? getPhotos(state.current) : [];
    var visible = [];
    all.forEach(function (src, i) {
      if (state.removedPhotos.indexOf(src) < 0) visible.push({ src: src, kind: 'saved', index: i });
    });
    state.pendingPhotos.forEach(function (src, i) { visible.push({ src: src, kind: 'pending', index: i }); });
    state.visiblePhotos = visible;

    $('photoCount').textContent = visible.length ? '（' + visible.length + ' 张）' : '';
    if (!visible.length) { box.innerHTML = '<span class="photo-empty">暂无照片</span>'; return; }
    box.innerHTML = visible.map(function (p, i) {
      return '<div class="admin-photo' + (p.kind === 'pending' ? ' pending' : '') + '" data-visible-index="' + i + '">' +
        '<img src="' + escHtml(p.src) + '" alt="菜品照片 ' + (i + 1) + '">' +
        '<button type="button" class="photo-remove" data-remove-photo="' + i + '" aria-label="移除第 ' + (i + 1) + ' 张">✕</button>' +
        (i === 0 ? '<span class="photo-cover">封面</span>' : '') + '</div>';
    }).join('');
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
    r.photos = getPhotos(r);
    r.photo = r.photos[0] || '';
    saveDraft();
  }
  function selectRecipe(id) {
    syncFormToData();
    state.current = state.data.recipes.find(function (r) { return r.id === id; }) || null;
    state.pendingPhotos = []; state.removedPhotos = [];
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
  function stagePhotos(files) {
    if (!state.current) { toast('请先选中或新增一道菜'); return; }
    var list = Array.prototype.slice.call(files || []).filter(function (f) {
      return /^image\//.test(f.type || '') || /\.(jpe?g|png|webp|gif)$/i.test(f.name || '');
    });
    if (!list.length) { toast('请选择图片文件'); return; }
    if (list.some(isHeic)) toast('iPhone 的 HEIC 照片可能无法预览，请在相册里选「兼容 JPEG」或重新拍照', 5000);
    var label = $('btnGalleryPhoto'), old = label.textContent;
    label.textContent = '处理中…';
    Promise.all(list.map(function (f) { return compressImage(f); })).then(function (dataUrls) {
      label.textContent = old;
      state.pendingPhotos = state.pendingPhotos.concat(dataUrls);
      renderPhotoPreview(); saveDraft();
      toast('已添加 ' + dataUrls.length + ' 张，点「保存到 GitHub」后上传', 3200);
    }).catch(function (e) {
      label.textContent = old;
      toast(e.message === 'decode-failed' ? '这张图片无法预览（HEIC 请转 JPEG）' : '读取图片失败，请重试', 4500);
    });
  }
  function removeVisiblePhoto(idx) {
    var p = state.visiblePhotos[idx]; if (!p) return;
    if (p.kind === 'pending') state.pendingPhotos.splice(p.index, 1);
    else {
      var src = state.current ? getPhotos(state.current)[p.index] : null;
      if (src && state.removedPhotos.indexOf(src) < 0) state.removedPhotos.push(src);
    }
    renderPhotoPreview(); saveDraft();
    toast('已移除，记得点「保存到 GitHub」');
  }
  // 只把待传照片整理成文件列表，真正上传与 JSON 合并为一次提交
  function collectPendingFiles() {
    if (!state.current) return [];
    var dish = state.current;
    var safe = String(dish.name || 'dish').replace(/[^\w\u4e00-\u9fa5-]/g, '_').slice(0, 40);
    var stamp = Date.now();
    return state.pendingPhotos.slice().map(function (dataUrl, i) {
      return {
        path: 'assets/food/' + safe + '-' + stamp + '-' + (i + 1) + '.jpg',
        content: String(dataUrl).split(',')[1] || ''
      };
    });
  }

  /* ---------- 保存 / 刷新 ---------- */
  function saveToGithub() {
    if (!state.current) { toast('请先新增或选择一道菜'); return; }
    syncFormToData();
    if (!GitHub.isConfigured()) { toast('请先展开「连接设置」配置 GitHub', 4500); return; }
    var btn = $('btnSave'), oldLabel = btn.textContent;
    btn.textContent = '检查中…'; btn.disabled = true; $('saveTip').textContent = '正在核对线上版本…';
    var dish = state.current;
    var kept = getPhotos(dish).filter(function (src) { return state.removedPhotos.indexOf(src) < 0; });
    var files = collectPendingFiles();

    GitHub.getFile('data/recipes.json').then(function (remote) {
      if (remote.ok) {
        var online = null;
        try { online = JSON.parse(remote.text); } catch (e) { online = null; }
        // 线上比本机新：说明别人刚存过，直接写回会覆盖对方的菜，先阻止
        if (online && stampOf(online) > stampOf(state.data)) {
          throw new Error('仓库里有更新的版本（' + (online.meta.savedAt || online.meta.updatedAt || '未知时间') +
            '），请先点「从仓库重新加载」再保存，避免覆盖别人的菜');
        }
      } else if (remote.status !== 404) {
        throw new Error(remote.error || '读取线上版本失败');
      }
      var stamp = new Date().toISOString();
      state.data.meta = state.data.meta || {};
      state.data.meta.savedAt = stamp;
      state.data.meta.updatedAt = stamp;
      dish.photos = kept.concat(files.map(function (f) { return f.path; }));
      dish.photo = dish.photos[0] || '';
      var json = JSON.stringify(state.data, null, 2);
      files.push({ path: 'data/recipes.json', content: utf8B64(json) });
      btn.textContent = '提交中…'; $('saveTip').textContent = '正在一次提交照片和菜谱…';
      return GitHub.commitFiles(files, '更新菜品：' + (dish.name || '未命名') + ' · Yan&Yao Bistro');
    }).then(function (res) {
      btn.textContent = oldLabel; btn.disabled = false;
      if (!res.ok) throw new Error(res.error);
      $('saveTip').textContent = '已提交 · ' + new Date().toLocaleString('zh-CN');
      state.pendingPhotos = []; state.removedPhotos = [];
      try { localStorage.removeItem(DRAFT_KEY); localStorage.removeItem(PHOTO_KEY); localStorage.removeItem(LEGACY_PHOTO_KEY); } catch (e) { /* noop */ }
      Store.saveSaved(state.data, res.sha);
      Store.saveCache(state.data);
      renderPhotoPreview(); renderList(); renderCatFilter();
      toast('已保存：照片和菜谱一次提交完成，前台刷新即可看到');
    }).catch(function (e) {
      btn.textContent = oldLabel; btn.disabled = false;
      if (!e || e.ok !== undefined) {
        $('saveTip').textContent = '保存失败：' + (e && e.error ? e.error : '未知错误');
      } else {
        $('saveTip').textContent = '保存失败：' + e.message;
        toast('保存失败：' + e.message, 5500);
      }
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
    ensureDataShape(json);
    state.data = json; state.current = null;
    state.pendingPhotos = []; state.removedPhotos = []; state.catFilter = '';
    Store.saveSaved(json, ''); Store.saveCache(json); localStorage.removeItem(DRAFT_KEY);
    renderCategoryOptions(); renderCatFilter(); renderCategoryManager(); renderList(); fillForm();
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

    $('adminSearch').addEventListener('input', function (e) {
      state.search = e.target.value;
      if (state.search) state.catFilter = '';
      renderCatFilter(); renderList();
    });
    $('catFilter').addEventListener('click', function (e) {
      var chip = e.target.closest('[data-filter]'); if (!chip) return;
      state.catFilter = chip.getAttribute('data-filter');
      state.search = ''; $('adminSearch').value = '';
      renderCatFilter(); renderList();
    });
    $('recipeList').addEventListener('click', function (e) {
      var item = e.target.closest('.recipe-item');
      if (item) selectRecipe(item.getAttribute('data-id'));
    });
    $('btnAdd').onclick = function () {
      syncFormToData();
      var r = {
        id: 'dish_' + Date.now(), name: '新菜品',
        category: state.catFilter || (state.data.categories[0] || {}).id || 'signature',
        emoji: '🍽️', photo: '', photos: [], color: '#C0392B', description: '',
        ingredients: [], steps: [], tags: [], recommended: false,
        order: state.data.recipes.length + 1, rating: 0, editedAt: ''
      };
      state.data.recipes.push(r);
      state.current = r; state.pendingPhotos = []; state.removedPhotos = [];
      fillForm(); renderList(); renderCatFilter(); saveDraft();
      $('fName').focus(); $('fName').select();
      toast('已新增，填写后点保存到 GitHub');
    };
    $('btnDelete').onclick = function () {
      if (!state.current || !confirm('确定删除「' + state.current.name + '」？删除后仍需点保存才会生效。')) return;
      state.data.recipes = state.data.recipes.filter(function (r) { return r.id !== state.current.id; });
      state.current = null; state.pendingPhotos = []; state.removedPhotos = [];
      fillForm(); renderList(); renderCatFilter(); saveDraft();
      toast('已从列表移除，记得点保存');
    };
    ['fName', 'fCategory', 'fDesc'].forEach(function (id) {
      $(id).addEventListener('input', syncFormToData);
      $(id).addEventListener('change', syncFormToData);
    });

    function toggleCategoryManager() {
      renderCategoryManager();
      $('catMigrate').hidden = true; state.migrateIndex = -1;
      $('catManager').hidden = !$('catManager').hidden;
    }
    $('btnCategory').onclick = toggleCategoryManager;
    $('btnCategory2').onclick = toggleCategoryManager;
    $('catClose').onclick = function () { $('catManager').hidden = true; $('catMigrate').hidden = true; };
    $('catNameList').addEventListener('change', function (e) {
      var t = e.target, i;
      if ((i = t.getAttribute('data-cat-name')) !== null && i !== undefined) {
        i = Number(i); var c = state.data.categories[i]; if (!c) return;
        var name = t.value.trim();
        if (!name) { t.value = c.name; toast('分类名称不能为空'); return; }
        c.name = name; commitCatChange('分类名已更新');
      } else if ((i = t.getAttribute('data-cat-emoji')) !== null && i !== undefined) {
        i = Number(i); var c2 = state.data.categories[i]; if (!c2) return;
        c2.emoji = t.value.trim() || '🍽️'; t.value = c2.emoji; commitCatChange('分类图标已更新');
      }
    });
    $('catNameList').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-cat-del]');
      if (btn) askDeleteCategory(Number(btn.getAttribute('data-cat-del')));
    });
    $('catAdd').onclick = addCategory;
    $('migrateCancel').onclick = function () { $('catMigrate').hidden = true; state.migrateIndex = -1; };
    $('migrateConfirm').onclick = function () {
      var target = $('migrateTarget').value;
      if (!target || state.migrateIndex < 0) { toast('请先选择目标分类'); return; }
      doDeleteCategory(state.migrateIndex, target);
    };

    $('btnChoosePhoto').onclick = function () { $('photoCapture').click(); };
    $('btnGalleryPhoto').onclick = function () { $('photoFile').click(); };
    $('photoFile').addEventListener('change', function (e) { stagePhotos(e.target.files); e.target.value = ''; });
    $('photoCapture').addEventListener('change', function (e) { stagePhotos(e.target.files); e.target.value = ''; });
    $('photoPreview').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-remove-photo]');
      if (btn) removeVisiblePhoto(Number(btn.getAttribute('data-remove-photo')));
    });
    $('btnRemovePhotos').onclick = function () {
      if (!state.current) return;
      state.removedPhotos = getPhotos(state.current).slice(); state.pendingPhotos = [];
      renderPhotoPreview(); saveDraft();
      toast('已清空照片，记得点「保存到 GitHub」');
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
      state.pendingPhotos = draft.pendingPhotos || [];
      state.removedPhotos = draft.removedPhotos || [];
      toast('已恢复上次未保存的编辑');
    } else {
      state.data = JSON.parse(JSON.stringify(Store.data));
      ensureDataShape(state.data);
    }
    renderCategoryOptions(); renderCatFilter(); renderCategoryManager(); renderList(); fillForm(); bindEvents();
  });
})();
