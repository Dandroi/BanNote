/* BanNote · 21-dialog —— 通用对话会话（数据层）
   一个会话 = 场景 + 上下文引用 + 消息。存 dialogs.json，最多 40 个会话、每个 200 条消息。

   这里只管数据：不认 DOM、不发请求、不碰 AI。界面在 22-chatui（下一步）。

   为什么跟 62-chat 分开：那个是「洞察报告之后接着聊」，上下文绑死 reportId、
   存的是 chats.json；这个是通用会话（笔记 / 资讯 / 纯聊天都能挂），结构不一样。
   两边先各管各的，等真需要合并再说 —— 硬合会把洞察那条好好的链路拖下水。

   上下文（ctx）只存「指向谁」，不存正文：
     { k:'note'|'feed'|'text', id:'笔记id或资讯key', t:'显示用的标题' }
   正文在发送时由调用方现取（资讯在 feed/ 文件里、笔记在 Store 里），
   拼成提示词走 ctxBlock()。这样数据层永远是纯的，好测。
 */
(function(App){
  'use strict';

  var FILE = 'dialogs.json';
  var MAX_DLG = 40;      // 最多留多少个会话
  var MAX_MSG = 200;     // 单个会话最多多少条消息
  var MAX_CTX = 12000;   // 上下文正文最多喂多少字
  var DEF_TITLE = '新对话';

  function uid(){
    return 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }
  function str(v){ return v == null ? '' : String(v); }

  /* ---------- 读写 ---------- */
  function blank(){ return { v: 1, list: [] }; }

  function normCtx(c){
    if (!c || typeof c !== 'object') return null;
    var k = c.k === 'feed' ? 'feed' : (c.k === 'text' ? 'text' : (c.k === 'note' ? 'note' : ''));
    if (!k) return null;
    return { k: k, id: str(c.id).slice(0, 80), t: str(c.t).slice(0, 120) };
  }

  function normMsg(m){
    if (!m || typeof m !== 'object') return null;
    var t = str(m.t);
    if (!t) return null;
    return { r: m.r === 'a' ? 'a' : 'u', t: t, ts: (+m.ts) || Date.now() };
  }

  function normDlg(d){
    if (!d || typeof d !== 'object' || !d.id) return null;
    var ms = Array.isArray(d.ms) ? d.ms.map(normMsg).filter(Boolean) : [];
    var sc = ['ask', 'note', 'feed', 'write'].indexOf(d.sc) >= 0 ? d.sc : 'ask';
    return {
      id: str(d.id).slice(0, 40),
      t: str(d.t).slice(0, 60) || DEF_TITLE,
      sc: sc,
      ctx: normCtx(d.ctx),
      ms: ms.slice(-MAX_MSG),
      ts: (+d.ts) || (ms.length ? ms[0].ts : Date.now()),
      mt: (+d.mt) || (ms.length ? ms[ms.length - 1].ts : (+d.ts) || Date.now())
    };
  }

  function read(){
    var o = null;
    try { o = App.Store.readJson(FILE, null); } catch(e) { o = null; }
    if (!o || typeof o !== 'object' || !Array.isArray(o.list)) return blank();
    var list = o.list.map(normDlg).filter(Boolean);
    list.sort(function(a, b){ return b.mt - a.mt; });
    return { v: 1, list: list.slice(0, MAX_DLG) };
  }

  function write(o){
    try { App.Store.writeJson(FILE, o); } catch(e) {}
  }

  function find(o, id){
    for (var i = 0; i < o.list.length; i++) if (o.list[i].id === id) return o.list[i];
    return null;
  }

  /* ---------- 会话 ---------- */
  function list(){
    return read().list.map(function(d){
      return { id: d.id, t: d.t, sc: d.sc, ctx: d.ctx, n: d.ms.length, ts: d.ts, mt: d.mt };
    });
  }

  function get(id){
    var o = read(), d = find(o, id);
    if (!d) return null;
    /* 给出去的是副本，免得外面改着改着把存储绕过去了 */
    return JSON.parse(JSON.stringify(d));
  }

  function create(seed){
    seed = seed || {};
    var d = normDlg({
      id: uid(), t: seed.t || DEF_TITLE, sc: seed.sc, ctx: seed.ctx,
      ms: Array.isArray(seed.ms) ? seed.ms : [], ts: Date.now(), mt: Date.now()
    });
    var o = read();
    o.list.unshift(d);
    o.list = o.list.slice(0, MAX_DLG);
    write(o);
    return JSON.parse(JSON.stringify(d));
  }

  function add(id, role, text){
    var o = read(), d = find(o, id);
    if (!d) return null;
    var t = str(text);
    if (!t.trim()) return null;      // 只有空格/换行的当没说话
    var msg = { r: role === 'a' ? 'a' : 'u', t: t, ts: Date.now() };
    d.ms.push(msg);
    if (d.ms.length > MAX_MSG) d.ms = d.ms.slice(-MAX_MSG);
    d.mt = msg.ts;
    /* 第一条用户消息拿来当标题 */
    if (msg.r === 'u' && (!d.t || d.t === DEF_TITLE)) d.t = titleOf(t);
    write(o);
    return msg;
  }

  function setTitle(id, t){
    var o = read(), d = find(o, id);
    if (!d) return false;
    d.t = str(t).trim().slice(0, 60) || DEF_TITLE;
    write(o);
    return true;
  }

  function del(id){
    var o = read(), before = o.list.length;
    o.list = o.list.filter(function(d){ return d.id !== id; });
    if (o.list.length === before) return false;
    write(o);
    return true;
  }

  function clear(){ write(blank()); }

  function titleOf(t){
    var s = str(t).replace(/\s+/g, ' ').trim();
    return s.length > 18 ? s.slice(0, 18) + '…' : (s || DEF_TITLE);
  }

  /* ---------- 上下文 ---------- */
  function ctxLabel(ctx){
    if (!ctx || !ctx.k) return '';
    var icon = ctx.k === 'feed' ? '📰 ' : (ctx.k === 'note' ? '📄 ' : '✏️ ');
    return icon + (ctx.t || (ctx.k === 'feed' ? '这篇资讯' : (ctx.k === 'note' ? '这条笔记' : '选中的文字')));
  }

  /* 把上下文正文拼成给 AI 的一段（正文由调用方现取） */
  function ctxBlock(ctx, body){
    if (!ctx || !ctx.k) return '';
    var b = str(body);
    if (!b) return '';
    var cut = false;
    if (b.length > MAX_CTX) { b = b.slice(0, MAX_CTX); cut = true; }
    var head = ctx.k === 'feed' ? '【正在看的资讯】'
             : (ctx.k === 'note' ? '【正在看的笔记】' : '【选中的文字】');
    return head + (ctx.t ? '「' + ctx.t + '」' : '') + '\n---\n' + b +
      (cut ? '\n（太长，只给了前 ' + MAX_CTX + ' 字）' : '');
  }

  /* ---------- 导入合并（19-port 调） ---------- */
  function mergeFrom(src){
    if (!src || typeof src !== 'object' || !Array.isArray(src.list)) return 0;
    var o = read(), have = {}, add = 0;
    o.list.forEach(function(d){ have[d.id] = 1; });
    src.list.forEach(function(raw){
      var d = normDlg(raw);
      if (!d || have[d.id]) return;      // 本地优先，同 id 不覆盖
      if (!d.ms.length) return;          // 空壳会话导进来没意义
      o.list.push(d);
      have[d.id] = 1;
      add++;
    });
    if (add) {
      o.list.sort(function(a, b){ return b.mt - a.mt; });
      write({ v: 1, list: o.list.slice(0, MAX_DLG) });
    }
    return add;
  }

  App.Dialog = {
    list: list, get: get, create: create, add: add, setTitle: setTitle,
    del: del, clear: clear, mergeFrom: mergeFrom,
    ctxLabel: ctxLabel, ctxBlock: ctxBlock, titleOf: titleOf,
    _c: { MAX_DLG: MAX_DLG, MAX_MSG: MAX_MSG, MAX_CTX: MAX_CTX, DEF_TITLE: DEF_TITLE }
  };
})(window.App = window.App || {});
