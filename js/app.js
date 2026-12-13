/* 独家御膳房 · 前台点单逻辑 */
(function () {
  'use strict';

  var ORDER_KEY = 'yushanfang_order_v1';
  var $ = function (id) { return document.getElementById(id); };
  var state = { category: 'all', search: '', order: {}, note: '', diners: '' };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function toast(msg, ms) {
    var old = document.querySelector('.toast');
    if (old) old.remove();
    var el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, ms || 2200);
  }

  function fmtDate(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function photoStyle(r, cls) {
    var color = r.color || '#C0392B';
    var url = Store.photoUrl(r);
    if (url) return '<img class="dish-img" src="' + esc(url) + '" alt="' + esc(r.name) + '" loading="lazy">';
    return '<div class="dish-placeholder ' + (cls || '') + '" style="background:linear-gradient(135deg,' + color + '22,' + color + '66)">' + esc(r.emoji || '🍽️') + '</div>';
  }

  function starsHtml(rating) {
    var full = Math.round(Number(rating) || 0);
    if (full > 5) full = 5; if (full < 0) full = 0;
    var s = '';
    for (var i = 1; i <= 5; i++) s += '<span class="' + (i <= full ? '' : 'off') + '">★</span>';
    return '<span class="stars">' + s + '</span><span class="rating-num">' + (Number(rating) || 0).toFixed(1) + '</span>';
  }

  /* ---------- 本地持久化 ---------- */
  function loadOrder() {
    try {
      var saved = JSON.parse(localStorage.getItem(ORDER_KEY) || 'null');
      if (saved && typeof saved === 'object') {
        state.order = saved.order || {};
        state.note = saved.note || '';
        state.diners = saved.diners || '';
      }
    } catch (e) { /* noop */ }
    $('orderNote').value = state.note;
    $('dinerCount').value = state.diners;
  }
  function saveOrder() {
    try {
      localStorage.setItem(ORDER_KEY, JSON.stringify({ order: state.order, note: state.note, diners: state.diners }));
    } catch (e) { /* noop */ }
  }
  function qtyOf(id) { return state.order[id] || 0; }
  function totalQty() {
    return Object.keys(state.order).reduce(function (n, id) { return n + (state.order[id] || 0); }, 0);
  }

  /* ---------- 渲染 ---------- */
  function renderMeta() {
    var m = Store.meta;
    $('shopName').textContent = m.name || '独家御膳房';
    $('shopSlogan').textContent = m.slogan || '';
    document.title = (m.name || '独家御膳房') + ' · 今日点菜';
    var notice = $('notice');
    if (m.notice) { notice.textContent = '📌 ' + m.notice; notice.hidden = false; }
    var tip = { network: '菜谱来自线上仓库 · 已更新至 ' + (m.updatedAt || ''), cache: '当前显示本地缓存菜谱', builtin: '当前为内置样例菜谱（通过网页打开可加载完整菜谱）' };
    $('dataSourceTip').textContent = tip[Store.loadedFrom] || '';
  }

  function renderTabs() {
    if (!$('categoryTabs')) return;
    var cats = [{ id: 'all', name: '全部', emoji: '🍽️' }].concat(Store.categories);
    $('categoryTabs').innerHTML = cats.map(function (c) {
      var count = c.id === 'all' ? Store.recipes.length : Store.recipes.filter(function (r) { return r.category === c.id; }).length;
      return '<button class="cat-tab' + (state.category === c.id ? ' active' : '') + '" data-cat="' + esc(c.id) + '">' +
        '<span class="cat-emoji">' + esc(c.emoji || '') + '</span>' +
        '<span class="cat-label">' + esc(c.name) + '</span>' +
        '<span class="cat-count">' + count + '</span></button>';
    }).join('');
  }

  function matchedRecipes() {
    var q = state.search.trim().toLowerCase();
    if (!q) return Store.recipes.slice(); // 无搜索: 显示全部, 由左侧标签定位
    return Store.recipes.filter(function (r) {
      var hay = [r.name, r.description, (r.ingredients || []).join(' '), (r.tags || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }

  function renderMenu() {
    var list = matchedRecipes();
    $('emptyState').hidden = list.length > 0;
    // 按 categories 定义顺序分组; 组内保持原 order
    var byCat = {};
    list.forEach(function (r) {
      var cat = r.category || 'other';
      if (!byCat[cat]) byCat[cat] = [];
      byCat[cat].push(r);
    });
    var groups = Store.categories.map(function (c) { return c.id; }).filter(function (id) { return byCat[id] && byCat[id].length; });
    // 未归入任何分类的菜
    Object.keys(byCat).forEach(function (id) { if (groups.indexOf(id) < 0 && byCat[id].length) groups.push(id); });
    var html = '';
    groups.forEach(function (cat) {
      var cinfo = Store.categories.filter(function (c) { return c.id === cat; })[0];
      if (!state.search && groups.length > 1) {
        html += '<div class="cat-section-title" id="sec-' + esc(cat) + '">' + esc(cinfo ? (cinfo.emoji + ' ' + cinfo.name) : '其他') + '</div>';
      }
      byCat[cat].forEach(function (r) {
        var q = qtyOf(r.id);
        html += '<article class="dish-card" data-id="' + esc(r.id) + '">' +
          '<div class="dish-photo">' + photoStyle(r) +
          (r.recommended ? '<span class="rec-badge">★ 招牌</span>' : '') +
          (q ? '<span class="qty-badge">' + q + '</span>' : '') + '</div>' +
          '<div class="dish-body">' +
          '<div class="dish-name">' + esc(r.name) + '</div>' +
          '<div class="dish-rating">' + starsHtml(r.rating) + '</div>' +
          '<div class="dish-desc">' + esc(r.description || '') + '</div>' +
          '<div class="dish-bottom">' +
          '<div class="dish-tags">' + (r.tags || []).slice(0, 2).map(function (t) { return '<span class="tag">' + esc(t) + '</span>'; }).join('') + '</div>' +
          '<button class="dish-add" data-add="' + esc(r.id) + '" aria-label="添加' + esc(r.name) + '">+</button>' +
          '</div></div>' +
          '</article>';
      });
    });
    $('menuGrid').innerHTML = html;
  }

  function renderCartBar() {
    var n = totalQty();
    $('cartBadge').textContent = n;
    $('cartClear').hidden = n === 0;
    if (!n) {
      $('cartSummary').textContent = '还没点菜';
      $('cartSub').textContent = '点几道喜欢的菜吧';
      return;
    }
    var names = Object.keys(state.order).filter(function (id) { return state.order[id] > 0; })
      .map(function (id) { var r = Store.getRecipe(id); return r ? r.name + '×' + state.order[id] : ''; }).filter(Boolean);
    $('cartSummary').textContent = '已点 ' + Object.keys(state.order).filter(function (id) { return state.order[id] > 0; }).length + ' 道 · 共 ' + n + ' 份';
    $('cartSub').textContent = names.join('、');
  }

  /* ---------- 点菜操作 ---------- */
  function changeQty(id, delta) {
    var next = qtyOf(id) + delta;
    if (next <= 0) delete state.order[id];
    else state.order[id] = next;
    saveOrder();
    renderMenu();
    renderCartBar();
    renderDrawer();
  }

  /* ---------- 买菜清单汇总 ---------- */
  function parseIngredient(text) {
    var s = String(text || '').trim();
    var m = s.match(/^(.*?)\s+(\d+(?:\.\d+)?)\s*(.*)$/);
    if (m) return { name: m[1].trim(), num: parseFloat(m[2]), unit: (m[3] || '').trim() };
    var parts = s.split(/\s+/);
    if (parts.length > 1) return { name: parts[0], num: null, unit: parts.slice(1).join(' ') };
    return { name: s, num: null, unit: '' };
  }
  function fmtNum(n) { return String(Math.round(n * 100) / 100); }

  function computeShoppingList() {
    var raw = [];
    Object.keys(state.order).forEach(function (id) {
      var q = state.order[id] || 0;
      var r = Store.getRecipe(id);
      if (!r || q <= 0) return;
      (r.ingredients || []).forEach(function (ing) {
        var p = parseIngredient(ing);
        p.num = p.num == null ? null : p.num * q;
        p.source = r.name;
        raw.push(p);
      });
    });
    var groups = {};
    raw.forEach(function (p) {
      if (!groups[p.name]) groups[p.name] = { name: p.name, entries: [], sources: [] };
      groups[p.name].entries.push(p);
      if (groups[p.name].sources.indexOf(p.source) < 0) groups[p.name].sources.push(p.source);
    });
    var result = [];
    Object.keys(groups).forEach(function (name) {
      var g = groups[name];
      var numeric = g.entries.filter(function (e) { return e.num != null; });
      var text = g.entries.filter(function (e) { return e.num == null; });
      var qtyText = '';
      if (numeric.length) {
        var unit0 = numeric[0].unit;
        var sameUnit = numeric.every(function (e) { return e.unit === unit0; });
        if (sameUnit) {
          qtyText = fmtNum(numeric.reduce(function (a, e) { return a + e.num; }, 0)) + unit0;
        } else {
          qtyText = numeric.map(function (e) { return fmtNum(e.num) + e.unit; }).join(' + ');
        }
      }
      var extra = text.map(function (e) { return e.unit; }).filter(Boolean).join('、');
      if (extra) qtyText = qtyText ? qtyText + '；' + extra : extra;
      result.push({ name: name, qty: qtyText, sources: g.sources });
    });
    result.sort(function (a, b) { return a.name.localeCompare(b.name, 'zh-CN'); });
    return result;
  }

  /* ---------- 抽屉 ---------- */
  function renderDrawer() {
    var ids = Object.keys(state.order).filter(function (id) { return state.order[id] > 0; });
    $('cartList').innerHTML = ids.length ? ids.map(function (id) {
      var r = Store.getRecipe(id);
      if (!r) return '';
      var color = r.color || '#C0392B';
      return '<div class="cart-item">' +
        '<div class="cart-item-emoji" style="background:linear-gradient(135deg,' + color + '22,' + color + '55)">' + esc(r.emoji || '🍽️') + '</div>' +
        '<div class="cart-item-main"><div class="cart-item-name">' + esc(r.name) + '</div>' +
        '<div class="cart-item-meta">' + esc((r.tags || []).join(' · ')) + '</div></div>' +
        '<div class="qty-ctrl"><button data-minus="' + esc(id) + '" aria-label="减少">−</button>' +
        '<span class="num">' + state.order[id] + '</span>' +
        '<button class="plus" data-plus="' + esc(id) + '" aria-label="增加">+</button></div></div>';
    }).join('') : '<p class="muted" style="text-align:center;padding:24px 0">还没点菜，去挑几道吧 🍽️</p>';

    var shop = computeShoppingList();
    $('shoppingCount').textContent = '· ' + shop.length + ' 类';
    $('shoppingList').innerHTML = shop.length ? shop.map(function (s) {
      return '<div class="shopping-item"><span class="box">□</span><span>' + esc(s.name) + '</span>' +
        (s.qty ? '<span class="qty">' + esc(s.qty) + '</span>' : '') + '</div>';
    }).join('') : '<p class="muted">点菜后自动生成</p>';
  }

  function openDrawer() {
    renderDrawer();
    $('drawerMask').hidden = false;
    $('cartDrawer').hidden = false;
    var arrow = document.querySelector('.cart-arrow');
    if (arrow) arrow.classList.add('open');
  }
  function closeDrawer() {
    $('drawerMask').hidden = true;
    $('cartDrawer').hidden = true;
    var a = document.querySelector('.cart-arrow');
    if (a) a.classList.remove('open');
  }

  /* ---------- 菜品详情 ---------- */
  function openDetail(id) {
    var r = Store.getRecipe(id);
    if (!r) return;
    var q = qtyOf(id);
    $('detailModal').innerHTML =
      '<div class="detail-hero">' + photoStyle(r) + '<button class="detail-close" id="detailClose">✕</button></div>' +
      '<div class="detail-content">' +
      '<div class="detail-title"><h2>' + esc(r.name) + '</h2>' +
      (r.recommended ? '<span class="tag" style="background:var(--gold-soft);color:var(--red-900)">★ 招牌</span>' : '') +
      (r.tags || []).map(function (t) { return '<span class="tag">' + esc(t) + '</span>'; }).join('') + '</div>' +
      '<p class="detail-desc">' + esc(r.description || '') + '</p>' +
      ((r.ingredients || []).length ? '<div class="detail-section"><h3>食材</h3><div class="ing-list">' +
        r.ingredients.map(function (i) { return '<span class="ing-chip">' + esc(i) + '</span>'; }).join('') + '</div></div>' : '') +
      ((r.steps || []).length ? '<div class="detail-section"><h3>做法</h3><ol class="step-list">' +
        r.steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol></div>' : '') +
      '<div class="detail-qty"><button class="btn btn-sm" data-dminus="' + esc(id) + '">−</button>' +
      '<span class="num" id="detailQtyNum">' + q + '</span>' +
      '<button class="btn btn-sm" data-dplus="' + esc(id) + '">+</button></div>' +
      '<div class="detail-actions"><button class="btn btn-ghost" id="detailClose2">继续看看</button>' +
      '<button class="btn btn-primary" data-dadd="' + esc(id) + '">加入点菜</button></div>' +
      '</div>';
    $('detailMask').hidden = false;
    $('detailModal').hidden = false;
  }
  function closeDetail() {
    $('detailMask').hidden = true;
    $('detailModal').hidden = true;
  }
  function refreshDetailQty(id) {
    var el = $('detailQtyNum');
    if (el) el.textContent = qtyOf(id);
  }

  /* ---------- 清单文本 / 分享 ---------- */
  function orderedRecipes() {
    return Object.keys(state.order).filter(function (id) { return state.order[id] > 0; })
      .map(function (id) { return { r: Store.getRecipe(id), q: state.order[id] }; })
      .filter(function (x) { return !!x.r; });
  }

  function buildPlainText() {
    var L = [];
    var items = orderedRecipes();
    L.push('━━━━━━━━━━━━━━━━━━');
    L.push('  ' + (Store.meta.name || '独家御膳房') + ' · 今日点菜');
    L.push('━━━━━━━━━━━━━━━━━━');
    L.push('📅 ' + fmtDate(new Date()) + (state.diners ? '　👥 ' + state.diners + ' 人' : ''));
    L.push('');
    L.push('【今日菜品】');
    items.forEach(function (x, i) { L.push((i + 1) + '. ' + x.r.name + ' ×' + x.q); });
    L.push('');
    var shop = computeShoppingList();
    L.push('【买菜清单】');
    if (shop.length) shop.forEach(function (s) { L.push('□ ' + s.name + (s.qty ? '  ' + s.qty : '')); });
    else L.push('（暂无）');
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
    var payload = { o: state.order, n: state.note, d: state.diners, t: Date.now() };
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
    $('shareModal').innerHTML = html;
    $('shareMask').hidden = false;
    $('shareModal').hidden = false;
  }
  function closeShare() {
    $('shareMask').hidden = true;
    $('shareModal').hidden = true;
  }

  function showShareLink() {
    var url = buildShareUrl();
    openShareModal(
      '<h2>🔗 分享链接</h2>' +
      '<p class="share-tip">把链接发给掌勺人，打开就能看到今日点菜清单，无需登录。</p>' +
      '<textarea class="share-text" id="shareUrlText" readonly>' + esc(url) + '</textarea>' +
      '<div class="share-actions">' +
      '<button class="btn btn-ghost" id="shareClose">关闭</button>' +
      '<button class="btn btn-primary" id="shareCopyUrl">复制链接</button></div>'
    );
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
    var canvas = document.createElement('canvas');
    var ctx = canvas.getContext('2d');
    var rawLines = buildPlainText().split('\n');
    var display = [];
    ctx.font = fontSize + 'px "PingFang SC","Microsoft YaHei",sans-serif';
    rawLines.forEach(function (line) { display = display.concat(wrapText(ctx, line, W - pad * 2)); });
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
      if (line.indexOf('【') === 0) {
        ctx.fillStyle = '#8b1e1e';
        ctx.font = 'bold ' + fontSize + 'px "PingFang SC","Microsoft YaHei",sans-serif';
      } else {
        ctx.fillStyle = '#3a322d';
        ctx.font = fontSize + 'px "PingFang SC","Microsoft YaHei",sans-serif';
      }
      ctx.fillText(line, pad, y);
    });
    return canvas.toDataURL('image/png');
  }

  function showShareImage() {
    var src = renderOrderImage();
    openShareModal(
      '<h2>🖼️ 保存成图片</h2>' +
      '<p class="share-tip">手机上长按图片可保存，或点下方按钮下载后发给掌勺人。</p>' +
      '<img class="preview-img" src="' + src + '" alt="今日点菜清单">' +
      '<div class="share-actions">' +
      '<button class="btn btn-ghost" id="shareClose">关闭</button>' +
      '<a class="btn btn-primary" id="imgDownload" download="今日点菜.png" href="' + src + '">下载图片</a></div>'
    );
  }

  function applyIncomingHash() {
    var hash = location.hash || '';
    if (hash.indexOf('#order=') !== 0) return;
    var payload = null;
    try { payload = JSON.parse(b64Utf8(hash.slice(7))); } catch (e) { return; }
    if (!payload || !payload.o) return;
    var items = Object.keys(payload.o).filter(function (id) { return payload.o[id] > 0; })
      .map(function (id) { var r = Store.getRecipe(id); return r ? r.name + ' ×' + payload.o[id] : ''; }).filter(Boolean);
    var text = '【收到的今日点菜】\n\n' + items.join('\n') +
      (payload.n ? '\n\n备注：' + payload.n : '') +
      (payload.d ? '\n用餐人数：' + payload.d + ' 人' : '') +
      '\n\n—— 来自独家御膳房';
    openShareModal(
      '<h2>📩 收到一份点菜</h2>' +
      '<p class="share-tip">这是发来的点菜清单，可复制保存；也可载入到本机继续修改。</p>' +
      '<textarea class="share-text" id="incomingText" readonly>' + esc(text) + '</textarea>' +
      '<div class="share-actions">' +
      '<button class="btn btn-ghost" id="shareClose">关闭</button>' +
      '<button class="btn btn-ghost" id="loadIncoming">载入到本机</button>' +
      '<button class="btn btn-primary" id="copyIncoming">复制清单</button></div>'
    );
    $('loadIncoming').onclick = function () {
      state.order = payload.o || {};
      state.note = payload.n || '';
      state.diners = payload.d || '';
      $('orderNote').value = state.note; $('dinerCount').value = state.diners;
      saveOrder(); closeShare(); openDrawer(); toast('已载入点菜清单');
    };
    $('copyIncoming').onclick = function () { copyText($('incomingText').value, '已复制'); };
  }

  /* ---------- 滚动时左侧标签跟随高亮 ---------- */
  function syncTabOnScroll() {
    if (state.search) return;
    var tabs = $('categoryTabs').querySelectorAll('.cat-tab');
    var cats = Store.categories.map(function (c) { return c.id; });
    var current = 'all';
    var checkLine = 90; // 视口顶部往下一点作为判定线
    cats.forEach(function (id) {
      var sec = document.getElementById('sec-' + id);
      if (sec && sec.getBoundingClientRect().top <= checkLine) current = id;
    });
    tabs.forEach(function (t) {
      t.classList.toggle('active', t.getAttribute('data-cat') === current);
    });
    state.category = current;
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
      state.category = cat;
      renderTabs();
      // 若正在搜索, 先清空以显示全部分组
      if (state.search) { state.search = ''; $('searchInput').value = ''; $('clearSearch').hidden = true; renderMenu(); }
      // 滚动定位到对应分组
      var target = cat === 'all' ? null : document.getElementById('sec-' + cat);
      if (target) {
        var top = target.getBoundingClientRect().top + window.pageYOffset - 58;
        window.scrollTo({ top: top, behavior: 'smooth' });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
    $('searchInput').addEventListener('input', function (e) {
      state.search = e.target.value;
      $('clearSearch').hidden = !state.search;
      renderMenu();
    });
    $('clearSearch').onclick = function () {
      $('searchInput').value = ''; state.search = ''; $('clearSearch').hidden = true; renderMenu();
    };
    $('emptyReset').onclick = function () {
      state.category = 'all'; state.search = ''; $('searchInput').value = '';
      renderTabs(); renderMenu();
    };

    $('menuGrid').addEventListener('click', function (e) {
      var add = e.target.closest('[data-add]');
      if (add) { changeQty(add.getAttribute('data-add'), 1); return; }
      var card = e.target.closest('.dish-card');
      if (card) openDetail(card.getAttribute('data-id'));
    });

    $('cartToggle').onclick = openDrawer;
    $('drawerClose').onclick = closeDrawer;
    $('drawerMask').onclick = closeDrawer;
    $('cartClear').onclick = function () {
      if (!totalQty()) return;
      if (!confirm('确定清空当前点菜吗？')) return;
      state.order = {}; saveOrder(); renderMenu(); renderCartBar(); renderDrawer(); toast('已清空');
    };
    $('cartList').addEventListener('click', function (e) {
      var m = e.target.closest('[data-minus]'), p = e.target.closest('[data-plus]');
      if (m) changeQty(m.getAttribute('data-minus'), -1);
      else if (p) changeQty(p.getAttribute('data-plus'), 1);
    });

    $('orderNote').addEventListener('input', function (e) { state.note = e.target.value; saveOrder(); });
    $('dinerCount').addEventListener('input', function (e) { state.diners = e.target.value; saveOrder(); });

    $('detailMask').onclick = closeDetail;
    $('detailModal').addEventListener('click', function (e) {
      if (e.target.id === 'detailClose' || e.target.id === 'detailClose2') { closeDetail(); return; }
      var p = e.target.closest('[data-dplus]'), m = e.target.closest('[data-dminus]'), a = e.target.closest('[data-dadd]');
      if (p) { var id = p.getAttribute('data-dplus'); changeQty(id, 1); refreshDetailQty(id); }
      else if (m) { var id2 = m.getAttribute('data-dminus'); changeQty(id2, -1); refreshDetailQty(id2); }
      else if (a) { changeQty(a.getAttribute('data-dadd'), 1); toast('已加入点菜'); closeDetail(); openDrawer(); }
    });

    $('shareMask').addEventListener('click', function (e) { if (e.target.id === 'shareMask') closeShare(); });
    $('shareModal').addEventListener('click', function (e) {
      if (e.target.id === 'shareClose') { closeShare(); return; }
      if (e.target.id === 'shareCopyUrl') { copyText($('shareUrlText').value, '链接已复制，发给掌勺人吧'); }
    });
    $('btnCopy').onclick = function () {
      if (!totalQty()) { toast('先点几道菜吧'); return; }
      copyText(buildPlainText(), '清单已复制，粘贴发微信即可');
    };
    $('btnLink').onclick = function () {
      if (!totalQty()) { toast('先点几道菜吧'); return; }
      showShareLink();
    };
    $('btnImage').onclick = function () {
      if (!totalQty()) { toast('先点几道菜吧'); return; }
      showShareImage();
    };
    $('adminLink').onclick = function () { location.href = 'admin.html'; };

    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (!$('shareModal').hidden) closeShare();
      else if (!$('detailModal').hidden) closeDetail();
      else if (!$('cartDrawer').hidden) closeDrawer();
    });
  }

  /* ---------- 启动 ---------- */
  Store.init().then(function () {
    renderMeta();
    renderTabs();
    renderMenu();
    loadOrder();
    renderCartBar();
    bindEvents();
    syncTabOnScroll();
    applyIncomingHash();
  });
})();
