/* BanNote · 11-kb —— 键盘高度
   只管一件事：Java 把系统报的键盘高度（物理像素）送进来，这里换算成 CSS px 写进 --kb。
   别的模块不用问「键盘多高」，样式里写 bottom:var(--kb,0px) 就行。

   为什么要自己管：manifest 是 adjustResize，但安卓在全屏/edge-to-edge 下有时缩窗口、
   有时改成滚页面，表现就是一会儿顶上去一会儿不动。Android 11+ 改成 adjustNothing，
   由 Java 读 ime insets（见 MainActivity），这里只负责落地。

   出口：window.__kb(px)（给 Java 调）、App.kbH()；高度变化时在 document 上派发 'xbkb' 事件。 */
(function(App){
  'use strict';
  var kbNow = 0;

  window.__kb = function(px){
    var dpr = window.devicePixelRatio || 1;
    var h = Math.max(0, Math.round((px || 0) / dpr));
    if (h === kbNow) return;
    kbNow = h;
    try { document.documentElement.style.setProperty('--kb', h + 'px'); } catch(e) {}
    try {
      document.dispatchEvent(new CustomEvent('xbkb', { detail: { h: h } }));
    } catch(e) {}
  };

  App.kbH = function(){ return kbNow; };

  /* 输入框一聚焦就提醒 Java 探一下：万一系统不给 ime 高度，它会退回 adjustResize */
  try {
    document.addEventListener('focusin', function(e){
      var t = e.target;
      if (!t) return;
      var tag = (t.tagName || '').toUpperCase();
      if (tag !== 'TEXTAREA' && tag !== 'INPUT') return;
      try { if (XB.kbProbe) XB.kbProbe(); } catch(err) {}
    }, true);
  } catch(e) {}
})(window.App = window.App || {});
