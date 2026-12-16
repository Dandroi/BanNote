/* BanNote · 49-selact —— 选中文字 → 小菜单 → AI 解释
   管三件事：
     1. 在笔记正文 / 链接正文 / 资讯正文里选中字，弹出一排小 chip；
     2. 点 chip 用「选中解释」那组提示词跑 AI，流式出结果；
     3. 结果可以存成一条笔记（分类「AI 解释」），存完交给 48-gloss 登记，下次自动划线。
   只碰界面和拼提示词；数据落库走 App.Store，登记走 App.Gloss，网络走 App.AI。 */
(function(App){
  'use strict';
  var $ = App.$, esc = App.esc, toast = App.toast;
  var MAX_TEXT = 800;          /* 一次最多解释 800 字，再多就是整篇了，该走单条 AI 处理 */

  var cur = null;              /* { text, term, box, srcId, srcKind, pid, out, busy } */
  var pinned = false;          /* 菜单已经弹出来了：选区被清掉也别急着收 */
  var tick = 0, lastAct = 0;

  var SYS = '你是 BanNote 的解释助手。用户会给你一段他自己在笔记或文章里选中的内容，' +
    '按指定方法处理它。\n规则：\n' +
    '- 只输出处理结果本身，不要「好的」「以下是」。\n' +
    '- 可以用 Markdown 小标题、列表、粗体，但别用代码块把整篇包起来。\n' +
    '- 前后文只用来判断语境，不要复述整段。\n' +
    '- 不确定的不要编。用中文。';

  /* ---------- 选区 ---------- */
  /* 只认这三块正文：笔记卡片 / 链接正文预览 / 资讯阅读页 */
  function boxOf(node){
    var p = node && node.nodeType === 3 ? node.parentNode : node;
    var start = p;
    while (p && p.nodeType === 1) {
      var c = ' ' + String(p.className || '') + ' ';
      if (c.indexOf(' note-md ') >= 0 || c.indexOf(' frbody ') >= 0 || c.indexOf(' artbody ') >= 0) return p;
      p = p.parentNode;
    }
    /* 资讯的信源页 / 列表页 / 推荐页没有正文类名，按面板认 */
    if (start && start.closest) {
      var host = start.closest('#feedread,#feedsrc,#feedview,#frec');
      if (host) return host;
    }
    return null;
  }

  /* 把系统那套选区（手柄 + 复制/全选工具条）收掉：
     不清的话它会一直浮在解释面板上面 */
  function clearSel(){
    if (window.getSelection) {
      try { window.getSelection().removeAllRanges(); } catch(e) {}
    }
    try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch(e) {}
  }

  function selInfo(){
    if (!window.getSelection) return null;
    var s = window.getSelection();
    if (!s || !s.rangeCount) return null;
    var text = String(s.toString() || '').replace(/\s+/g, ' ').trim();
    if (!text) return null;
    if (text.length > MAX_TEXT) { console.log('[sel] too-long ' + text.length); return null; }
    var r = s.getRangeAt(0);
    var box = boxOf(r.commonAncestorContainer);
    if (!box) {
      var n = r.commonAncestorContainer;
      var pn = n && (n.nodeType === 3 ? n.parentNode : n);
      console.log('[sel] no-box tag=' + (pn && pn.tagName) + ' cls=' + (pn && pn.className) +
        ' up=' + (pn && pn.parentNode && pn.parentNode.className) + ' :: ' + text.slice(0, 12));
      return null;
    }
    var rc = r.getBoundingClientRect();
    if (!rc || (!rc.width && !rc.height)) { console.log('[sel] no-rect :: ' + text.slice(0, 12)); return null; }
    return { text: text, box: box, rect: rc };
  }

  /* ---------- 小菜单 ---------- */
  function chipHtml(p, first){
    return '<div class="gchip' + (first ? ' first' : '') + '" data-pid="' + esc(p.id) + '">' +
      esc(p.n) + '</div>';
  }

  function fillChips(all){
    var L = App.Prompts.list('sel');
    if (!all) L = L.slice(0, 2);
    var h = L.map(function(p, i){ return chipHtml(p, i === 0); }).join('');
    if (all) h += '<div class="gchip gman" data-pm="1">管理</div>';
    $('gmChips').innerHTML = h || '<div class="gchip" data-pm="1">去加提示词</div>';
  }

  function place(m, rc){
    var vw = window.innerWidth || 360, vh = window.innerHeight || 640;
    m.style.display = 'block';
    var w = m.offsetWidth || 260, h = m.offsetHeight || 44;
    var left = rc.left + rc.width / 2 - w / 2;
    left = Math.max(8, Math.min(left, vw - w - 8));
    var top = rc.bottom + 10;
    if (top + h > vh - 12) top = rc.top - h - 10;
    if (top < 8) top = rc.bottom + 10;
    m.style.left = left + 'px';
    m.style.top = top + 'px';
  }

  function show(info){
    var same = cur && cur.text === info.text;
    if (!same) {
      cur = { text: info.text, box: info.box, term: '', srcId: '', srcKind: 'note',
        pid: '', out: '', busy: false };
      var card = info.box.closest ? info.box.closest('.card') : null;
      if (card) cur.srcId = card.getAttribute('data-id') || '';
      if (!cur.srcId) cur.srcKind = 'feed';
      fillChips(false);
    }
    place($('glmenu'), info.rect);
    pinned = true;
  }

  function hide(){
    var m = $('glmenu');
    if (m) m.style.display = 'none';
    pinned = false;
  }

  /* ---------- 选中监听 ---------- */
  function check(){
    var info = selInfo();
    if (info) { show(info); return; }
    if (!pinned) hide();
  }
  function schedule(){
    clearTimeout(tick);
    tick = setTimeout(check, 220);
  }

  /* 资讯页长按时 WebView 会吞掉 selectionchange/touchend，光靠事件收不到。
     手指按住后每 250ms 主动看一眼选区，松手 1.2 秒后停。
     只在我们关心的区域里启动，别的地方不打扰。 */
  var pollT = 0, pollStop = 0;
  var SCOPES = '.note-md,.frbody,.artbody,#feedread,#feedview,#feedsrc,#frec';
  function startPoll(){
    stopPoll();
    pollT = setInterval(function(){
      var info = selInfo();
      if (info) show(info);
    }, 250);
  }
  function stopPoll(){
    if (pollT) { clearInterval(pollT); pollT = 0; }
    clearTimeout(pollStop);
  }

  /* ---------- 动作 ---------- */
  function guard(){ var n = Date.now(); if (n - lastAct < 260) return false; lastAct = n; return true; }

  function onMenu(ev){
    var t = ev.target;
    if (!t || !t.closest) return;
    var box = t.closest('#glmenu');
    if (!box) return;
    if (ev.cancelable) ev.preventDefault();      /* 保住选区，别一点就散 */
    ev.stopPropagation();
    if (!guard()) return;
    var chip = t.closest('.gchip');
    if (chip) {
      if (chip.getAttribute('data-pm')) { hide(); openManage(); return; }
      run(chip.getAttribute('data-pid'));
      return;
    }
    if (t.id === 'gmCopy') { doCopy(); return; }
    if (t.id === 'gmMore') { fillChips(true); return; }
  }

  function doCopy(){
    if (!cur) return;
    clearSel();
    hide();
    try { XB.copy(cur.text); toast('复制了'); } catch(e) { toast('复制失败'); }
  }

  function openManage(){
    clearSel();
    try {
      if (App.NoteAI && App.NoteAI.openManage) App.NoteAI.openManage('sel');
    } catch(e) {}
  }

  /* ---------- 解释 ---------- */
  function normTerm(text){
    var t = String(text || '').replace(/\s+/g, ' ').trim();
    if (t.length <= 24) return t;
    return t.slice(0, 18) + '…';
  }

  function srcLabel(){
    if (!cur) return '';
    if (cur.srcId) {
      var it = App.Store.get(cur.srcId);
      if (it) return '来自笔记 · ' + App.fmtDate(it.ts);
    }
    return cur.srcKind === 'feed' ? '来自资讯' : '来自正文';
  }

  function userMsg(p){
    var ctx = '';
    try {
      var host = cur.box && cur.box.closest ? cur.box.closest('.card') : null;
      if (host) {
        var it = App.Store.get(host.getAttribute('data-id'));
        if (it && it.text) ctx = String(it.text).slice(0, 1200);
      }
    } catch(e) {}
    return '【选中的内容】\n"""\n' + cur.text + '\n"""\n' +
      (ctx ? '\n【所在笔记（只用来看语境，别复述）】\n' + ctx + '\n' : '') +
      '\n【处理方法：' + p.n + '】\n' + p.prompt;
  }

  function setBtns(on){
    ['selSave', 'selCopy'].forEach(function(id){
      var b = $(id);
      if (b) b.className = (b.id === 'selSave' ? 'selbtn primary' : 'selbtn') + (on ? '' : ' busy');
    });
  }

  function run(pid){
    var p = App.Prompts.get(pid);
    if (!p || !cur) return;
    clearSel();
    hide();
    cur.pid = pid;
    cur.term = normTerm(cur.text);
    cur.out = '';
    cur.busy = true;

    $('selTerm').textContent = cur.term;
    $('selSrc').textContent = srcLabel();
    $('selQuote').textContent = cur.text;
    $('selTitle').textContent = 'AI 解释 · ' + p.n;
    var th = $('selThink');
    th.className = 'selthink'; th.textContent = '';
    var out = $('selOut');
    out.className = 'selout'; out.textContent = '…';
    setBtns(false);
    App.showPanel('selview');
    $('selScroll').scrollTop = 0;

    var t0 = Date.now();
    App.AI.stream(SYS, userMsg(p), 0, {
      think: function(t){
        th.className = 'selthink on';
        th.textContent = t;
      },
      chunk: function(full){
        out.textContent = full;
        var sc = $('selScroll');
        if (sc && sc.scrollHeight - sc.scrollTop - sc.clientHeight < 220) sc.scrollTop = sc.scrollHeight;
      },
      done: function(err, full, ms, meta){
        cur.busy = false;
        if (err) {
          out.className = 'selout err';
          out.textContent = err;
          $('selTitle').textContent = 'AI 解释 · 出错了';
          return;
        }
        cur.out = full;
        out.className = 'selout md';
        try { out.innerHTML = App.MD.html(full); } catch(e) { out.textContent = full; }
        setBtns(true);
        $('selTitle').textContent = 'AI 解释 · ' + p.n + ' · ' + Math.round((Date.now() - t0) / 1000) + 's';
        if (meta && meta.onlyThink) {
          th.className = 'selthink on';
          th.textContent = '（模型只给了思考过程，没有正文 —— 把「最大输出 token」调大试试）';
        }
      }
    });
  }

  /* ---------- 存成新笔记 ---------- */
  function ensureType(){
    var name = 'AI 解释';
    if (App.Types && App.Types.get(name)) return name;
    try {
      var r = App.Types.add(name);
      if (r && r.ok && r.n) return r.n;
    } catch(e) {}
    return App.Types.def();
  }

  function save(){
    if (!cur || cur.busy || !cur.out) return;
    var term = cur.term || normTerm(cur.text);
    var body = '**' + term + '**\n\n' + String(cur.out).trim();
    if (cur.srcId) {
      var src = App.Store.get(cur.srcId);
      if (src && App.Link) body += '\n\n来源：' + App.Link.token(src);
    }
    var note = {
      id: App.uid(), ts: Date.now(), mt: Date.now(),
      type: ensureType(), text: body, tags: ['概念'],
      imgs: [], audios: [], links: [], pin: 0
    };
    App.Store.add(note);
    if (App.Gloss) App.Gloss.add(term, note.id, { src: cur.srcKind });
    toast('存好了，以后出现会划线');
    try { App.List && App.List.render(); } catch(e) {}
    close();
  }

  function close(){
    App.hidePanel('selview');
    hide();
  }

  /* ---------- 绑定 ---------- */
  function init(){
    document.addEventListener('selectionchange', schedule);
    document.addEventListener('touchstart', function(ev){
      var t = ev.target;
      if (t && t.closest && t.closest(SCOPES)) startPoll();
    }, { passive: true });
    document.addEventListener('touchend', function(){
      setTimeout(check, 80);
      pollStop = setTimeout(stopPoll, 1200);
    }, { passive: true });
    /* 菜单里的按钮：touchstart 抢先处理，免得选区先被清掉 */
    document.addEventListener('touchstart', onMenu, { passive: false });
    document.addEventListener('click', onMenu);
    /* 点菜单之外就收起来 */
    document.addEventListener('touchstart', function(ev){
      var t = ev.target;
      if (t && t.closest && t.closest('#glmenu')) return;
      if (pinned && !(t && t.closest && t.closest('.gl'))) hide();
    }, { passive: true });
    $('selSave').onclick = save;
    $('selCopy').onclick = function(){
      if (!cur || !cur.out) return;
      try { XB.copy(cur.out); toast('复制了'); } catch(e) {}
    };
    $('selClose').onclick = close;
    $('selClose2').onclick = close;
  }

  App.SelAct = {
    init: init, close: close, check: check, _cur: function(){ return cur; }
  };
})(window.App = window.App || {});
