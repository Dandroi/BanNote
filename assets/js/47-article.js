/* BanNote · 47-article —— 链接正文
   转发进来的链接，把网页正文抓下来存成 article/<笔记id>.txt，
   这样 AI 处理时能真的「读过」原文，而不是只有一个标题。
   网络走 Java 的 HttpKit.article（绕跨域），抽取在 Article.java；这里只管触发、缓存、界面。 */
(function(App){
  'use strict';
  var $ = App.$, esc = App.esc, toast = App.toast;
  var showPanel = App.showPanel, hidePanel = App.hidePanel;

  var BUSY = {};        // id → true，正在抓
  var CACHE = {};       // id → 正文（读过的文件放内存，别反复读盘）
  var WEEK = 7 * 24 * 3600 * 1000;
  var cur = '';         // 预览面板里是哪条

  function hostOf(url){
    var m = String(url || '').match(/^https?:\/\/([^\/?#]+)/i);
    return m ? m[1].replace(/^www\./, '') : '';
  }

  function fmtNum(n){
    n = n || 0;
    return n >= 10000 ? (n / 10000).toFixed(1) + ' 万' : String(n);
  }

  /* ---------- 数据 ---------- */

  /** 记一笔抓取结果：直接改 art 再 changed()，不动 mt（抓正文不算修改笔记） */
  function setArt(id, art){
    var it = App.Store.get(id);
    if (!it) return;
    it.art = art;
    try { App.Store.changed(id); } catch(e) {}
  }

  /** 触发抓取。返回 true 表示真的发出去了 */
  function fetch(id, force){
    var it = App.Store.get(id);
    if (!it) return false;
    var url = (it.links && it.links[0]) || '';
    if (!url) return false;
    var old = it.art || {};
    if (!force && old.u === url && old.st === 'ok' && old.ts && (Date.now() - old.ts) < WEEK) return false;
    if (BUSY[id]) return false;
    BUSY[id] = true;
    try {
      XB.fetchArticle(id, url);
    } catch(e) {
      delete BUSY[id];
      return false;
    }
    var host = hostOf(url);
    setArt(id, { u: url, h: host, c: 0, ts: Date.now(), st: 'run' });
    if (App.isOpen('artview') && cur === id) renderPanel();
    return true;
  }

  window.__onArticle = function(id, code, text, err){
    delete BUSY[id];
    var it = App.Store.get(id);
    if (!it) return;
    var url = (it.links && it.links[0]) || '';
    var host = hostOf(url);
    text = String(text || '');

    if (code >= 400 || !text.length) {
      setArt(id, { u: url, h: host, c: 0, ts: Date.now(), st: 'fail', msg: err || '没抓到正文' });
      toast('链接正文没抓到：' + (err || '页面里没内容'));
    } else {
      try { XB.writeRel('article/' + id + '.txt', text); } catch(e) {}
      CACHE[id] = text;
      var st = text.length < 200 ? 'short' : 'ok';
      setArt(id, { u: url, h: host, c: text.length, ts: Date.now(), st: st });
      toast(st === 'short'
        ? '只读到 ' + text.length + ' 字，这页可能要登录或是动态页面'
        : '已读到链接正文 ' + fmtNum(text.length) + ' 字');
    }
    if (App.isOpen('artview') && cur === id) renderPanel();
  };

  /** 取某条笔记的正文（有缓存走缓存） */
  function text(id){
    if (CACHE[id] != null) return CACHE[id];
    var s = '';
    try { s = XB.readRel('article/' + id + '.txt') || ''; } catch(e) { s = ''; }
    CACHE[id] = s;
    return s;
  }

  /** 按链接找回正文（编辑器里只有文字、没有 id 的时候用） */
  function byUrl(url){
    if (!url) return '';
    var all = App.Store.all();
    for (var i = 0; i < all.length; i++) {
      var it = all[i];
      if (!it.art || it.art.u !== url || it.art.st !== 'ok') continue;
      var t = text(it.id);
      if (t) return t;
    }
    return '';
  }

  function clear(id){
    var it = App.Store.get(id);
    if (!it) return;
    try { XB.delFile('article/' + id + '.txt'); } catch(e) {}
    delete CACHE[id];
    it.art = null;
    try { App.Store.changed(id); } catch(e) {}
  }

  /* ---------- 卡片上的小标记 ---------- */

  function badge(it){
    var m = it && it.art;
    if (!m || !m.u) return '';
    var cls = 'artb' + (m.st === 'fail' ? ' fail' : (m.st === 'short' ? ' short' : ''));
    var label;
    if (m.st === 'run') label = App.IC.doc + ' 读正文中…';
    else if (m.st === 'fail') label = App.IC.doc + ' 没读到正文';
    else label = App.IC.doc + ' 正文 ' + fmtNum(m.c) + ' 字';
    return '<span class="' + cls + '" data-art="' + esc(it.id) + '">' + label + '</span>';
  }

  /* ---------- 预览面板 ---------- */

  function show(id){
    var it = App.Store.get(id);
    if (!it) return;
    cur = id;
    showPanel('artview');
    renderPanel();
  }

  function close(){ hidePanel('artview'); cur = ''; }

  function renderPanel(){
    var it = App.Store.get(cur);
    var box = $('artBody'), meta = $('artMeta');
    if (!it) { close(); return; }
    var m = it.art || {};
    var t = (m.st === 'ok' || m.st === 'short') ? text(cur) : '';
    $('artTitle').textContent = '链接正文' + (m.h ? ' · ' + m.h : '');
    if (m.st === 'run') {
      meta.textContent = '正在读网页…';
      box.textContent = '';
      return;
    }
    if (m.st === 'fail') {
      meta.textContent = '没读到：' + (m.msg || '页面里没内容') + '（有些站要登录或靠 JS 渲染，抓不到）';
      box.textContent = '';
      return;
    }
    if (!t) {
      meta.textContent = '还没抓过这条链接的正文。';
      box.textContent = '';
      return;
    }
    meta.textContent = fmtNum(t.length) + ' 字 · ' + App.fmtDate(m.ts) + (m.st === 'short' ? ' · 只读到一点，可能没抓全' : '');
    box.textContent = t;
    if (App.Gloss) App.Gloss.mark(box);
  }

  /* ---------- 绑定 ---------- */

  function init(){
    $('artClose').onclick = close;
    $('artAgain').onclick = function(){
      if (!cur) return;
      if (!fetch(cur, true)) { toast('这条没有可重抓的链接'); return; }
      renderPanel();
    };
    $('artDel').onclick = function(){
      if (!cur) return;
      clear(cur);
      renderPanel();
      toast('删了这条的正文，笔记本身没动');
    };
    // 卡片上的「正文 N 字」小标记：捕获阶段拦下来，别让卡片自己展开/打开
    document.addEventListener('click', function(ev){
      var el = ev.target && ev.target.closest ? ev.target.closest('.artb') : null;
      if (!el) return;
      ev.preventDefault();
      ev.stopPropagation();
      show(el.getAttribute('data-art'));
    }, true);
  }

  App.Article = {
    init: init, fetch: fetch, text: text, byUrl: byUrl, clear: clear,
    badge: badge, show: show, close: close, host: hostOf
  };
})(window.App = window.App || {});
