/* BanNote · 10-core —— 命名空间、共享状态、DOM/文本工具、通用 UI
   规矩：这个文件只放「所有模块都要用的东西」，不放任何具体功能。
   共享状态 App.State 里的数据，写的时候一律走 App.Store，别处只读。 */
(function(App){
  'use strict';

  App.State = {
    items: [],                                                 // 笔记全量（memo.jsonl）
    baseDir: '',                                               // 手机上的数据目录
    meta: { pinned: [] },                                      // 置顶标签（meta.json）
    ins: { views: [], last: {}, runs: [], range: 'all', tags: [], budget: 24000 }, // 视角与报告（insights.json）
    ai: { prov: 'DeepSeek', cfgs: {} },                        // AI 连接（ai.json）
    profile: null                                              // 我的资料（profile.json）
  };
  var S = App.State;

  function $(id){ return document.getElementById(id); }

  function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g, function(c){
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }

  function pad(n){ return n<10 ? '0'+n : ''+n; }

  function uid(){ return Date.now().toString(36) + Math.random().toString(36).slice(2,7); }

  function toast(m){
    var t = $('toast'); t.textContent = m; t.className = 'on';
    clearTimeout(t._h); t._h = setTimeout(function(){ t.className = ''; }, 1500);
  }

  /* 带一个按钮的 toast：toastAct('已存','补一句', fn)，6 秒内可点 */
  function toastAct(text, label, fn){
    var t = $('toast');
    if (!t) { return; }
    t.innerHTML = '<span>' + esc(text) + '</span>' +
      (label ? '<b class="ta">' + esc(label) + '</b>' : '');
    t.className = 'on act';
    var b = t.querySelector ? t.querySelector('.ta') : null;
    if (b) {
      b.onclick = function(ev){
        ev.stopPropagation();
        hideToast();
        if (fn) fn();
      };
    }
    clearTimeout(t._h);
    t._h = setTimeout(hideToast, 6000);
  }

  function hideToast(){
    var t = $('toast'); if (!t) return;
    t.className = ''; t.innerHTML = ''; clearTimeout(t._h);
  }

  function dayKey(ts){
    var d = new Date(ts); return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
  }

  function dayLabel(ts){
    var d = new Date(ts), now = new Date();
    var k = dayKey(ts), tk = dayKey(now.getTime());
    if (k === tk) return '今天';
    var y = new Date(now.getTime() - 86400000);
    if (k === dayKey(y.getTime())) return '昨天';
    var w = ['周日','周一','周二','周三','周四','周五','周六'][d.getDay()];
    return (d.getMonth()+1)+'月'+d.getDate()+'日 '+w;
  }

  function hhmm(ts){ var d = new Date(ts); return pad(d.getHours())+':'+pad(d.getMinutes()); }

  function fmtDate(ts){
    var d = new Date(ts);
    return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+' '+hhmm(ts);
  }

  function wordCount(t){ return String(t||'').replace(/\s+/g,'').length; }

  function extractLinks(text){
    var m = (text||'').match(/https?:\/\/[^\s<>"'）)】]+/g);
    return m ? m.slice(0,5) : [];
  }

  /* 点正文里的链接：交给系统浏览器打开。
     为什么挂在元素内联 onclick 上、不靠 document 委托：
     WebView 里 document 层的点击委托对卡片正文里的 <a> 不生效（实测公众号/知乎点了没反应），
     元素自己身上的 onclick 才稳。内联里 return false = 阻止 href="#" 跳到页首。 */
  function openLink(u){
    if (!u || !/^https?:\/\//i.test(u)) return false;
    try { XB.openUrl(u); }
    catch(e) { try { XB.copy(u); App.toast('链接已复制'); } catch(e2) {} }
    return false;
  }
  App.openLink = openLink;

  function linkHref(u){
    return '" href="#" data-u="' + u +
      '" onclick="return App.openLink(this.getAttribute(\'data-u\'))';
  }

  function linkify(text){
    var s = esc(text);
    return s.replace(/https?:\/\/[^\s<]+/g, function(u){
      return '<a href="#" data-u="'+u+'" onclick="return App.openLink(this.getAttribute(\'data-u\'))">'+u+'</a>';
    });
  }

  /* 有没有全屏子页开着（悬浮球和抽屉手势都要看它） */
  function panelOpen(){
    try {
      var fs = document.querySelectorAll('.fv');
      for (var i = 0; i < fs.length; i++) {
        if (fs[i].style && fs[i].style.display === 'flex' && !fs[i]._pnOut) return true;
      }
    } catch(e) {}
    return false;
  }

  /* 有全屏面板开着时，藏起首页的 AI 悬浮球。
     例外：资讯阅读页要留着——读文章时随时能点开「问」（v3.48.1，球已经提到 z-index 80）。 */
  function syncFab(){
    var f = $('fab'); if (!f) return;
    var keep = false;
    try {
      /* 资讯页留着球，但对话面板 / AI 管理一压上来就得藏，不然球浮在它们上面 */
      keep = App.isOpen('feedread') && !App.isOpen('talkview') && !App.isOpen('mgview');
    } catch(e) {}
    f.style.display = (panelOpen() && !keep) ? 'none' : '';
  }

  /* 右下「收起」药丸出现时，悬浮球往上让开（拖动过的球不自动挪） */
  function fabLift(on){
    var f = $('fab'); if (!f) return;
    if (f.getAttribute('data-moved') === '1') return;
    f.className = on ? 'lift' : '';
  }

  /* ---- 全屏面板：进场 / 退场 / 状态（v3.30.0）----
     动画全在 app.css 的 .fv / .pn-in / .pn-out 里，这里只管状态：
     · 「开着」= style.display === 'flex' 且不在退场（_pnOut 为假）→ 一律用 isOpen(id) 判，别再直接读 display
     · hidePanel 先挂 pn-out 滑出去，PN_OUT_MS 之后才 display:none；这期间 isOpen 已经是假
     · 退场途中又 showPanel：撤掉 pn-out 滑回来，不重播进场
     · 退场途中又 hidePanel：直接忽略，不然返回键连按会把同一层重复关一遍 */
  var PN_OUT_MS = 260;

  /* 假元素（测试环境）没有 classList，所以用字符串增删 class */
  function hasCls(e, c){ return (' ' + (e.className || '') + ' ').indexOf(' ' + c + ' ') >= 0; }
  function addCls(e, c){ if (!hasCls(e, c)) e.className = ((e.className || '') + ' ' + c).replace(/^\s+|\s+$/g, ''); }
  function rmCls(e, c){
    var s = (e.className || '').split(/\s+/), o = [];
    for (var i = 0; i < s.length; i++) if (s[i] && s[i] !== c) o.push(s[i]);
    e.className = o.join(' ');
  }

  function isOpen(id){
    var e = $(id);
    return !!(e && e.style && e.style.display === 'flex' && !e._pnOut);
  }

  function reduceMotion(){
    try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
    catch(e) { return false; }
  }

  function showPanel(id){
    var e = $(id); if (!e) return;
    var wasOpen = e.style.display === 'flex', wasOut = !!e._pnOut;
    if (e._pnT) { clearTimeout(e._pnT); e._pnT = 0; }
    e._pnOut = false;
    rmCls(e, 'pn-out');
    e.style.position = 'fixed';
    e.style.left = '0'; e.style.top = '0'; e.style.right = '0';
    e.style.bottom = 'var(--kb,0px)';
    /* z-index 归 app.css 管，这里千万别写死 76：内联会盖掉样式表，
       #talkview / #mgview 在 CSS 里抬到 78 才压得住资讯阅读页。
       v3.48.3 加了 CSS 78 但被这行 76 顶掉，等于白修——所以现在一律不设。 */
    e.style.zIndex = '';
    e.style.flexDirection = 'column';
    e.style.overflow = 'hidden';
    e.style.display = 'flex';
    /* 刚从关着变成开着：先摆到「右侧 + 透明」的起点，再让它滑进来 */
    if (!wasOpen && !wasOut) {
      addCls(e, 'pn-in');
      void e.offsetWidth;            /* 逼浏览器先算一帧起点样式，不然过渡不触发 */
      rmCls(e, 'pn-in');
    }
    syncFab();
  }

  function hidePanel(id){
    var e = $(id); if (!e) return;
    if (e._pnOut) return;                                   /* 已经在退场，别重播 */
    if (e.style.display !== 'flex' || reduceMotion()) {     /* 没开着 / 系统要求少动效：直接关 */
      e.style.display = 'none'; syncFab(); return;
    }
    e._pnOut = true;
    addCls(e, 'pn-out');
    e._pnT = setTimeout(function(){
      e._pnT = 0; e._pnOut = false;
      rmCls(e, 'pn-out');
      e.style.display = 'none';
      syncFab();
    }, PN_OUT_MS);
    syncFab();
  }

  /* 不播退场、立刻关并清干净状态（goHome 这种「一次全收」的场合用） */
  function closePanelNow(el){
    if (!el || !el.style) return;
    if (el._pnT) { clearTimeout(el._pnT); el._pnT = 0; }
    el._pnOut = false;
    rmCls(el, 'pn-in'); rmCls(el, 'pn-out');
    el.style.display = 'none';
  }

  /* 通用输入弹层：App.ask({title, placeholder, value, hint, ok(v)}) */
  var askOk = null;
  function ask(opt){
    opt = opt || {};
    if (!$('askbox')) return;
    $('askTitle').textContent = opt.title || '';
    $('askInput').value = opt.value || '';
    $('askInput').placeholder = opt.placeholder || '';
    $('askHint').textContent = opt.hint || '';
    askOk = opt.ok || null;
    $('askbox').className = 'on';
    setTimeout(function(){ try { $('askInput').focus(); } catch(e) {} }, 80);
  }
  function closeAsk(){
    if ($('askbox')) $('askbox').className = '';
    askOk = null;
  }
  function askValue(){
    var v = $('askInput') ? $('askInput').value : '';
    var fn = askOk;
    closeAsk();
    if (fn) fn(v);
  }

  function bindLong(el, fn){
    var t = null, fired = false;
    el.addEventListener('touchstart', function(){
      fired = false; clearTimeout(t);
      t = setTimeout(function(){ fired = true; fn(); }, 420);
    }, {passive:true});
    el.addEventListener('touchmove', function(){ clearTimeout(t); }, {passive:true});
    el.addEventListener('touchend', function(){ clearTimeout(t); });
    el.addEventListener('click', function(ev){ if (fired) { fired = false; ev.stopPropagation(); } });
  }

  /* 界面里内联用的小图标（统一 24 网格、线宽 1.6、圆头圆角）。要加新的就往这里添，别在模块里各写各的。 */
  App.IC = {
    doc: '<svg class="ic-doc" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"'
       + ' stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>'
       + '<path d="M9 12h6M9 16h6"/></svg>'
  };
  App.$ = $; App.esc = esc; App.pad = pad; App.uid = uid; App.toast = toast;
  App.toastAct = toastAct; App.hideToast = hideToast;
  App.dayKey = dayKey; App.dayLabel = dayLabel; App.hhmm = hhmm; App.fmtDate = fmtDate;
  App.wordCount = wordCount; App.extractLinks = extractLinks; App.linkify = linkify;
  App.showPanel = showPanel; App.hidePanel = hidePanel; App.isOpen = isOpen;
  App.closePanelNow = closePanelNow; App.bindLong = bindLong;
  App.ask = ask; App.closeAsk = closeAsk; App.askValue = askValue;
  App.syncFab = syncFab; App.panelOpen = panelOpen; App.fabLift = fabLift;
})(window.App = window.App || {});
