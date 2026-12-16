/* BanNote · 26-sort —— 列表拖动排序（原生 touch，不引库）
   长按一行 420ms 进入拖拽，上下拖着换位置，松手交给调用方存顺序。
   点一下（没长按）还是原来的点击，不会误触。
   出口：App.Sort.bind(box, {row, key, hold, onDrop}) */
(function(App){
  'use strict';
  var $ = App.$;

  function bind(box, opts){
    if (!box) return;
    opts = opts || {};
    var rowSel = opts.row || '.srow';
    var hold = opts.hold || 420;
    var timer = null, active = null, startY = 0, dy = 0, h = 0, dragging = false;

    function rows(){
      return Array.prototype.slice.call(box.querySelectorAll(rowSel))
        .filter(function(r){ return r.parentNode === box; });
    }
    function step(){
      var rs = rows();
      if (rs.length < 2) return 0;
      return rs[1].offsetTop - rs[0].offsetTop || rs[0].offsetHeight + 6;
    }
    function swap(a, b){
      if (a.nextSibling === b) box.insertBefore(b, a);
      else box.insertBefore(a, b);
    }
    function reset(){
      if (active) {
        active.style.transform = '';
        active.classList.remove('dragging');
      }
      active = null; dragging = false;
    }

    box.addEventListener('touchstart', function(ev){
      if (ev.touches.length !== 1) return;
      var t = ev.target;
      var row = t.closest ? t.closest(rowSel) : null;
      if (!row || row.parentNode !== box) return;
      active = row; startY = ev.touches[0].clientY; dy = 0; dragging = false;
      clearTimeout(timer);
      timer = setTimeout(function(){
        timer = null;
        /* 有些列表（比如按领域分段的信源）只在特定筛选下才允许拖 */
        if (opts.canDrag && !opts.canDrag(row)) { active = null; return; }
        h = step();
        dragging = true;
        row.classList.add('dragging');
        try { if (navigator.vibrate) navigator.vibrate(12); } catch(e) {}
      }, hold);
    }, {passive: true});

    box.addEventListener('touchmove', function(ev){
      if (!active) return;
      var y = ev.touches[0].clientY;
      if (!dragging) {
        /* 还没到长按时间就滑了 → 当滚动，别拖 */
        if (Math.abs(y - startY) > 8) { clearTimeout(timer); timer = null; active = null; }
        return;
      }
      ev.preventDefault();
      dy = y - startY;
      active.style.transform = 'translateY(' + dy + 'px)';
      var rs = rows();
      var at = rs.indexOf(active);
      if (dy > h / 2 && at >= 0 && at < rs.length - 1) {
        swap(active, rs[at + 1]);
        dy -= h; startY += h;
        active.style.transform = 'translateY(' + dy + 'px)';
      } else if (dy < -h / 2 && at > 0) {
        swap(active, rs[at - 1]);
        dy += h; startY -= h;
        active.style.transform = 'translateY(' + dy + 'px)';
      }
    }, {passive: false});

    function end(ev){
      clearTimeout(timer); timer = null;
      if (dragging) {
        if (ev && ev.cancelable) ev.preventDefault();   // 别让松手变成一次点击
        var order = rows().map(function(r){ return r.getAttribute(opts.key || 'data-id'); })
          .filter(function(x){ return x != null; });
        reset();
        if (opts.onDrop) opts.onDrop(order);
        return;
      }
      reset();
    }
    box.addEventListener('touchend', end, {passive: false});
    box.addEventListener('touchcancel', end);
  }

  App.Sort = { bind: bind };
})(window.App = window.App || {});
