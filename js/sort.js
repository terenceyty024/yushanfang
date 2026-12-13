/* 独家御膳房 · 长按拖动排序
 * 长按约 450ms 进入拖动模式，移动时交换位置，松手回调新顺序。
 * 兼容触摸与鼠标；未进入拖动模式的点击不受影响。
 */
(function (global) {
  'use strict';

  function enable(opts) {
    var container = opts.container;
    var sel = opts.itemSelector;
    var idAttr = opts.idAttr;
    var onEnd = opts.onEnd || function () {};
    var pressMs = opts.pressMs || 450;
    var ignoreSel = opts.ignoreSelector || null;

    var pressTimer = null, dragEl = null, dragging = false;
    var startX = 0, startY = 0, suppressed = false;
    var oldTouchAction = '';

    function beginDrag() {
      if (!dragEl) return;
      dragging = true;
      oldTouchAction = container.style.touchAction || '';
      container.style.touchAction = 'none';
      document.body.classList.add('lp-sorting');
      dragEl.classList.add('lp-dragging');
      if (navigator.vibrate) { try { navigator.vibrate(20); } catch (e) {} }
    }
    function cleanup() {
      clearTimeout(pressTimer); pressTimer = null;
      if (dragEl) dragEl.classList.remove('lp-dragging');
      container.style.touchAction = oldTouchAction;
      document.body.classList.remove('lp-sorting');
      dragEl = null; dragging = false;
    }

    container.addEventListener('pointerdown', function (e) {
      if (e.button && e.button !== 0) return;
      var item = e.target.closest(sel);
      if (!item) return;
      // 某些子元素有自己的长按交互（例如菜系标签编辑），不启动拖动
      if (ignoreSel && e.target.closest(ignoreSel)) return;
      dragEl = item; startX = e.clientX; startY = e.clientY;
      pressTimer = setTimeout(beginDrag, pressMs);
    });

    window.addEventListener('pointermove', function (e) {
      if (!dragEl) return;
      if (!dragging) {
        if (Math.abs(e.clientX - startX) > 8 || Math.abs(e.clientY - startY) > 8) {
          clearTimeout(pressTimer); pressTimer = null; dragEl = null;
        }
        return;
      }
      e.preventDefault();
      var horizontal = container.classList.contains('lp-horizontal');
      var pos = horizontal ? e.clientX : e.clientY;
      // 直接在同类兄弟里按指针坐标找插入点，避免 elementFromPoint 受浮起层/遮挡影响
      var siblings = Array.prototype.filter.call(container.querySelectorAll(sel), function (el) {
        return el !== dragEl;
      });
      var target = null, after = false;
      for (var i = 0; i < siblings.length; i++) {
        var rect = siblings[i].getBoundingClientRect();
        var mid = horizontal ? rect.left + rect.width / 2 : rect.top + rect.height / 2;
        if (pos < mid) { target = siblings[i]; after = false; break; }
      }
      if (!target && siblings.length) { target = siblings[siblings.length - 1]; after = true; }
      if (target && target !== dragEl) {
        var ref = after ? target.nextSibling : target;
        if (ref !== dragEl) container.insertBefore(dragEl, ref);
      }
    }, { passive: false });

    function finish() {
      if (!dragEl) return;
      var wasDragging = dragging;
      var ids = null;
      if (wasDragging) {
        ids = Array.prototype.map.call(container.querySelectorAll(sel), function (el) {
          return el.getAttribute(idAttr);
        });
      }
      cleanup();
      if (wasDragging) {
        suppressed = true;
        setTimeout(function () { suppressed = false; }, 120);
        onEnd(ids);
      }
    }
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);

    // 拖动结束时吞掉紧随其后的 click，避免误开详情 / 误加菜
    container.addEventListener('click', function (e) {
      if (suppressed) { e.preventDefault(); e.stopPropagation(); }
    }, true);

    return {
      isSuppressed: function () { return suppressed; }
    };
  }

  global.LongPressSort = enable;
})(window);
