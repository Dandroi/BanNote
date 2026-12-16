/* BanNote · 62-chat —— 洞察报告之后接着聊
   上下文 = 视角提示词 + 报告全文 + 报告引用的笔记（编号和报告里的 [n] 对齐）。
   会话按报告 id 存 chats.json，最多留 20 份、每份 80 条；没有 id 就不落盘。 */
(function(App){
  'use strict';
  var S = App.State;
  var $ = App.$, toast = App.toast;
  var showPanel = App.showPanel, hidePanel = App.hidePanel;

  var ctx = null;
  var msgs = [];
  var busy = false;

  function store(){
    var o = App.Store.readJson('chats.json', null);
    return (o && typeof o === 'object') ? o : {};
  }
  function saveStore(o){ App.Store.writeJson('chats.json', o); }

  function load(reportId){
    if (!reportId) return null;
    var all = store();
    var c = all[reportId];
    return (c && Array.isArray(c.msgs)) ? c.msgs : null;
  }

  /* 最多留 20 份，淘汰最旧的 */
  function trimStore(all){
    var keys = Object.keys(all);
    if (keys.length > 20) {
      keys.sort(function(a, b){ return (all[a].ts || 0) - (all[b].ts || 0); });
      for (var i = 0; i < keys.length - 20; i++) delete all[keys[i]];
    }
    return all;
  }

  function persist(){
    if (!ctx || !ctx.reportId) return;
    var all = store();
    all[ctx.reportId] = { msgs: msgs.slice(-80), ts: Date.now() };
    saveStore(trimStore(all));
  }

  function bubble(cls, text){
    var d = document.createElement('div');
    d.className = 'msg ' + cls;
    d.textContent = text;
    $('chatMsgs').appendChild(d);
    $('chatMsgs').scrollTop = $('chatMsgs').scrollHeight;
    return d;
  }

  function renderAll(){
    $('chatMsgs').innerHTML = '';
    msgs.forEach(function(m){ bubble(m.r === 'u' ? 'u' : 'a', m.t); });
  }

  /** 报告引用的笔记，按报告里的编号顺序，总量控制在 1.2 万字 */
  function notesOf(ids){
    if (!ids || !ids.length) return '';
    var byId = {};
    S.items.forEach(function(it){ byId[it.id] = it; });
    var out = [], chars = 0, B = 12000;
    for (var i = 0; i < ids.length; i++) {
      var it = byId[ids[i]];
      if (!it) continue;
      var t = (it.text || '').trim();
      if (!t) continue;
      if (t.length > 600) t = t.slice(0, 600) + '…';
      if (chars + t.length > B) break;
      chars += t.length;
      out.push('[' + (i + 1) + '] ' + t);
    }
    return out.join('\n\n');
  }

  function sysPrompt(){
    var notes = notesOf(ctx.ids);
    return App.Profile.forPrompt() +
      '你在跟用户接着聊刚才那份笔记洞察报告。\n' +
      '【视角】' + (ctx.viewName || '洞察') + '\n' +
      (ctx.prompt ? '【视角提示词】\n' + ctx.prompt + '\n' : '') +
      '\n【刚才的报告】\n' + (ctx.text || '') + '\n' +
      (notes ? '\n【报告引用的笔记（编号和报告里的 [n] 对应）】\n' + notes + '\n' : '') +
      '\n【要求】\n' +
      '1. 紧着报告和笔记聊，别编笔记里没有的事；\n' +
      '2. 问细节就用原笔记的话回答，能引用就用 [编号]；\n' +
      '3. 中文、短段落，别客套，别复述整篇报告；\n' +
      '4. 用户想继续深挖时，给具体的下一步，别空泛。';
  }

  function open(c){
    ctx = c || {};
    var hist = load(ctx.reportId);
    msgs = hist ? hist.slice() : [];
    if (!msgs.length) {
      msgs = [{ r: 'a', t: '报告看完了？想问哪一段、或者想顺着往下聊什么，直接说。', ts: Date.now() }];
      persist();
    }
    $('chatTitle').textContent = '接着聊 · ' + (ctx.viewName || '洞察');
    renderAll();
    showPanel('chatview');
  }

  function close(){ hidePanel('chatview'); }

  function send(){
    if (busy) return;
    var el = $('chatIn');
    var t = el.value.trim();
    if (!t) return;
    el.value = '';
    msgs.push({ r: 'u', t: t, ts: Date.now() });
    bubble('u', t);
    busy = true;
    $('chatSend').className = 'busy';
    var bub = bubble('a', '');
    var acc = '';

    var hist = [{ role: 'system', content: sysPrompt() }];
    msgs.forEach(function(m){
      hist.push({ role: m.r === 'u' ? 'user' : 'assistant', content: m.t });
    });

    App.AI.streamMsgs(hist, 0, {
      chunk: function(all){
        acc = all;
        bub.textContent = all;
        $('chatMsgs').scrollTop = $('chatMsgs').scrollHeight;
      },
      done: function(err, full, ms, meta){
        busy = false;
        $('chatSend').className = '';
        if (err) {
          bub.className = 'msg a err';
          bub.textContent = err;
          return;
        }
        var text = full || acc;
        bub.textContent = text;
        msgs.push({ r: 'a', t: text, ts: Date.now() });
        persist();
      }
    });
  }

  function init(){
    $('chatClose').onclick = close;
    $('chatSend').onclick = send;
  }

  /* 导入备份用：备份里有、本地没有的会话补进来；同一份报告的会话以本地为准 */
  function mergeFrom(src){
    if (!src || typeof src !== 'object') return 0;
    var all = store(), add = 0;
    Object.keys(src).forEach(function(k){
      var c = src[k];
      if (!c || !Array.isArray(c.msgs)) return;
      if (all[k]) return;
      all[k] = { msgs: c.msgs.slice(-80), ts: +c.ts || Date.now() };
      add++;
    });
    if (add) saveStore(trimStore(all));
    return add;
  }

  App.Chat = { init: init, open: open, close: close, mergeFrom: mergeFrom };
})(window.App = window.App || {});
