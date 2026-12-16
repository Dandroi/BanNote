/* BanNote · 19-theme —— 主题
   换主题只换 CSS 变量（app.css 顶部那一段），笔记数据和布局都不动。
   加新主题：app.css 写 html[data-theme="x"]{...} + 这里 LIST 加一项（色卡要填）。 */
(function(App){
  'use strict';
  var $ = App.$;

  var LIST = [
    { k:'dark',  n:'曜石黑',   d:'深蓝底，粉做强调',       bg:'#0b0d12', cd:'#151a24', ac:'#ff9ec4', dark:0 },
    { k:'warm',  n:'暖夜纸',   d:'暖黑底，字像纸上的墨',   bg:'#131216', cd:'#211f26', ac:'#f7a3b8', dark:0 },
    { k:'cream', n:'奶油纸',   d:'米白底，白天看着像本子', bg:'#f6f2ea', cd:'#fffdf9', ac:'#d5628c', dark:1 },
    { k:'glass', n:'雾面玻璃', d:'深紫底加光晕，卡片半透', bg:'#111220', cd:'#23253b', ac:'#b18cfa', dark:0 }
  ];

  var cur = 'dark';

  /* 显示大小三档：只改 app.css 的 --fx 系数，字号 / 行高 / 控件高度 / 主要内边距跟着走。
     标准档不挂 data-fs 属性，和老数据完全一样。 */
  var FS = [
    { k:'s', n:'小',   fx:.92 },
    { k:'m', n:'标准', fx:1 },
    { k:'l', n:'大',   fx:1.14 }
  ];
  var fcur = 'm';

  function find(k){
    for (var i = 0; i < LIST.length; i++) if (LIST[i].k === k) return LIST[i];
    return LIST[0];
  }
  function findF(k){
    for (var i = 0; i < FS.length; i++) if (FS[i].k === k) return FS[i];
    return FS[1];
  }
  function get(){ return cur; }
  function name(){ return find(cur).n; }

  /* 当前系数和当前档名，给 30-list 算折叠高度用 */
  function fx(){ return findF(fcur).fx; }
  function fsName(){ return findF(fcur).n; }

  function fsRender(){
    var box = $('stFsSeg'); if (!box) return;
    var bs = box.querySelectorAll ? box.querySelectorAll('b') : [];
    for (var i = 0; i < bs.length; i++) bs[i].className = (bs[i].getAttribute('data-fs') === fcur) ? 'on' : '';
  }

  function setFs(k, save, redraw){
    var t = findF(k);
    fcur = t.k;
    try {
      var h = document.documentElement;
      if (t.k === 'm') h.removeAttribute('data-fs');
      else h.setAttribute('data-fs', t.k);
    } catch(e) {}
    fsRender();
    /* 字号一变，卡片高度全变：清虚拟列表的量高缓存，重画一遍 */
    if (redraw !== false) {
      try { if (App.List && App.List.reflow) App.List.reflow(); } catch(e2) {}
    }
    if (save !== false) {
      var ui = {};
      try { ui = App.Store.readJson('ui.json', {}) || {}; } catch(e3) { ui = {}; }
      ui.fs = t.k;
      try { App.Store.writeJson('ui.json', ui); } catch(e4) {}
    }
  }

  function apply(k, save){
    var t = find(k);
    cur = t.k;
    document.documentElement.setAttribute('data-theme', t.k);
    /* 状态栏和导航栏跟着走，不然浅色主题顶着一条深色边 */
    try { if (window.XB && XB.setBars) XB.setBars(t.bg, !!t.dark); } catch(e) {}
    var e = $('stTheme'); if (e) e.textContent = t.n;
    render();
    if (save !== false) {
      var ui = {};
      try { ui = App.Store.readJson('ui.json', {}) || {}; } catch(e2) { ui = {}; }
      ui.theme = t.k;
      try { App.Store.writeJson('ui.json', ui); } catch(e3) {}
    }
  }

  function row(t){
    return '<div class="thc' + (t.k === cur ? ' on' : '') + '" data-th="' + t.k + '">' +
      '<span class="thsw" style="background:' + t.bg + '">' +
        '<i class="a" style="background:' + t.cd + '"></i>' +
        '<i class="b" style="background:' + t.ac + '"></i>' +
      '</span>' +
      '<span class="thb"><b>' + t.n + '</b><em>' + t.d + '</em></span>' +
      '<span class="thok">' + (t.k === cur ? '✓' : '') + '</span>' +
    '</div>';
  }
  function render(){
    var box = $('thList'); if (!box) return;
    box.innerHTML = LIST.map(row).join('');
  }

  function open(){ render(); App.showPanel('themeview'); }
  function close(){ App.hidePanel('themeview'); }

  function init(){
    var ui = {};
    try { ui = App.Store.readJson('ui.json', {}) || {}; } catch(e) { ui = {}; }
    apply(ui.theme || 'dark', false);
    setFs(ui.fs || 'm', false, false);

    var seg = $('stFsSeg');
    if (seg && seg.addEventListener) seg.addEventListener('click', function(ev){
      var el = ev.target.closest ? ev.target.closest('b[data-fs]') : null;
      if (!el) return;
      var k = el.getAttribute('data-fs');
      if (k === fcur) return;
      setFs(k, true, true);
      App.toast('显示大小：' + fsName());
    });

    $('thClose').onclick = close;
    $('thList').addEventListener('click', function(ev){
      var el = ev.target.closest ? ev.target.closest('.thc') : null;
      if (!el) return;
      var k = el.getAttribute('data-th');
      if (k === cur) return;
      apply(k, true);
      App.toast('换成「' + name() + '」');
    });
  }

  App.Theme = { init: init, open: open, close: close, apply: apply,
                get: get, name: name, list: function(){ return LIST; },
                fx: fx, fsName: fsName, setFs: setFs, fsList: function(){ return FS; } };
})(window.App);
