/* 独家御膳房 · 前台点菜逻辑 */
(function () {
  'use strict';

  var ORDER_KEY = 'yushanfang_order_v1';
  var CUISINE_FIX_KEY = 'yushanfang_cuisine_fix_v1';
  var $ = function (id) { return document.getElementById(id); };
  var state = {
    category: '', search: '', cuisine: '', order: {}, note: '',
    gallery: { urls: [], index: 0 }, detailId: '', pickerRecipeId: ''
  };
  var pickerSuppressUntil = 0; // 弹窗刚出现时吞掉同一次手势的 click，避免误选

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function toast(msg, ms) {
    var old = document.querySelector('.toast'); if (old) old.remove();
    var el = document.createElement('div'); el.className = 'toast'; el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, ms || 2200);
  }
  function fmtDate(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function photoStyle(r) {
    var color = r.color || '#C0392B';
    var url = Store.photoUrl(r);
    if (url) return '<img class="dish-img" src="' + esc(url) + '" alt="' + esc(r.name) + '" loading="lazy">';
    return '<div class="dish-placeholder" style="background:linear-gradient(135deg,' + color + '22,' + color + '66)">' + esc(r.emoji || '🍽️') + '</div>';
  }
  function cuisineInfo(id) {
    var list = Store.cuisines || [];
    return list.filter(function (c) { return c.id === id; })[0] || null;
  }
  function cuisineTagHtml(r) {
    var c = cuisineInfo(r.cuisine);
    if (!c) return '';
    return '<span class="cuisine-tag cuisine-tag-edit" data-cuisine-tag="' + esc(r.id) + '" title="长按可修改菜系" style="--tag-color:' + esc(c.color || '#8b6fb0') + '">' +
      '<span class="ct-emoji">' + esc(c.emoji || '') + '</span>' + esc(c.name) + '</span>';
  }

  function detailHeroHtml(r, urls) {
    var close = '<button class="detail-close" id="detailClose" aria-label="关闭">✕</button>';
    if (!urls.length) return '<div class="detail-hero">' + photoStyle(r) + close + '</div>';
    if (urls.length === 1) return '<div class="detail-hero">' + photoStyle(r) + close + '</div>';
    var slides = urls.map(function (url, i) {
      return '<img class="gallery-img' + (i === 0 ? ' active' : '') + '" src="' + esc(url) +
        '" alt="' + esc(r.name) + ' 照片 ' + (i + 1) + '">';
    }).join('');
    var dots = urls.map(function (_, i) {
      return '<button type="button" class="gallery-dot' + (i === 0 ? ' active' : '') +
        '" data-gallery-dot="' + i + '" aria-label="第 ' + (i + 1) + ' 张"></button>';
    }).join('');
    return '<div class="detail-hero detail-gallery">' +
      '<div class="gallery-track">' + slides + '</div>' +
      '<button type="button" class="gallery-nav prev" data-gallery-prev aria-label="上一张">‹</button>' +
      '<button type="button" class="gallery-nav next" data-gallery-next aria-label="下一张">›</button>' +
      '<div class="gallery-dots">' + dots + '</div>' +
      '<span class="gallery-count">1/' + urls.length + '</span>' + close + '</div>';
  }
  function setGalleryIndex(i) {
    var g = state.gallery;
    if (!g || g.urls.length < 2) return;
    g.index = (i + g.urls.length) % g.urls.length;
    var track = document.querySelector('.gallery-track');
    if (track) track.style.transform = 'translateX(-' + (g.index * 100) + '%)';
    var count = document.querySelector('.gallery-count');
    if (count) count.textContent = (g.index + 1) + '/' + g.urls.length;
    var dots = document.querySelectorAll('.gallery-dot');
    Array.prototype.forEach.call(dots, function (d, j) { d.classList.toggle('active', j === g.index); });
  }

  /* ---------- 本地持久化 ---------- */
  function loadOrder() {
    try {
      var saved = JSON.parse(localStorage.getItem(ORDER_KEY) || 'null');
      if (saved && typeof saved === 'object') { state.order = saved.order || {}; state.note = saved.note || ''; }
    } catch (e) { /* noop */ }
    $('orderNote').value = state.note;
  }
  function saveOrder() {
    try { localStorage.setItem(ORDER_KEY, JSON.stringify({ order: state.order, note: state.note })); }
    catch (e) { /* noop */ }
  }

  /* ---------- 菜系手动修正 ---------- */
  function applyCuisineFix() {
    var fixes = null;
    try { fixes = JSON.parse(localStorage.getItem(CUISINE_FIX_KEY) || 'null'); } catch (e) { fixes = null; }
    if (!fixes || typeof fixes !== 'object') return;
    Store.recipes.forEach(function (r) {
      if (fixes[r.id] && cuisineInfo(fixes[r.id])) r.cuisine = fixes[r.id];
    });
  }
  function saveCuisineFix(id, cuisineId) {
    var fixes = {};
    try { fixes = JSON.parse(localStorage.getItem(CUISINE_FIX_KEY) || 'null') || {}; } catch (e) { fixes = {}; }
    fixes[id] = cuisineId;
    try { localStorage.setItem(CUISINE_FIX_KEY, JSON.stringify(fixes)); } catch (e) { /* noop */ }
  }
  function syncCuisineToGithub(recipeId, cuisineId, dishName, cuisineName) {
    if (typeof GitHub === 'undefined' || !GitHub.isConfigured()) {
      toast('已保存到本机；同步到其他设备请在管理后台配置 GitHub 连接', 4500);
      return;
    }
    var latest = null;
    GitHub.getFile('data/recipes.json').then(function (res) {
      if (!res.ok) throw new Error(res.error);
      var json = JSON.parse(res.text);
      var target = (json.recipes || []).filter(function (x) { return x.id === recipeId; })[0];
      if (!target) throw new Error('线上未找到这道菜');
      target.cuisine = cuisineId;
      json.meta = json.meta || {};
      json.meta.savedAt = new Date().toISOString();
      latest = json;
      return GitHub.putTextWithSha('data/recipes.json', JSON.stringify(json, null, 2),
        '修正菜系：' + dishName + ' → ' + cuisineName, res.sha);
    }).then(function (res) {
      if (!res.ok) throw new Error(res.error);
      Store.saveSaved(latest || Store.data, commitShaOf(res));
      toast('菜系已更新并同步到 GitHub', 3200);
    }).catch(function (e) {
      toast('本机已更新（云端同步失败：' + e.message + '）', 5000);
    });
  }

  function qtyOf(id) { return state.order[id] || 0; }
  function totalQty() {
    return Object.keys(state.order).reduce(function (n, id) { return n + (state.order[id] || 0); }, 0);
  }

  /* ---------- 渲染 ---------- */
  function renderMeta() {
    var m = Store.meta;
    $('shopName').textContent = m.name || '独家御膳房';
    document.title = (m.name || '独家御膳房') + ' · 今日点菜';
    var notice = $('notice');
    if (m.notice) { notice.textContent = m.notice; notice.hidden = false; }
    $('shopOwner').textContent = /^\d+$/.test(String(m.owner || '')) ? '共' + m.owner + '人' : (m.owner || '共2人');
    var tip = { network: '菜谱来自线上仓库 · ' + (m.updatedAt || ''), local: '当前显示刚保存的最新菜谱', cache: '当前显示本地缓存菜谱', builtin: '内置样例菜谱' };
    $('dataSourceTip').textContent = tip[Store.loadedFrom] || '';
  }

  function renderTabs() {
    if (!$('categoryTabs')) return;
    if (!state.category) state.category = Store.categories.length ? Store.categories[0].id : '';
    $('categoryTabs').innerHTML = Store.categories.map(function (c) {
      return '<button class="cat-tab' + (state.category === c.id ? ' active' : '') + '" data-cat="' + esc(c.id) + '">' +
        '<span class="cat-emoji">' + esc(c.emoji || '') + '</span>' +
        '<span class="cat-label">' + esc(c.name) + '</span></button>';
    }).join('');
  }

  function matchedRecipes() {
    var q = state.search.trim().toLowerCase();
    return Store.recipes.filter(function (r) {
      if (state.cuisine && r.cuisine !== state.cuisine) return false;
      if (!q) return true;
      var cinfo = cuisineInfo(r.cuisine);
      var hay = [r.name, r.description, (r.tags || []).join(' '), cinfo ? cinfo.name : ''].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function renderCuisineFilter() {
    if (!$('cuisineFilter')) return;
    var counts = {};
    Store.recipes.forEach(function (r) { counts[r.cuisine || ''] = (counts[r.cuisine || ''] || 0) + 1; });
    var html = '<button type="button" class="cuisine-chip' + (!state.cuisine ? ' active' : '') + '" data-cuisine="">全部 <span>' + Store.recipes.length + '</span></button>';
    (Store.cuisines || []).forEach(function (c) {
      html += '<button type="button" class="cuisine-chip' + (state.cuisine === c.id ? ' active' : '') +
        '" data-cuisine="' + esc(c.id) + '" style="--tag-color:' + esc(c.color || '#8b6fb0') + '">' +
        '<span class="ct-emoji">' + esc(c.emoji || '') + '</span>' + esc(c.name) + ' <span>' + (counts[c.id] || 0) + '</span></button>';
    });
    $('cuisineFilter').innerHTML = html;
  }

  function renderMenu() {
    var list = matchedRecipes();
    $('emptyState').hidden = list.length > 0;
    var byCat = {};
    list.forEach(function (r) {
      var cat = r.category || 'other';
      if (!byCat[cat]) byCat[cat] = [];
      byCat[cat].push(r);
    });
    var groups = Store.categories.map(function (c) { return c.id; }).filter(function (id) { return byCat[id] && byCat[id].length; });
    Object.keys(byCat).forEach(function (id) { if (groups.indexOf(id) < 0 && byCat[id].length) groups.push(id); });
    var html = '';
    groups.forEach(function (cat) {
      var cinfo = Store.categories.filter(function (c) { return c.id === cat; })[0];
      var label = cinfo ? (cinfo.emoji + ' ' + cinfo.name) : '其他';
      if (!state.search) html += '<div class="cat-section-title" id="sec-' + esc(cat) + '">' + esc(label) + '(' + byCat[cat].length + ')</div>';
      byCat[cat].forEach(function (r) {
        var q = qtyOf(r.id);
        html += '<article class="dish-card" data-id="' + esc(r.id) + '" data-cat="' + esc(cat) + '">' +
          '<div class="dish-photo">' + photoStyle(r) +
          (q ? '<span class="qty-badge">' + q + '</span>' : '') + '</div>' +
          '<div class="dish-body">' +
          '<div class="dish-name">' + esc(r.name) + '</div>' +
          '<div class="dish-tags">' + cuisineTagHtml(r) + '</div>' +
          '<div class="dish-desc">' + esc(r.description || '') + '</div>' +
          '</div>' +
          '<button class="dish-add" data-add="' + esc(r.id) + '" aria-label="添加' + esc(r.name) + '">+</button>' +
          '</article>';
      });
    });
    $('menuGrid').innerHTML = html;
  }

  /* ---------- 点菜操作 ---------- */
  function changeQty(id, delta) {
    var next = qtyOf(id) + delta;
    if (next <= 0) delete state.order[id]; else state.order[id] = next;
    saveOrder(); renderMenu(); renderDrawer();
    var total = totalQty();
    $('cartBadge').textContent = total;
  }

  /* ---------- 抽屉 ---------- */
  function renderDrawer() {
    var ids = Object.keys(state.order).filter(function (id) { return state.order[id] > 0; });
    $('cartList').innerHTML = ids.length ? ids.map(function (id) {
      var r = Store.getRecipe(id); if (!r) return '';
      var cover = Store.photoUrl(r);
      return '<div class="cart-item">' +
        (cover
          ? '<div class="cart-item-thumb"><img src="' + esc(cover) + '" alt="菜品照片"></div>'
          : '<div class="cart-item-thumb placeholder">' + esc(r.emoji || '🍽️') + '</div>') +
        '<div class="cart-item-main"><div class="cart-item-name">' + esc(r.name) + '</div>' +
        '<div class="cart-item-meta">' + esc(r.description || '') + '</div></div>' +
        '<div class="qty-ctrl"><button data-minus="' + esc(id) + '" aria-label="减少">−</button>' +
        '<span class="num">' + state.order[id] + '</span>' +
        '<button class="plus" data-plus="' + esc(id) + '" aria-label="增加">+</button></div></div>';
    }).join('') : '<p class="muted" style="text-align:center;padding:24px 0">还没点菜，去挑几道吧 🍽️</p>';
  }
  function openDrawer() {
    renderDrawer(); $('drawerMask').hidden = false; $('cartDrawer').hidden = false;
  }
  function closeDrawer() { $('drawerMask').hidden = true; $('cartDrawer').hidden = true; }

  /* ---------- 菜品详情 ---------- */
  function openDetail(id) {
    var r = Store.getRecipe(id); if (!r) return;
    var q = qtyOf(id);
    var urls = Store.photoUrls(r);
    state.gallery = { urls: urls, index: 0 };
    state.detailId = id;
    $('detailModal').innerHTML = detailHeroHtml(r, urls) +
      '<div class="detail-content">' +
      '<div class="detail-title"><h2>' + esc(r.name) + '</h2></div>' +
      '<p class="detail-desc">' + esc(r.description || '') + '</p>' +
      '<div class="detail-tags">' + cuisineTagHtml(r) + '</div>' +
      '<div class="detail-qty"><button class="btn btn-sm" data-dminus="' + esc(id) + '">−</button>' +
      '<span class="num" id="detailQtyNum">' + q + '</span>' +
      '<button class="btn btn-sm" data-dplus="' + esc(id) + '">+</button></div>' +
      '<div class="detail-actions"><button class="btn btn-ghost" id="detailClose2">继续看看</button>' +
      '<button class="btn btn-primary" data-dadd="' + esc(id) + '">加入点菜</button></div>' +
      '</div>';
    $('detailMask').hidden = false; $('detailModal').hidden = false;
  }
  function closeDetail() {
    $('detailMask').hidden = true; $('detailModal').hidden = true;
    state.gallery = { urls: [], index: 0 }; state.detailId = '';
  }
  function refreshDetailQty(id) { var el = $('detailQtyNum'); if (el) el.textContent = qtyOf(id); }

  /* ---------- 长按菜系标签 → 手动调整 ---------- */
  function openCuisinePicker(recipeId) {
    var r = Store.getRecipe(recipeId); if (!r) return;
    state.pickerRecipeId = recipeId;
    var list = (Store.cuisines || []).map(function (c) {
      var active = c.id === r.cuisine;
      return '<button type="button" class="cuisine-picker-item' + (active ? ' active' : '') +
        '" data-pick-cuisine="' + esc(c.id) + '" style="--tag-color:' + esc(c.color || '#8b6fb0') + '">' +
        '<span class="ct-emoji">' + esc(c.emoji || '') + '</span>' +
        '<span class="cp-name">' + esc(c.name) + '</span>' +
        '<span class="cp-current">' + (active ? '当前' : '') + '</span></button>';
    }).join('');
    $('cuisinePickerBody').innerHTML =
      '<div class="cuisine-picker-head">调整「' + esc(r.name) + '」的菜系</div>' +
      '<div class="cuisine-picker-list">' + list + '</div>' +
      '<button type="button" class="cuisine-picker-cancel" id="cuisinePickerCancel">取消</button>';
    $('cuisinePickerMask').hidden = false; $('cuisinePicker').hidden = false;
    pickerSuppressUntil = Date.now() + 350;
    if (navigator.vibrate) { try { navigator.vibrate(20); } catch (e) {} }
  }
  function closeCuisinePicker() {
    $('cuisinePickerMask').hidden = true; $('cuisinePicker').hidden = true;
    state.pickerRecipeId = '';
  }
  function chooseCuisine(cuisineId) {
    var id = state.pickerRecipeId;
    closeCuisinePicker();
    var r = Store.getRecipe(id), c = cuisineInfo(cuisineId);
    if (!r || !c || r.cuisine === cuisineId) return;
    r.cuisine = cuisineId;
    saveCuisineFix(id, cuisineId);
    renderCuisineFilter(); renderMenu();
    if (state.detailId === id && !$('detailModal').hidden) openDetail(id);
    toast('「' + r.name + '」已改为' + c.name);
    syncCuisineToGithub(id, cuisineId, r.name, c.name);
  }
  function enableCuisineEdit() {
    if (!window.PointerEvent) return;
    var timer = null, target = null, startX = 0, startY = 0;
    function down(e) {
      if (e.button && e.button !== 0) return;
      var tag = e.target.closest('.cuisine-tag-edit');
      if (!tag) return;
      target = tag; startX = e.clientX; startY = e.clientY;
      timer = setTimeout(function () {
        if (!target) return;
        var id = target.getAttribute('data-cuisine-tag');
        target = null; timer = null;
        openCuisinePicker(id);
      }, 480);
    }
    function move(e) {
      if (!target) return;
      if (Math.abs(e.clientX - startX) > 8 || Math.abs(e.clientY - startY) > 8) {
        clearTimeout(timer); timer = null; target = null;
      }
    }
    function up() { clearTimeout(timer); timer = null; target = null; }
    [$('menuGrid'), $('detailModal')].forEach(function (el) {
      if (el) el.addEventListener('pointerdown', down);
    });
    window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  /* ---------- 清单文本 / 分享 ---------- */
  function orderedRecipes() {
    return Object.keys(state.order).filter(function (id) { return state.order[id] > 0; })
      .map(function (id) { return { r: Store.getRecipe(id), q: state.order[id] }; })
      .filter(function (x) { return !!x.r; });
  }
  function buildPlainText() {
    var L = [], items = orderedRecipes();
    L.push('━━━━━━━━━━━━━━━━━━');
    L.push('  ' + (Store.meta.name || '独家御膳房') + ' · 今日点菜');
    L.push('━━━━━━━━━━━━━━━━━━');
    L.push('📅 ' + fmtDate(new Date()));
    L.push('');
    L.push('【今日菜品】');
    items.forEach(function (x, i) { L.push((i + 1) + '. ' + x.r.name + ' ×' + x.q); });
    if (state.note) { L.push(''); L.push('📝 备注：' + state.note); }
    L.push('');
    L.push('—— 来自' + (Store.meta.name || '独家御膳房'));
    return L.join('\n');
  }
  function utf8B64(str) {
    var bytes = new TextEncoder().encode(str), bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/=+$/, '');
  }
  function b64Utf8(b64) {
    var bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  function buildShareUrl() {
    var payload = { o: state.order, n: state.note, t: Date.now() };
    return location.href.split('#')[0] + '#order=' + utf8B64(JSON.stringify(payload));
  }
  function copyText(text, okMsg) {
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); toast(okMsg || '已复制'); }
      catch (e) { toast('复制失败，请长按文本手动复制'); }
      ta.remove();
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(okMsg || '已复制'); }, fallback);
    } else fallback();
  }
  function openShareModal(html) {
    $('shareModal').innerHTML = html; $('shareMask').hidden = false; $('shareModal').hidden = false;
  }
  function closeShare() { $('shareMask').hidden = true; $('shareModal').hidden = true; }
  function showShareLink() {
    var url = buildShareUrl();
    openShareModal('<h2>🔗 分享链接</h2>' +
      '<p class="share-tip">把链接发给掌勺人，打开就能看到今日点菜清单。</p>' +
      '<textarea class="share-text" id="shareUrlText" readonly>' + esc(url) + '</textarea>' +
      '<div class="share-actions"><button class="btn btn-ghost" id="shareClose">关闭</button>' +
      '<button class="btn btn-primary" id="shareCopyUrl">复制链接</button></div>');
  }
  function wrapText(ctx, text, maxWidth) {
    var lines = [''];
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (ch === '\n') { lines.push(''); continue; }
      var test = lines[lines.length - 1] + ch;
      if (ctx.measureText(test).width > maxWidth && lines[lines.length - 1]) lines.push(ch);
      else lines[lines.length - 1] = test;
    }
    return lines;
  }
  function renderOrderImage() {
    var W = 750, pad = 44, lineH = 38, fontSize = 25;
    var canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
    var display = [];
    ctx.font = fontSize + 'px "PingFang SC","Microsoft YaHei",sans-serif';
    buildPlainText().split('\n').forEach(function (line) { display = display.concat(wrapText(ctx, line, W - pad * 2)); });
    var H = 150 + display.length * lineH + 60;
    canvas.width = W; canvas.height = H;
    var bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#fffaf3'); bg.addColorStop(1, '#f6eee4');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    var head = ctx.createLinearGradient(0, 0, W, 110);
    head.addColorStop(0, '#6e1414'); head.addColorStop(1, '#a93226');
    ctx.fillStyle = head; ctx.fillRect(0, 0, W, 110);
    ctx.fillStyle = '#f7e6bd'; ctx.font = 'bold 34px "STKaiti","KaiTi","PingFang SC",serif';
    ctx.fillText((Store.meta.name || '独家御膳房') + ' · 今日点菜', pad, 70);
    ctx.font = fontSize + 'px "PingFang SC","Microsoft YaHei",sans-serif';
    display.forEach(function (line, i) {
      var y = 150 + i * lineH;
      if (line.indexOf('【') === 0) { ctx.fillStyle = '#8b1e1e'; ctx.font = 'bold ' + fontSize + 'px "PingFang SC","Microsoft YaHei",sans-serif'; }
      else { ctx.fillStyle = '#3a322d'; ctx.font = fontSize + 'px "PingFang SC","Microsoft YaHei",sans-serif'; }
      ctx.fillText(line, pad, y);
    });
    return canvas.toDataURL('image/png');
  }
  function showShareImage() {
    var src = renderOrderImage();
    openShareModal('<h2>🖼️ 保存成图片</h2><p class="share-tip">长按图片可保存，或下载后发给掌勺人。</p>' +
      '<img class="preview-img" src="' + src + '" alt="今日点菜清单">' +
      '<div class="share-actions"><button class="btn btn-ghost" id="shareClose">关闭</button>' +
      '<a class="btn btn-primary" id="imgDownload" download="今日点菜.png" href="' + src + '">下载图片</a></div>');
  }
  function applyIncomingHash() {
    var hash = location.hash || '';
    if (hash.indexOf('#order=') !== 0) return;
    var payload = null;
    try { payload = JSON.parse(b64Utf8(hash.slice(7))); } catch (e) { return; }
    if (!payload || !payload.o) return;
    var items = Object.keys(payload.o).filter(function (id) { return payload.o[id] > 0; })
      .map(function (id) { var r = Store.getRecipe(id); return r ? r.name + ' ×' + payload.o[id] : ''; }).filter(Boolean);
    var text = '【收到的今日点菜】\n\n' + items.join('\n') + (payload.n ? '\n\n备注：' + payload.n : '') + '\n\n—— 来自独家御膳房';
    openShareModal('<h2>📩 收到一份点菜</h2><p class="share-tip">可复制保存，也可载入本机继续修改。</p>' +
      '<textarea class="share-text" id="incomingText" readonly>' + esc(text) + '</textarea>' +
      '<div class="share-actions"><button class="btn btn-ghost" id="shareClose">关闭</button>' +
      '<button class="btn btn-ghost" id="loadIncoming">载入到本机</button>' +
      '<button class="btn btn-primary" id="copyIncoming">复制清单</button></div>');
    $('loadIncoming').onclick = function () {
      state.order = payload.o || {}; state.note = payload.n || '';
      $('orderNote').value = state.note; saveOrder(); renderMenu(); closeShare(); openDrawer(); toast('已载入点菜清单');
      $('cartBadge').textContent = totalQty();
    };
    $('copyIncoming').onclick = function () { copyText($('incomingText').value, '已复制'); };
  }

  /* ---------- 长按拖动排序 ---------- */
  var SORT_KEY = 'yushanfang_sort_v1';
  function reorderArray(arr, ids) {
    if (!Array.isArray(ids)) return arr;
    var map = {};
    arr.forEach(function (x) { map[x.id] = x; });
    var out = [];
    ids.forEach(function (id) { if (map[id]) { out.push(map[id]); delete map[id]; } });
    Object.keys(map).forEach(function (id) { out.push(map[id]); });
    return out;
  }
  function applyLocalSort() {
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(SORT_KEY) || 'null'); } catch (e) { saved = null; }
    var d = Store.data;
    if (!saved || !d) return;
    if (d.categories) d.categories = reorderArray(d.categories, saved.categories);
    if (d.cuisines) d.cuisines = reorderArray(d.cuisines, saved.cuisines);
    if (Array.isArray(saved.recipes)) {
      var info = {};
      saved.recipes.forEach(function (x) { info[x.id] = x; });
      d.recipes.forEach(function (r) {
        var s = info[r.id];
        if (!s) return;
        if (s.category) r.category = s.category;
        if (typeof s.order === 'number') r.order = s.order;
      });
      d.recipes = reorderArray(d.recipes, saved.recipes.map(function (x) { return x.id; }));
    }
  }
  function persistSort() {
    var d = Store.data;
    try {
      localStorage.setItem(SORT_KEY, JSON.stringify({
        categories: (d.categories || []).map(function (c) { return c.id; }),
        cuisines: (d.cuisines || []).map(function (c) { return c.id; }),
        recipes: (d.recipes || []).map(function (r) { return { id: r.id, category: r.category, order: r.order }; })
      }));
    } catch (e) { /* 忽略容量超限 */ }
  }
  function stampOf(data) {
    var m = data && data.meta ? data.meta : {};
    var n = Date.parse(m.savedAt || m.updatedAt || '');
    return isNaN(n) ? 0 : n;
  }
  function commitShaOf(res) {
    return res && res.data && res.data.commit ? res.data.commit.sha : '';
  }
  function syncSortToGithub(msg) {
    if (typeof GitHub === 'undefined' || !GitHub.isConfigured()) {
      toast(msg + '，已保存在本机（同步到其他设备请在管理后台操作）', 4000);
      return;
    }
    GitHub.getFile('data/recipes.json').then(function (r) {
      if (!r.ok) throw new Error(r.error);
      var online = null;
      try { online = JSON.parse(r.text); } catch (e) { online = null; }
      if (online && stampOf(online) > stampOf(Store.data)) {
        throw new Error('线上有更新版本，已保留本机顺序，请刷新后再同步');
      }
      Store.data.meta = Store.data.meta || {};
      Store.data.meta.savedAt = new Date().toISOString();
      return GitHub.putTextWithSha('data/recipes.json', JSON.stringify(Store.data, null, 2), '调整分类与菜品顺序', r.sha);
    }).then(function (res) {
      if (!res.ok) throw new Error(res.error);
      Store.saveSaved(Store.data, commitShaOf(res));
      toast(msg + '，已同步到 GitHub', 3000);
    }).catch(function (e) {
      toast(msg + '，本机已保存（同步失败：' + e.message + '）', 4500);
    });
  }
  function enableSorting() {
    if (typeof LongPressSort !== 'function') return;
    LongPressSort({
      container: $('categoryTabs'), itemSelector: '.cat-tab', idAttr: 'data-cat',
      onEnd: function (ids) {
        Store.data.categories = reorderArray(Store.data.categories, ids);
        persistSort(); renderTabs(); renderMenu();
        syncSortToGithub('分类顺序已调整');
      }
    });
    var cf = $('cuisineFilter');
    cf.classList.add('lp-horizontal');
    LongPressSort({
      container: cf, itemSelector: '.cuisine-chip', idAttr: 'data-cuisine',
      onEnd: function (ids) {
        Store.data.cuisines = reorderArray(Store.data.cuisines, ids);
        persistSort(); renderCuisineFilter();
        syncSortToGithub('菜系标签顺序已调整');
      }
    });
    LongPressSort({
      container: $('menuGrid'), itemSelector: '.dish-card', idAttr: 'data-id',
      ignoreSelector: '.cuisine-tag-edit',
      onEnd: function (ids) {
        var catById = {}, currentCat = '';
        Array.prototype.forEach.call($('menuGrid').children, function (el) {
          if (el.classList.contains('cat-section-title')) currentCat = (el.id || '').replace(/^sec-/, '');
          else if (el.classList.contains('dish-card') && currentCat) catById[el.getAttribute('data-id')] = currentCat;
        });
        var map = {}, next = [];
        Store.data.recipes.forEach(function (r) { map[r.id] = r; });
        ids.forEach(function (id, i) {
          var r = map[id]; if (!r) return;
          if (catById[id]) r.category = catById[id];
          r.order = i + 1; next.push(r); delete map[id];
        });
        Object.keys(map).forEach(function (id) { next.push(map[id]); next[next.length - 1].order = next.length; });
        Store.data.recipes = next;
        persistSort(); renderMenu();
        syncSortToGithub('菜品顺序已调整');
      }
    });
  }

  /* ---------- 滚动时左侧标签跟随高亮 ---------- */
  function syncTabOnScroll() {
    if (state.search || state.cuisine) return;
    var tabs = $('categoryTabs').querySelectorAll('.cat-tab');
    var cats = Store.categories.map(function (c) { return c.id; });
    var current = cats[0] || '';
    cats.forEach(function (id) {
      var sec = document.getElementById('sec-' + id);
      if (sec && sec.getBoundingClientRect().top <= 90) current = id;
    });
    tabs.forEach(function (t) { t.classList.toggle('active', t.getAttribute('data-cat') === current); });
    state.category = current;
  }

  function randomPick() {
    if (!Store.recipes.length) { toast('还没有菜品'); return; }
    var pool = Store.recipes.slice(), picks = [], n = Math.min(3, pool.length);
    for (var i = 0; i < n; i++) {
      var idx = Math.floor(Math.random() * pool.length);
      picks.push(pool.splice(idx, 1)[0]);
    }
    picks.forEach(function (r) { state.order[r.id] = qtyOf(r.id) + 1; });
    saveOrder(); renderMenu(); $('cartBadge').textContent = totalQty();
    openDrawer(); toast('随机选了 ' + n + ' 道菜');
  }

  /* ---------- 事件绑定 ---------- */
  function bindEvents() {
    var scrollTick = false;
    window.addEventListener('scroll', function () {
      if (scrollTick) return;
      scrollTick = true;
      window.requestAnimationFrame(function () { syncTabOnScroll(); scrollTick = false; });
    }, { passive: true });

    $('categoryTabs').addEventListener('click', function (e) {
      var btn = e.target.closest('.cat-tab'); if (!btn) return;
      var cat = btn.getAttribute('data-cat');
      state.category = cat; renderTabs();
      if (state.search) { state.search = ''; $('searchInput').value = ''; $('clearSearch').hidden = true; renderMenu(); }
      var target = document.getElementById('sec-' + cat);
      var top = target ? target.getBoundingClientRect().top + window.pageYOffset - 8 : 0;
      window.scrollTo({ top: top, behavior: 'smooth' });
    });
    $('cuisineFilter').addEventListener('click', function (e) {
      var chip = e.target.closest('[data-cuisine]'); if (!chip) return;
      state.cuisine = chip.getAttribute('data-cuisine');
      if (state.search) { state.search = ''; $('searchInput').value = ''; $('clearSearch').hidden = true; }
      renderCuisineFilter(); renderMenu();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    $('searchInput').addEventListener('input', function (e) {
      state.search = e.target.value; $('clearSearch').hidden = !state.search; renderMenu();
    });
    $('clearSearch').onclick = function () { $('searchInput').value = ''; state.search = ''; $('clearSearch').hidden = true; renderMenu(); };
    $('emptyReset').onclick = function () {
      state.search = ''; state.cuisine = '';
      $('searchInput').value = ''; $('clearSearch').hidden = true;
      renderCuisineFilter(); renderMenu();
    };

    $('menuGrid').addEventListener('click', function (e) {
      if (Date.now() < pickerSuppressUntil) { e.preventDefault(); e.stopPropagation(); return; }
      var add = e.target.closest('[data-add]');
      if (add) { changeQty(add.getAttribute('data-add'), 1); return; }
      var card = e.target.closest('.dish-card');
      if (card) openDetail(card.getAttribute('data-id'));
    });

    $('cartToggle').onclick = openDrawer;
    $('btnOrder').onclick = openDrawer;
    $('btnRandom').onclick = randomPick;
    $('drawerClose').onclick = closeDrawer;
    $('drawerMask').onclick = closeDrawer;
    $('cartClear').onclick = function () {
      if (!totalQty()) return;
      if (!confirm('确定清空当前点菜吗？')) return;
      state.order = {}; saveOrder(); renderMenu(); renderDrawer(); $('cartBadge').textContent = 0; toast('已清空');
    };
    $('cartList').addEventListener('click', function (e) {
      var m = e.target.closest('[data-minus]'), p = e.target.closest('[data-plus]');
      if (m) changeQty(m.getAttribute('data-minus'), -1);
      else if (p) changeQty(p.getAttribute('data-plus'), 1);
    });
    $('orderNote').addEventListener('input', function (e) { state.note = e.target.value; saveOrder(); });

    $('detailMask').onclick = closeDetail;
    $('detailModal').addEventListener('click', function (e) {
      if (e.target.id === 'detailClose' || e.target.id === 'detailClose2') { closeDetail(); return; }
      var prev = e.target.closest('[data-gallery-prev]');
      var next = e.target.closest('[data-gallery-next]');
      var dot = e.target.closest('[data-gallery-dot]');
      if (prev) { setGalleryIndex(state.gallery.index - 1); return; }
      if (next) { setGalleryIndex(state.gallery.index + 1); return; }
      if (dot) { setGalleryIndex(Number(dot.getAttribute('data-gallery-dot'))); return; }
      var p = e.target.closest('[data-dplus]'), m = e.target.closest('[data-dminus]'), a = e.target.closest('[data-dadd]');
      if (p) { var id = p.getAttribute('data-dplus'); changeQty(id, 1); refreshDetailQty(id); }
      else if (m) { var id2 = m.getAttribute('data-dminus'); changeQty(id2, -1); refreshDetailQty(id2); }
      else if (a) { changeQty(a.getAttribute('data-dadd'), 1); toast('已加入点菜'); closeDetail(); openDrawer(); }
    });
    var touchX = null, touchY = null;
    $('detailModal').addEventListener('touchstart', function (e) {
      if (!state.gallery || state.gallery.urls.length < 2) return;
      touchX = e.touches[0].clientX; touchY = e.touches[0].clientY;
    }, { passive: true });
    $('detailModal').addEventListener('touchend', function (e) {
      if (touchX === null || !state.gallery || state.gallery.urls.length < 2) return;
      var dx = e.changedTouches[0].clientX - touchX;
      var dy = e.changedTouches[0].clientY - touchY;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3) {
        setGalleryIndex(state.gallery.index + (dx < 0 ? 1 : -1));
      }
      touchX = null; touchY = null;
    }, { passive: true });
    $('shareMask').addEventListener('click', function (e) { if (e.target.id === 'shareMask') closeShare(); });
    $('shareModal').addEventListener('click', function (e) {
      if (e.target.id === 'shareClose') closeShare();
      if (e.target.id === 'shareCopyUrl') copyText($('shareUrlText').value, '链接已复制，发给掌勺人吧');
    });
    $('btnCopy').onclick = function () {
      if (!totalQty()) { toast('先点几道菜吧'); return; }
      copyText(buildPlainText(), '清单已复制，粘贴发微信即可');
    };
    $('btnLink').onclick = function () { if (!totalQty()) { toast('先点几道菜吧'); return; } showShareLink(); };
    $('btnImage').onclick = function () { if (!totalQty()) { toast('先点几道菜吧'); return; } showShareImage(); };
    $('adminLink').onclick = function (e) { e.stopPropagation(); location.href = 'admin.html'; };
    $('heroBanner').addEventListener('click', function () {
      $('bannerMask').hidden = false; $('bannerViewer').hidden = false;
    });
    function closeBanner() { $('bannerMask').hidden = true; $('bannerViewer').hidden = true; }
    $('bannerMask').onclick = closeBanner;
    $('bannerViewerClose').onclick = closeBanner;

    document.querySelectorAll('.tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        var t = tab.getAttribute('data-tab');
        if (t === 'admin') { location.href = 'admin.html'; return; }
        if (t === 'menu') { openDrawer(); return; }
        if (t === 'kitchen') { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
        toast('「' + tab.textContent.trim() + '」功能准备中');
      });
    });

    $('cuisinePickerMask').onclick = closeCuisinePicker;
    $('cuisinePicker').addEventListener('click', function (e) {
      if (Date.now() < pickerSuppressUntil) return;
      if (e.target.id === 'cuisinePickerCancel') { closeCuisinePicker(); return; }
      var btn = e.target.closest('[data-pick-cuisine]');
      if (btn) chooseCuisine(btn.getAttribute('data-pick-cuisine'));
    });

    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (!$('cuisinePicker').hidden) closeCuisinePicker();
      else if (!$('bannerViewer').hidden) closeBanner();
      else if (!$('shareModal').hidden) closeShare();
      else if (!$('detailModal').hidden) closeDetail();
      else if (!$('cartDrawer').hidden) closeDrawer();
    });
  }

  /* ---------- 启动 ---------- */
  Store.init().then(function () {
    applyLocalSort();
    applyCuisineFix();
    if (typeof GitHub !== 'undefined' && typeof GitHub.loadConfig === 'function') GitHub.loadConfig();
    renderMeta(); renderTabs(); renderCuisineFilter(); renderMenu(); loadOrder(); bindEvents(); enableSorting(); enableCuisineEdit(); syncTabOnScroll();
    $('cartBadge').textContent = totalQty();
    applyIncomingHash();
  });
})();
