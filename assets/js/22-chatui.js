/* BanNote · 22-chatui —— 「问」的对话面板（v3.48.0，AI 随时在场 · 第 2 层）
   悬浮球点开就是它。上下文自动带：在资讯阅读页打开就带这篇，点 × 才去掉。
   数据在 App.Dialog（21-dialog），网络走 App.AI.streamMsgs，落回来走 App.Store。

   跟 65-manage 的关系：那边是「改笔记」（先出计划再执行），这边是「只回答」。
   顶部那个「改笔记」chip 就是关掉自己、把 65 的面板叫出来——不重复造第二套计划界面。 */
(function(App){
  'use strict';
  var $ = App.$, esc = App.esc, toast = App.toast, uid = App.uid;

  var cur = '';        // 当前会话 id
  var ctx = null;      // { k, id, t }
  var busy = false;

  /* 系统提示词带上「这个人是谁」——解梦、问事的时候不至于从零猜 */
  function SYS(){
    return (App.Profile && App.Profile.brief ? App.Profile.brief() : '') +
      '你是 BanNote 里的助手。用户在随手记笔记、读东西的时候找你说话。\n' +
      '规则：\n' +
      '- 直接回答，不要「好的」「以下是」，不要复述问题。\n' +
      '- 用中文，能短就短；要分点就用 Markdown 列表。\n' +
      '- 原文里没有的信息不要编，不确定就说不确定。\n' +
      '- 如果这句话缺了关键背景（比如问的事牵涉到他身边的人、最近的处境），可以先反问一两句再答，别硬猜。\n' +
      '- 你只负责回答，不动用户的笔记（要改笔记让他切到「改笔记」）。';
  }

  /* ---------- 上下文 ---------- */

  /* 此刻在哪：资讯阅读页就带这篇文章，别的地方先不带 */
  function autoCtx(){
    try {
      if (App.isOpen('feedread') && App.Feed && App.Feed.reading) {
        var r = App.Feed.reading();
        if (r && r.id) return { k: 'feed', id: r.id, t: r.t };
      }
    } catch(e) {}
    return null;
  }

  function sameCtx(a, b){
    if (!a && !b) return true;
    if (!a || !b) return false;
    return a.k === b.k && a.id === b.id;
  }

  /* 同一上下文以前聊过的，接着聊；没有就新建 */
  function findForCtx(c){
    var ls = [];
    try { ls = App.Dialog.list(); } catch(e) { return null; }
    for (var i = 0; i < ls.length; i++){
      if (ls[i].sc !== 'ask') continue;
      if (sameCtx(ls[i].ctx, c)) return ls[i];
    }
    return null;
  }

  function bodyOf(c){
    if (!c) return '';
    try {
      if (c.k === 'note') {
        var it = App.Store.get(c.id);
        return it ? (it.text || '') : '';
      }
      if (c.k === 'feed' && App.Feed && App.Feed.reading) {
        var r = App.Feed.reading();
        return (r && r.s) ? r.s : '';
      }
    } catch(e) {}
    return '';
  }

  /* ---------- 渲染 ---------- */

  function renderBody(t){
    try { if (App.MD && App.MD.html) return App.MD.html(t); } catch(e) {}
    return esc(t);
  }

  /* 气泡直接用 AI 管理那套 .mgm/.mbb，两个面板长得一模一样（v3.48.1） */
  function msgHtml(m, i, last){
    if (m.r === 'u') return '<div class="mgm u"><div class="mbb">' + esc(m.t) + '</div></div>';
    var acts = '';
    if (i === last) {
      acts = '<div class="tkacts">' +
        '<b data-tka="save" data-i="' + i + '">存成笔记</b>' +
        (ctx && ctx.k === 'note' ? '<b data-tka="append" data-i="' + i + '">接进这条</b>' : '') +
        '<b data-tka="copy" data-i="' + i + '">复制</b></div>';
    }
    return '<div class="mgm a"><div class="mbb">' + renderBody(m.t) + acts + '</div></div>';
  }

  function paintCtx(){
    var box = $('tkCtx');
    if (!box) return;
    if (!ctx) { box.style.display = 'none'; box.innerHTML = ''; return; }
    box.style.display = 'block';
    box.innerHTML = '<span class="tkctx">' + esc(App.Dialog.ctxLabel(ctx)) +
      '<b class="cx" data-tkx="1">×</b></span>';
  }

  function paint(){
    streamEl = null;        // paint 会重建整块，旧的气泡引用作废
    paintCtx();
    var d = cur ? App.Dialog.get(cur) : null;
    var box = $('tkMsgs');
    if (!box) return;
    if (!d || !d.ms.length) {
      box.innerHTML = '<div class="tkempty">问点什么都行' +
        (ctx ? '<br>这篇看不懂的地方，直接说' : '<br>想到什么说什么，它能接着聊') + '</div>';
      return;
    }
    var last = d.ms.length - 1;
    box.innerHTML = d.ms.map(function(m, i){ return msgHtml(m, i, last); }).join('');
    scrollEnd();
  }

  function scrollEnd(){
    var s = $('tkScroll');
    if (s) s.scrollTop = s.scrollHeight;
  }

  var streamEl = null;      // 流式时那个临时气泡（不放进 index.html，免得 t-dom 说找不到）

  function paintStream(txt){
    var box = $('tkMsgs');
    if (!box) return;
    if (!streamEl) {
      streamEl = document.createElement('div');
      streamEl.className = 'mgm a';
      streamEl.innerHTML = '<div class="mbb"></div>';
      box.appendChild(streamEl);
    }
    var bb = streamEl.firstChild || streamEl;
    bb.textContent = txt || '…';
    scrollEnd();
  }

  function setBusy(v){
    busy = !!v;
    var b = $('tkSend');
    if (b) b.textContent = busy ? '…' : '发';
  }

  /* ---------- 发送 ---------- */

  function send(text){
    text = String(text == null ? '' : text).trim();
    if (!text || busy || !cur) return;
    App.Dialog.add(cur, 'u', text);
    if ($('tkIn')) { $('tkIn').value = ''; $('tkIn').style.height = ''; }
    paint();
    ask(text);
  }

  function ask(text){
    var d = App.Dialog.get(cur);
    if (!d) return;
    /* 历史 = 除了刚加进去的这句之外的对话 */
    var history = d.ms.slice(0, -1).map(function(m){
      return { role: m.r === 'a' ? 'assistant' : 'user', content: m.t };
    }).slice(-20);
    var block = ctx ? App.Dialog.ctxBlock(ctx, bodyOf(ctx)) : '';
    var messages = [{ role: 'system', content: SYS() }]
      .concat(history)
      .concat([{ role: 'user', content: (block ? block + '\n\n' : '') + text }]);

    setBusy(true);
    var acc = '';
    try {
      App.AI.streamMsgs(messages, 4096, {
        chunk: function(full){ acc = full; paintStream(full); },
        done: function(err, txt){
          setBusy(false);
          var out = err ? ('✗ ' + err) : (txt || acc || '');
          if (!out) out = '（没有返回内容）';
          App.Dialog.add(cur, 'a', out);
          paint();
        }
      });
    } catch(e) {
      setBusy(false);
      App.Dialog.add(cur, 'a', '✗ 发不出去：' + e);
      paint();
    }
  }

  /* ---------- 动作 ---------- */

  function act(kind, i){
    var d = App.Dialog.get(cur);
    if (!d) return;
    var m = d.ms[i];
    if (!m || m.r !== 'a') return;

    if (kind === 'copy') {
      try { XB.copy(m.t); } catch(e) { toast('复制失败'); }
      return;
    }
    if (kind === 'save') {
      try {
        App.Store.add({ id: uid(), ts: Date.now(), mt: Date.now(), type: App.Types.def(),
          text: m.t, tags: [], imgs: [], audios: [], links: [], pin: false });
        toast('存成一条笔记了');
      } catch(e) { toast('存不进去：' + e); }
      return;
    }
    if (kind === 'append' && ctx && ctx.k === 'note') {
      var it = App.Store.get(ctx.id);
      if (!it) { toast('这条笔记找不到了'); return; }
      var old = it.text ? it.text.replace(/\s+$/, '') : '';
      try {
        App.Store.update(ctx.id, { text: (old ? old + '\n\n' : '') + m.t });
        toast('接到这条笔记末尾了');
      } catch(e) { toast('接不进去：' + e); }
    }
  }

  /* ---------- 以前的对话（v3.50.0）----------
     从底下滑上来的半屏 sheet，**就在对话面板里面**，不新开全屏页。
     新开一层就得再排一次 z-index，2026-12-07 已经在「内联 76 顶掉 CSS 78」上栽过。 */

  var histT = 0;

  function pad2(n){ return n < 10 ? '0' + n : '' + n; }

  function ago(ts){
    ts = +ts || 0;
    var d = Date.now() - ts;
    if (d < 60000) return '刚刚';
    if (d < 3600000) return Math.floor(d / 60000) + ' 分钟前';
    var t = new Date(ts), n = new Date();
    var same = t.getFullYear() === n.getFullYear() && t.getMonth() === n.getMonth() && t.getDate() === n.getDate();
    if (same) return '今天 ' + pad2(t.getHours()) + ':' + pad2(t.getMinutes());
    var y = new Date(n.getTime() - 86400000);
    if (t.getFullYear() === y.getFullYear() && t.getMonth() === y.getMonth() && t.getDate() === y.getDate()) return '昨天';
    if (t.getFullYear() === n.getFullYear()) return (t.getMonth() + 1) + '-' + pad2(t.getDate());
    return t.getFullYear() + '-' + (t.getMonth() + 1) + '-' + pad2(t.getDate());
  }

  function histRender(){
    var box = $('tkHistList');
    if (!box) return;
    var ls = [];
    try { ls = App.Dialog.list(); } catch(e) { ls = []; }
    if (!ls.length) {
      box.innerHTML = '<div class="empty">还没聊过<br>问点什么就有了</div>';
      return;
    }
    box.innerHTML = ls.map(function(d){
      var kind = d.ctx ? App.Dialog.ctxLabel(d.ctx) : '没带上下文';
      return '<div class="tkrow' + (d.id === cur ? ' on' : '') + '" data-did="' + esc(d.id) + '">' +
        '<div class="rt">' + esc(d.t || '新对话') + '</div>' +
        '<div class="rm">' + esc(kind) + ' · ' + ago(d.mt) + ' · ' + d.n + ' 条</div>' +
        '<div class="ops" data-hi="1">···</div>' +
        '<div class="acts"><b data-hact="ren">改名</b><b class="danger" data-hact="del">删掉</b></div>' +
        '</div>';
    }).join('');
  }

  function histOpen(){
    /* 历史面板挂在「你现在站着的那个页面」上：在改笔记里点，就地在改笔记里弹，
       不许把人切到「问」那边去（v3.52.0，他提的就是这个）。
       实现是把 #tkHist 这个节点搬家到当前面板末尾，事件是委托在它自己的列表上的，搬了也不丢。 */
    var inMg = false;
    try { inMg = App.isOpen('mgview'); } catch(e) {}
    var me = inMg ? 'mgview' : 'talkview';
    var host = $(me), sheet = $('tkHist');
    if (host && sheet && sheet.parentNode !== host) host.appendChild(sheet);

    /* 从 AI 管理那边过来时面板可能还没开过：只显示，不自动建新会话
       （以前走 open() 会顺手 create 一条，白占一个会话） */
    var ls = [];
    try { ls = App.Dialog.list(); } catch(e) { ls = []; }
    var alive = cur ? App.Dialog.get(cur) : null;
    if (!alive) {                       /* 没聊过 / 当前那条被删了：挂到最近一条，没有才新建 */
      if (ls.length) {
        var nd = App.Dialog.get(ls[0].id);
        cur = ls[0].id; ctx = nd ? (nd.ctx || null) : null;
      } else {
        ctx = null;
        cur = App.Dialog.create({ ctx: null, sc: 'ask' }).id;
      }
    }
    histRender();
    var el = $('tkHist');
    if (!el) return;
    if (histT) { clearTimeout(histT); histT = 0; }
    el.className = 'on';
    try { if (!App.isOpen(me)) App.showPanel(me); } catch(e) {}
  }

  function histClose(){
    var e = $('tkHist');
    if (!e || e.className.indexOf('on') < 0) return;
    e.className = 'out';
    if (histT) clearTimeout(histT);
    histT = setTimeout(function(){ histT = 0; e.className = ''; }, 260);
  }

  /* 打开某个指定会话（不自动聚焦输入框：多数时候是想看看或者接着聊） */
  function openDlg(id){
    var d = null;
    try { d = App.Dialog.get(id); } catch(e) {}
    if (!d) return false;
    /* 从「改笔记」里的历史点进来的：先把改笔记关掉，别让它压在下面 */
    try { if (App.isOpen('mgview') && App.Manage && App.Manage.close) App.Manage.close(); } catch(e) {}
    cur = d.id;
    ctx = d.ctx || null;
    paint();
    if (!App.isOpen('talkview')) App.showPanel('talkview');
    return true;
  }

  /* ---------- 开合 ---------- */

  function open(seed){
    seed = seed || {};
    ctx = ('ctx' in seed) ? seed.ctx : autoCtx();
    var found = findForCtx(ctx);
    if (found) cur = found.id;
    else {
      var d = App.Dialog.create({ ctx: ctx, sc: 'ask' });
      cur = d.id;
    }
    paint();
    App.showPanel('talkview');
    /* noFocus：从「历史」过来只是看看，别一上来就弹键盘 */
    if (!seed.noFocus) setTimeout(function(){ if ($('tkIn')) $('tkIn').focus(); }, 120);
  }

  function close(){ App.hidePanel('talkview'); }

  function init(){
    if ($('tkClose')) $('tkClose').onclick = close;

    if ($('tkNew')) $('tkNew').onclick = function(){
      cur = App.Dialog.create({ ctx: ctx, sc: 'ask' }).id;
      paint();
      if ($('tkIn')) $('tkIn').focus();
    };

    /* 以前的对话：历史列表（v3.50.0） */
    if ($('tkHistBtn')) $('tkHistBtn').onclick = histOpen;
    if ($('tkHistMask')) $('tkHistMask').onclick = histClose;
    if ($('tkHistNew')) $('tkHistNew').onclick = function(){
      histClose();
      ctx = null;
      cur = App.Dialog.create({ ctx: null, sc: 'ask' }).id;
      paint();
      setTimeout(function(){ if ($('tkIn')) $('tkIn').focus(); }, 120);
    };
    if ($('tkHistList')) $('tkHistList').onclick = function(ev){
      var t = ev.target;
      if (!t || !t.closest) return;
      var row = t.closest('[data-did]');
      if (!row) return;
      var id = row.getAttribute('data-did');
      var act = t.closest('[data-hact]');
      if (act) {
        var what = act.getAttribute('data-hact');
        if (what === 'ren') {
          var d = App.Dialog.get(id);
          App.ask({
            title: '改个名字', value: d ? d.t : '', placeholder: '最多 60 字',
            ok: function(v){
              var s = (v || '').trim();
              if (!s) return;
              App.Dialog.setTitle(id, s);
              histRender();
              if (id === cur) paint();
            }
          });
          return;
        }
        if (what === 'del') {
          if (act.getAttribute('data-arm') !== '1') {      /* 点两下才真删 */
            act.setAttribute('data-arm', '1');
            act.textContent = '真的删？';
            return;
          }
          App.Dialog.del(id);
          if (id === cur) {
            var ls = App.Dialog.list();
            if (ls.length) {
              var nd = App.Dialog.get(ls[0].id);
              cur = ls[0].id; ctx = nd ? (nd.ctx || null) : null;
            } else {
              ctx = null;
              cur = App.Dialog.create({ ctx: null, sc: 'ask' }).id;
            }
            paint();
          }
          histRender();
          toast('删了');
          return;
        }
      }
      if (t.closest('[data-hi]')) {                        /* ··· 展开改名/删掉 */
        var on = (' ' + row.className + ' ').indexOf(' op ') >= 0;
        var all = this.querySelectorAll('.tkrow.op');
        for (var i = 0; i < all.length; i++) all[i].className = all[i].className.replace(/\s*\bop\b/, '');
        if (!on) row.className += ' op';
        return;
      }
      histClose();
      openDlg(id);
    };

    /* 切到「改笔记」：关掉自己，叫出 65 的面板（那边是同一套对话壳，只是用途不同） */
    if ($('tkSeg')) $('tkSeg').onclick = function(ev){
      var b = ev.target.closest ? ev.target.closest('[data-tk]') : null;
      if (!b || b.getAttribute('data-tk') !== 'mg') return;
      close();
      try { if (App.Manage && App.Manage.open) App.Manage.open(); } catch(e) {}
    };

    /* 上下文条上的 × */
    if ($('tkCtx')) $('tkCtx').onclick = function(ev){
      var x = ev.target.closest ? ev.target.closest('[data-tkx]') : null;
      if (!x) return;
      ctx = null;
      var found = findForCtx(null);
      cur = found ? found.id : App.Dialog.create({ ctx: null, sc: 'ask' }).id;
      paint();
    };

    if ($('tkSend')) $('tkSend').onclick = function(){ send($('tkIn') ? $('tkIn').value : ''); };

    if ($('tkIn')) {
      $('tkIn').onkeydown = function(ev){
        if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); send(this.value); }
      };
      $('tkIn').oninput = function(){
        this.style.height = 'auto';
        this.style.height = Math.min(96, Math.max(40, this.scrollHeight)) + 'px';
      };
    }

    if ($('tkMsgs')) $('tkMsgs').onclick = function(ev){
      var a = ev.target.closest ? ev.target.closest('[data-tka]') : null;
      if (!a) return;
      act(a.getAttribute('data-tka'), parseInt(a.getAttribute('data-i'), 10));
    };

    /* 键盘弹起时把消息区滚到最新 */
    try {
      document.addEventListener('xbkb', function(e){
        var h = e && e.detail ? e.detail.h : 0;
        if (h > 0 && App.isOpen('talkview')) scrollEnd();
      });
    } catch(e) {}
  }

  App.ChatUI = { init: init, open: open, openDlg: openDlg, close: close, send: send,
    histOpen: histOpen, histClose: histClose, _histRender: histRender,
    _ctx: function(){ return ctx; }, _cur: function(){ return cur; } };
})(window.App = window.App || {});
