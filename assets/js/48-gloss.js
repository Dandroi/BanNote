/* BanNote · 48-gloss —— 概念索引与划线
   干什么：记着「哪些词解释过、解释存在哪条笔记里」，在正文里给它们打点，
   点一下弹出上次的解释。只管数据 + 标记，不调 AI（调 AI 在 49-selact）。

   数据：gloss.json = { v:1, list:[{ t, a:[别名], id:解释笔记id, ts, src }] }
     t  = 概念名（按原样显示）
     a  = 别名（同一概念的别的写法，也一起划线）
     id = 存解释的那条笔记；找不到就当没解释过（懒清理，不写盘）

   规矩：数据文件读写只走 App.Store.readJson/writeJson；本模块不碰 memo.jsonl。
   标错了能自己收拾：unmark() 把 span 换回文本节点。 */
(function(App){
  'use strict';
  var $ = App.$;
  var FILE = 'gloss.json', VER = 1;
  var MAXHIT = 3;                 /* 一条正文里同一个概念最多标几处，免得满屏虚线 */

  var st = { list: [] };
  var rx = null, rxDirty = true;

  /* ---------- 归一 ---------- */
  function key(s){ return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().toLowerCase(); }
  /* 概念名去掉首尾的空白和标点（选中时很容易带上句号、引号） */
  function clean(s){
    return String(s == null ? '' : s)
      .replace(/^[\s"'“”‘’《》〈〉「」『』()（）\[\]【】,.，。:：;；!！?？、·…—-]+/, '')
      .replace(/[\s"'“”‘’《》〈〉「」『』()（）\[\]【】,.，。:：;；!！?？、·…—-]+$/, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function good(t){ return t.length >= 2 && t.length <= 24 && t.indexOf('\n') < 0; }
  function save(){ App.Store.writeJson(FILE, { v: VER, list: st.list }); }

  /* ---------- 数据 ---------- */
  function init(){
    var o = null;
    try { o = App.Store.readJson(FILE, null); } catch(e) { o = null; }
    st.list = [];
    if (o && Array.isArray(o.list)) {
      o.list.forEach(function(x){
        if (!x || typeof x !== 'object') return;
        var t = clean(x.t);
        if (!good(t)) return;
        if (find(key(t))) return;                  /* 同名的只留第一条 */
        st.list.push({
          t: t,
          a: (Array.isArray(x.a) ? x.a : []).map(clean).filter(good).slice(0, 6),
          id: String(x.id || ''),
          ts: +x.ts || 0,
          src: x.src === 'feed' ? 'feed' : 'note'
        });
      });
    }
    rxDirty = true;
  }

  function list(){ return st.list.slice(); }
  function byKey(k){ k = key(k); for (var i = 0; i < st.list.length; i++) if (key(st.list[i].t) === k) return st.list[i]; return null; }

  /* 按概念名或别名找（划线的 data-gl 存的是命中时的那段原文，可能是别名） */
  function find(term){
    var k = key(term);
    if (!k) return null;
    for (var i = 0; i < st.list.length; i++) {
      var e = st.list[i];
      if (key(e.t) === k) return e;
      for (var j = 0; j < e.a.length; j++) if (key(e.a[j]) === k) return e;
    }
    return null;
  }

  /* 记一个概念。同一个概念重复记就是更新指向（会覆盖上次的解释笔记） */
  function add(term, noteId, opts){
    var t = clean(term);
    if (!good(t)) return null;
    var e = byKey(t);
    opts = opts || {};
    if (!e) {
      e = { t: t, a: [], id: '', ts: 0, src: 'note' };
      st.list.push(e);
    }
    e.t = t;
    if (noteId) e.id = String(noteId);
    if (opts.a) e.a = opts.a.map(clean).filter(good).slice(0, 6);
    if (opts.src) e.src = opts.src === 'feed' ? 'feed' : 'note';
    e.ts = Date.now();
    rxDirty = true;
    save();
    return e;
  }

  function drop(term){
    var e = find(term);
    if (!e) return false;
    st.list = st.list.filter(function(x){ return x !== e; });
    rxDirty = true;
    save();
    return true;
  }

  /* 解释笔记被删了：把指向它的概念一起摘掉（返回摘了几个） */
  function prune(){
    var before = st.list.length;
    st.list = st.list.filter(function(e){ return !e.id || !!App.Store.get(e.id); });
    if (st.list.length !== before) { rxDirty = true; save(); }
    return before - st.list.length;
  }

  /* 导入备份：按概念名并集，本地已有的（改过的）不覆盖 */
  function mergeFrom(src){
    if (!src || !Array.isArray(src.list)) return 0;
    var add = 0;
    src.list.forEach(function(x){
      if (!x || typeof x !== 'object') return;
      var t = clean(x.t);
      if (!good(t) || byKey(t)) return;
      st.list.push({
        t: t,
        a: (Array.isArray(x.a) ? x.a : []).map(clean).filter(good).slice(0, 6),
        id: String(x.id || ''),
        ts: +x.ts || 0,
        src: x.src === 'feed' ? 'feed' : 'note'
      });
      add++;
    });
    if (add) { rxDirty = true; save(); }
    return add;
  }

  /* ---------- 匹配 ---------- */
  function escRe(s){ return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  function regex(){
    if (!rxDirty && rx !== undefined) return rx;
    var seen = {}, words = [];
    st.list.forEach(function(e){
      [e.t].concat(e.a).forEach(function(w){
        w = clean(w);
        if (!good(w)) return;
        var k = key(w);
        if (seen[k]) return;
        seen[k] = 1; words.push(w);
      });
    });
    /* 长的先匹配：先试「上下文窗口」，别先命中「窗口」 */
    words.sort(function(a, b){ return b.length - a.length; });
    rx = words.length ? new RegExp(words.map(escRe).join('|'), 'gi') : null;
    rxDirty = false;
    return rx;
  }

  /* 这些标签里的字不碰：链接、代码、输入框，已经标过的也不再进 */
  function skipTag(p){
    while (p && p.nodeType === 1) {
      var tag = String(p.tagName || '').toUpperCase();
      if (tag === 'A' || tag === 'CODE' || tag === 'PRE' || tag === 'SCRIPT' ||
          tag === 'STYLE' || tag === 'TEXTAREA') return true;
      var cls = ' ' + String(p.className || '') + ' ';
      if (cls.indexOf(' gl ') >= 0) return true;
      p = p.parentNode;
    }
    return false;
  }

  /* 给一块已渲染好的 DOM 划词。返回标了几处（一条正文封顶 MAXHIT） */
  function mark(root){
    if (!root || !st.list.length) return 0;
    if (typeof document === 'undefined' || !document.createTreeWalker) return 0;
    var r = regex();
    if (!r) return 0;

    var nodes = [], n;
    var walker = document.createTreeWalker(root, 4 /* SHOW_TEXT */, null);
    while ((n = walker.nextNode())) {
      if (!n.nodeValue || !n.nodeValue.trim()) continue;
      if (skipTag(n.parentNode)) continue;
      nodes.push(n);
    }

    var hits = 0;
    for (var i = 0; i < nodes.length && hits < MAXHIT; i++) {
      var node = nodes[i], text = node.nodeValue, last = 0, frag = null, m;
      r.lastIndex = 0;
      while ((m = r.exec(text))) {
        if (hits >= MAXHIT) break;
        if (!m[0]) { r.lastIndex++; continue; }
        if (!frag) frag = document.createDocumentFragment();
        if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
        var sp = document.createElement('span');
        sp.className = 'gl';
        sp.setAttribute('data-gl', key(m[0]));
        sp.textContent = m[0];
        frag.appendChild(sp);
        last = m.index + m[0].length;
        hits++;
      }
      if (frag) {
        if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
        if (node.parentNode) node.parentNode.replaceChild(frag, node);
      }
    }
    return hits;
  }

  /* 把这个词的划线撤掉（页面就地还原，不用重画整页） */
  function unmark(term){
    var k = key(term);
    if (!k || typeof document === 'undefined' || !document.querySelectorAll) return 0;
    var els = document.querySelectorAll('.gl[data-gl="' + k.replace(/"/g, '\\"') + '"]');
    var n = 0;
    for (var i = 0; i < els.length; i++) {
      var el = els[i], p = el.parentNode;
      if (!p) continue;
      p.replaceChild(document.createTextNode(el.textContent || ''), el);
      p.normalize && p.normalize();
      n++;
    }
    return n;
  }

  /* ---------- 点划线看解释 ---------- */
  var popTerm = '';

  function place(anchor){
    var pop = $('glpop');
    if (!pop || !anchor || !anchor.getBoundingClientRect) return;
    var r = anchor.getBoundingClientRect();
    var vw = window.innerWidth || 360, vh = window.innerHeight || 640;
    pop.style.display = 'block';
    var w = pop.offsetWidth || 300, h = pop.offsetHeight || 140;
    var left = r.left + r.width / 2 - w / 2;
    left = Math.max(10, Math.min(left, vw - w - 10));
    var top = r.bottom + 8;
    if (top + h > vh - 12) top = r.top - h - 8;
    if (top < 10) top = Math.max(10, vh - h - 16);
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';
  }

  function openCard(term, anchor){
    var e = find(term);
    if (!e) return;
    var it = e.id ? App.Store.get(e.id) : null;
    var body = '';
    if (it) {
      body = App.MD ? App.MD.plain(it.text || '') : (it.text || '');
      if (body.length > 400) body = body.slice(0, 400) + '…';
    } else {
      body = '这条解释的笔记不在了，可以再解释一次。';
    }
    popTerm = key(term);
    $('glTerm').textContent = e.t;
    $('glWhen').textContent = e.ts ? App.fmtDate(e.ts) : '';
    $('glBody').textContent = body;
    $('glFull').setAttribute('data-id', it ? it.id : '');
    $('glFull').style.opacity = it ? '1' : '.4';
    place(anchor);
  }

  function closeCard(){
    var pop = $('glpop');
    if (pop) pop.style.display = 'none';
    popTerm = '';
  }

  function viewFull(){
    var id = $('glFull').getAttribute('data-id');
    closeCard();
    if (!id) { App.toast('这条解释不在了'); return; }
    App.Link.open(id);
  }

  function dropTerm(){
    var e = find(popTerm);
    if (!e) { closeCard(); return; }
    var t = e.t;
    drop(t);
    unmark(e.t);
    (e.a || []).forEach(function(a){ unmark(a); });
    closeCard();
    App.toast('「' + t + '」不再划线了');
  }

  /* ---------- 绑定 ---------- */
  function initUI(){
    var gf = $('glFull'), gd = $('glDrop');
    if (gf) gf.onclick = viewFull;
    if (gd) gd.onclick = dropTerm;
    /* 点划线：捕获阶段拦，别让卡片/链接自己也跟着响应 */
    document.addEventListener('click', function(ev){
      var el = ev.target && ev.target.closest ? ev.target.closest('.gl') : null;
      if (!el) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();   /* 同层还有「点别处收起」的监听，光 stopPropagation 拦不住 */
      if (typeof window.getSelection === 'function') {
        try { window.getSelection().removeAllRanges(); } catch(e) {}
      }
      openCard(el.getAttribute('data-gl'), el);
    }, true);
    /* 点别处收起浮卡（点划线本身已经被上面拦下，这里再挡一次更保险） */
    document.addEventListener('click', function(ev){
      var pop = $('glpop');
      if (!pop || pop.style.display === 'none') return;
      if (ev.target && ev.target.closest &&
          (ev.target.closest('#glpop') || ev.target.closest('.gl'))) return;
      closeCard();
    }, true);
  }

  App.Gloss = {
    init: init, initUI: initUI,
    list: list, find: find, add: add, drop: drop, prune: prune, mergeFrom: mergeFrom,
    mark: mark, unmark: unmark, openCard: openCard, closeCard: closeCard
  };
})(window.App = window.App || {});
