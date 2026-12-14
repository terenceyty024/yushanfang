/* 独家御膳房 · 数据层
 * 读取 data/recipes.json；网络不可用时回退本地缓存或内置样例。
 * 所有路径均为相对路径，兼容 GitHub Pages 子目录部署。
 */
(function (global) {
  'use strict';

  var CACHE_KEY = 'yushanfang_data_cache_v1';
  var SAVED_KEY = 'yushanfang_saved_v1'; // 后台保存成功后的最新版本，优先于还在传播的 CDN 副本
  var DATA_URL = 'data/recipes.json';

  // 内置兜底数据：仅在 file:// 直接打开、无法 fetch 时用于预览
  var DEFAULT_DATA = {
    meta: {
      name: '独家御膳房',
      slogan: '点一道家常，暖一桌时光',
      notice: '今日想吃什么，点好了发给掌勺人',
      owner: '御膳房掌勺人',
      updatedAt: '2026-12-13'
    },
    cuisines: [
      { id: 'yue', name: '粤味', emoji: '🥢', color: '#C0392B' },
      { id: 'jiangzhe', name: '江浙', emoji: '🍃', color: '#27AE60' },
      { id: 'dongbei', name: '东北', emoji: '❄️', color: '#2980B9' },
      { id: 'xinan', name: '川湘云贵', emoji: '🌶️', color: '#D35400' },
      { id: 'yiguo', name: '异国', emoji: '🌏', color: '#8E44AD' },
      { id: 'jiachang', name: '家常', emoji: '🏠', color: '#16A085' },
      { id: 'yinpin', name: '饮品', emoji: '🥤', color: '#E67E9F' }
    ],
    categories: [
      { id: 'signature', name: '招牌硬菜', emoji: '🔥', color: '#C0392B', desc: '压轴登场' },
      { id: 'hot', name: '家常热菜', emoji: '🍳', color: '#D68910', desc: '下饭首选' },
      { id: 'cold', name: '清爽凉菜', emoji: '🥗', color: '#27AE60', desc: '开胃解腻' },
      { id: 'soup', name: '汤羹炖品', emoji: '🍲', color: '#8E44AD', desc: '暖胃暖心' },
      { id: 'staple', name: '主食面点', emoji: '🍚', color: '#2980B9', desc: '填饱肚子' },
      { id: 'dessert', name: '甜品饮品', emoji: '🍮', color: '#E67E9F', desc: '圆满收尾' }
    ],
    recipes: [
      {
        id: 'hongshaorou', name: '外婆红烧肉', category: 'signature', emoji: '🥩', photo: '', color: '#C0392B',
        description: '肥而不腻，入口即化，最像家的味道',
        ingredients: ['五花肉 500g', '冰糖 25g', '生抽 3勺', '老抽 1勺', '八角 2颗', '姜片 4片'],
        steps: ['五花肉切块焯水', '炒糖色后下肉翻炒上色', '小火慢炖 60 分钟', '大火收汁'],
        tags: ['招牌', '微甜'], recommended: true, order: 1
      },
      {
        id: 'zhengliu', name: '清蒸鲈鱼', category: 'signature', emoji: '🐟', photo: '', color: '#16A085',
        description: '鲜嫩多汁，十分钟搞定的硬菜',
        ingredients: ['鲈鱼 1条', '姜丝 15g', '葱丝 15g', '蒸鱼豉油 3勺'],
        steps: ['腌制去腥', '大火蒸 8 分钟', '淋豉油浇热油'],
        tags: ['招牌', '快手'], recommended: true, order: 2
      },
      {
        id: 'kelejichi', name: '可乐鸡翅', category: 'hot', emoji: '🍗', photo: '', color: '#E67E22',
        description: '零失败，孩子最爱',
        ingredients: ['鸡中翅 10只', '可乐 1罐', '生抽 2勺', '姜片 3片'],
        steps: ['鸡翅焯水', '煎至金黄', '倒可乐焖煮收汁'],
        tags: ['微甜', '零失败'], recommended: true, order: 1
      },
      {
        id: 'fanqiechadan', name: '番茄炒蛋', category: 'hot', emoji: '🍅', photo: '', color: '#E74C3C',
        description: '永远吃不腻的家常经典',
        ingredients: ['番茄 3个', '鸡蛋 4个', '白糖 1勺'],
        steps: ['鸡蛋炒散', '番茄炒出沙汁', '混合翻炒'],
        tags: ['快手', '经典'], recommended: false, order: 2
      },
      {
        id: 'yumipaigu', name: '玉米排骨汤', category: 'soup', emoji: '🌽', photo: '', color: '#F39C12',
        description: '清甜滋润，一锅暖全家',
        ingredients: ['排骨 500g', '玉米 2根', '胡萝卜 1根', '姜片 3片'],
        steps: ['排骨焯水', '小火炖 60 分钟', '加盐调味'],
        tags: ['滋补'], recommended: true, order: 1
      },
      {
        id: 'yangzhiganlu', name: '杨枝甘露', category: 'dessert', emoji: '🥭', photo: '', color: '#E67E9F',
        description: '港式经典，甜而不腻',
        ingredients: ['芒果 2个', '西柚 半个', '西米 50g', '椰浆 200ml'],
        steps: ['西米煮透明', '芒果打泥', '混合冷藏'],
        tags: ['甜品', '冰爽'], recommended: true, order: 1
      }
    ]
  };

  // 依据菜名关键词推断菜系：数据字段缺失时的兜底，避免后台旧草稿覆盖标签后前台空白
  var CUISINE_RULES = [
    ['yinpin', /酒|饮|果味|柠檬|葡萄|石榴|梅|无花果|热红酒|可乐|可乐/],
    ['jiangzhe', /家烧|糖醋|油爆|大闸蟹|腌笃鲜|草头|黄鱼年糕|带鱼|东坡|龙井|本帮/],
    ['dongbei', /锅包肉|酸菜|血肠|蚕蛹|豆角|东北|溜肉段|地三鲜/],
    ['xinan', /小炒肉|牛肝菌|辣子|麻婆|云南|菌子|剁椒/],
    ['yiguo', /泰式|意式|意大利|部队锅|三文鱼|咖喱|日式|韩式|奶油/],
    ['yue', /啫啫|清蒸|白灼|潮汕|生腌|东星斑|笋壳鱼|斑节虾|九肚鱼|皮皮虾|生蚝|牛肉火锅|椰子鸡|牛腩煲|卤牛腱|菜心|吊龙|沙姜|姜葱|煲仔/]
  ];
  function guessCuisine(name) {
    var s = String(name || '');
    for (var i = 0; i < CUISINE_RULES.length; i++) {
      if (CUISINE_RULES[i][1].test(s)) return CUISINE_RULES[i][0];
    }
    return 'jiachang';
  }
  function stampOf(data) {
    var m = data && data.meta ? data.meta : null;
    var t = m ? (m.savedAt || m.updatedAt) : '';
    var n = Date.parse(t);
    return isNaN(n) ? 0 : n;
  }

  function normalize(raw) {
    var src = raw || {};
    var d = {};
    d.meta = Object.assign({}, DEFAULT_DATA.meta, src.meta || {});
    d.categories = Array.isArray(src.categories) ? src.categories.slice() : DEFAULT_DATA.categories.slice();
    d.cuisines = Array.isArray(src.cuisines) && src.cuisines.length ? src.cuisines.slice() : DEFAULT_DATA.cuisines.slice();
    d.recipes = Array.isArray(src.recipes) ? src.recipes.slice() : DEFAULT_DATA.recipes.slice();

    d.recipes.forEach(function (r, i) {
      r.id = r.id || ('recipe_' + i);
      r.category = r.category || (d.categories[0] && d.categories[0].id) || '';
      r.name = r.name || '未命名菜品';
      r.emoji = r.emoji || '🍽️';
      var photos = Array.isArray(r.photos) ? r.photos.filter(Boolean).slice() : [];
      if (!photos.length && r.photo) photos = [r.photo];
      r.photos = photos;
      r.photo = photos[0] || '';
      r.cuisine = r.cuisine || guessCuisine(r.name);
      r.color = r.color || '#C0392B';
      r.description = r.description || '';
      r.tags = Array.isArray(r.tags) ? r.tags : [];
      r.recommended = !!r.recommended;
      r.order = typeof r.order === 'number' ? r.order : (i + 1);
      if (!Array.isArray(r.ingredients)) {
        r.ingredients = typeof r.ingredients === 'string'
          ? r.ingredients.split(/[、,，\n]/).map(function (s) { return s.trim(); }).filter(Boolean)
          : [];
      }
      if (!Array.isArray(r.steps)) {
        r.steps = typeof r.steps === 'string'
          ? r.steps.split(/\n+/).map(function (s) { return s.trim(); }).filter(Boolean)
          : [];
      }
    });
    d.recipes.sort(function (a, b) {
      var ca = d.categories.findIndex(function (c) { return c.id === a.category; });
      var cb = d.categories.findIndex(function (c) { return c.id === b.category; });
      if (ca !== cb) return ca - cb;
      return a.order - b.order;
    });
    return d;
  }

  var Store = {
    data: null,
    loadedFrom: '',

    init: function (forceReload) {
      var self = this;
      if (self.data && !forceReload) return Promise.resolve(self.data);
      var saved = self.getSaved();
      return fetch(DATA_URL + '?t=' + Date.now(), { cache: 'no-store' })
        .then(function (res) {
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return res.json();
        })
        .then(function (json) {
          var use = json, from = 'network';
          // 本地刚保存的版本比线上 CDN 副本新时优先用本地，避免「保存了却看不到」
          if (saved && saved.data && Array.isArray(saved.data.recipes) && stampOf(saved.data) > stampOf(json)) {
            use = saved.data; from = 'local';
          }
          self.data = normalize(JSON.parse(JSON.stringify(use)));
          self.loadedFrom = from;
          self.saveCache(use);
          return self.data;
        })
        .catch(function () {
          var use = null, from = '';
          if (saved && saved.data && Array.isArray(saved.data.recipes)) { use = saved.data; from = 'local'; }
          else {
            var cached = null;
            try { cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); } catch (e) { cached = null; }
            if (cached && Array.isArray(cached.recipes)) { use = cached; from = 'cache'; }
          }
          if (use) {
            self.data = normalize(JSON.parse(JSON.stringify(use)));
            self.loadedFrom = from;
          } else {
            self.data = normalize(DEFAULT_DATA);
            self.loadedFrom = 'builtin';
          }
          return self.data;
        });
    },

    saveCache: function (data) {
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(data)); } catch (e) { /* 忽略容量超限 */ }
    },
    saveSaved: function (data, sha) {
      try {
        localStorage.setItem(SAVED_KEY, JSON.stringify({
          data: data, sha: sha || '', time: Date.now()
        }));
      } catch (e) { /* 忽略容量超限 */ }
    },
    getSaved: function () {
      try { return JSON.parse(localStorage.getItem(SAVED_KEY) || 'null'); } catch (e) { return null; }
    },
    clearSaved: function () {
      try { localStorage.removeItem(SAVED_KEY); } catch (e) { /* noop */ }
    },
    clearCache: function () {
      try { localStorage.removeItem(CACHE_KEY); } catch (e) { /* noop */ }
    },

    get meta() { return this.data ? this.data.meta : DEFAULT_DATA.meta; },
    get categories() { return this.data ? this.data.categories : DEFAULT_DATA.categories; },
    get cuisines() { return this.data ? this.data.cuisines : DEFAULT_DATA.cuisines; },
    get recipes() { return this.data ? this.data.recipes : DEFAULT_DATA.recipes; },

    getRecipe: function (id) {
      return this.recipes.find(function (r) { return r.id === id; }) || null;
    },
    getCategory: function (id) {
      return this.categories.find(function (c) { return c.id === id; }) || null;
    },
    photoUrl: function (recipe) {
      return recipe && recipe.photo ? recipe.photo : null;
    },
    photoUrls: function (recipe) {
      if (!recipe) return [];
      var arr = Array.isArray(recipe.photos) ? recipe.photos.filter(Boolean).slice() : [];
      if (!arr.length && recipe.photo) arr = [recipe.photo];
      return arr;
    },
    defaultData: DEFAULT_DATA
  };

  global.Store = Store;
})(window);
