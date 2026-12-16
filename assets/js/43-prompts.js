/* BanNote · 44-prompts —— AI 处理方法（提示词库）
   prompts.json = { list:[{id,n,desc,prompt,scope}] }
   scope: 'note' = 长按一条笔记处理它；'write' = 编辑器里帮写。
   内置的那几条第一次启动就写进文件；他改过的以文件为准，删了也能用 resetBuiltins() 找回。 */
(function(App){
  'use strict';
  var FILE = 'prompts.json';

  var BUILTIN = [
    { id:'b-plan', scope:'note', n:'想法转方案', desc:'把一条想法拆成能动手的方案',
      prompt:'把这条想法变成一份能直接动手的方案：要解决什么、做到什么算成、分几步、每步要准备什么、可能卡在哪、先做哪一步。别把原文扩写成空话，落成能执行的动作。' },
    { id:'b-feas', scope:'note', n:'方案可行性', desc:'挑刺：前提、成本、风险、更简单的做法',
      prompt:'当这条是一个方案或计划：列出它的前提假设、最大风险、成本（时间/钱/精力）、最可能失败的环节，再给一个更简单或更稳的替代做法。要有判断，别只罗列可能性。' },
    { id:'b-principle', scope:'note', n:'可复用原则', desc:'抽出能搬到别处的方法',
      prompt:'从这条里抽出可以复用的东西：背后的原则、方法、套路，抽象到能用到别的场景；每条配一个这里的例子，最后写一句什么情况下别用。' },
    { id:'b-format', scope:'note', n:'统一格式', desc:'整理成固定格式：一句话/要点/细节/下一步',
      prompt:'把这条整理成统一格式，严格按下面四个小标题输出：**一句话**、**要点**（3-6 条）、**细节**（保留原文里重要的具体信息，别丢数字和名字）、**下一步**（没有就写「无」）。不要编造原文没有的内容。' },
    { id:'b-sum', scope:'note', n:'提炼摘要', desc:'三句话说清这条在讲什么',
      prompt:'用最多三句话说清这条在讲什么、核心观点是什么、为什么值得记。不要客套，不要复述原句。' },
    { id:'b-attack', scope:'note', n:'追问漏洞', desc:'当反方，问出这条最站不住的地方',
      prompt:'当反方：这条最站不住的地方是什么？列出 3-5 个尖锐问题，每个问题后面写一句「如果答不上来会怎样」。别客气，但只针对内容不针对人。' },
    { id:'w-polish', scope:'write', n:'润色通顺', desc:'意思不变，改得顺一点',
      prompt:'把这段改通顺：去掉重复和口水词、长句拆开、语气自然。意思和事实不能变，不要加原文没有的信息，不要写解释。' },
    { id:'w-shorten', scope:'write', n:'精简', desc:'同样的意思，字更少',
      prompt:'把这段压短：保留所有关键信息和数字，去掉铺垫、重复和空话。能砍一半就砍一半，别为了短丢意思。' },
    { id:'w-expand', scope:'write', n:'扩写', desc:'把没说开的地方补上',
      prompt:'把这段写开一点：该举的例子补上、逻辑跳步的地方补过渡、模糊的说法说具体。只顺着原文的意思展开，不要另起话题，不要编事实。' },
    { id:'w-bullets', scope:'write', n:'整理成要点', desc:'一堆话变成分条',
      prompt:'把这段整理成分条要点：每条一句话，尽量动词开头，条目之间不重复。原文里的数字、名字、链接都保留。' },
    { id:'w-continue', scope:'write', n:'接着写', desc:'顺着往下补一段',
      prompt:'顺着这段继续往下写，接得上语气和话题。不要重复已经说过的内容，不要写总结句收尾，把话说完就停。' },
    { id:'w-casual', scope:'write', n:'说人话', desc:'改成口语，别端着',
      prompt:'把这段改成说人话的口语：短句、常用词，去掉「赋能」「闭环」这类腔调。意思不变。' },
    { id:'s-explain', scope:'sel', n:'解释概念', desc:'讲清是什么、为什么、容易误解在哪',
      prompt:'把选中的这个词或短语讲清楚：它是什么、为什么会出现（或为什么重要）、容易误解的地方在哪，最后给一个具体的例子。控制在 200 字内，别客套，别重复原文。' },
    { id:'s-trans', scope:'sel', n:'翻译', desc:'译成自然中文，术语留原文',
      prompt:'把选中的内容译成自然的中文；如果本来就是中文，就译成自然的英文。术语保留原文并用括号注明。只给译文，不要解释，不要加引号。' }
  ];

  var st = { list: [], v: 2 };
  var VER = 3;              // 3 = 加了 sel（选中解释）那批内置

  function normScope(s){ return s === 'write' ? 'write' : (s === 'sel' ? 'sel' : 'note'); }
  function normName(s){ return String(s == null ? '' : s).trim().slice(0, 16); }
  function normPrompt(s){ return String(s == null ? '' : s).replace(/\s+$/, '').slice(0, 4000); }
  function normDesc(s){ return String(s == null ? '' : s).trim().slice(0, 40); }
  function normIdea(s){ return String(s == null ? '' : s).replace(/\s+$/, '').slice(0, 300); }
  /* 动手前先问两句：'on' 一定先问 / 'off' 不问 / 'auto' 看信息够不够（默认） */
  function normAsk(s){ return s === 'on' ? 'on' : (s === 'off' ? 'off' : 'auto'); }
  function save(){ App.Store.writeJson(FILE, { v: VER, list: st.list }); }
  function builtinCopy(x){ return { id:x.id, n:x.n, desc:x.desc, prompt:x.prompt, scope:x.scope, ask:'auto', idea:'' }; }

  function init(){
    var o = null;
    try { o = App.Store.readJson(FILE, null); } catch(e) { o = null; }
    if (!o || !Array.isArray(o.list) || !o.list.length) {
      st.list = BUILTIN.map(builtinCopy);
      save();
      return;
    }
    st.list = [];
    o.list.forEach(function(x){
      if (!x || !x.n || !x.prompt) return;
      st.list.push({
        id: String(x.id || ('p' + st.list.length + Date.now().toString(36).slice(-3))),
        n: normName(x.n), desc: normDesc(x.desc), prompt: normPrompt(x.prompt),
        scope: normScope(x.scope), ask: normAsk(x.ask), idea: normIdea(x.idea)
      });
    });
    /* v1 的文件里只有笔记类，编辑器帮写那批内置是 v2 才加的：升级时补上 */
    if ((+o.v || 1) < VER) { resetBuiltins(); save(); }
  }

  /* 导入备份用：备份里有、本地没有的补进来；同 id 的以本地为准（他改过的不盖） */
  function mergeFrom(src){
    if (!src || !Array.isArray(src.list)) return 0;
    var have = {}, add = 0;
    st.list.forEach(function(x){ if (x && x.id) have[x.id] = 1; });
    src.list.forEach(function(x){
      if (!x || !x.id || !x.n || !x.prompt) return;
      if (have[x.id]) return;
      st.list.push({
        id: String(x.id), n: normName(x.n), desc: normDesc(x.desc),
        prompt: normPrompt(x.prompt), scope: normScope(x.scope), ask: normAsk(x.ask), idea: normIdea(x.idea)
      });
      have[x.id] = 1; add++;
    });
    if (add) save();
    return add;
  }

  function list(scope){
    if (!scope) return st.list.slice();
    return st.list.filter(function(x){ return x.scope === scope; });
  }
  function get(id){
    for (var i = 0; i < st.list.length; i++) if (st.list[i].id === id) return st.list[i];
    return null;
  }
  function add(o){
    o = o || {};
    var n = normName(o.n), p = normPrompt(o.prompt);
    if (!n) return { err: '先起个名字' };
    if (!p) return { err: '提示词不能空' };
    st.list.push({ id: 'p' + Date.now().toString(36), n: n, desc: normDesc(o.desc),
      prompt: p, scope: normScope(o.scope), ask: normAsk(o.ask), idea: normIdea(o.idea) });
    save();
    return { ok: true };
  }  function update(id, patch){
    var x = get(id);
    if (!x) return { err: '没这个处理方法' };
    if (patch && patch.n !== undefined) {
      var n = normName(patch.n);
      if (!n) return { err: '名字不能空' };
      x.n = n;
    }
    if (patch && patch.desc !== undefined) x.desc = normDesc(patch.desc);
    if (patch && patch.prompt !== undefined) {
      var p = normPrompt(patch.prompt);
      if (!p) return { err: '提示词不能空' };
      x.prompt = p;
    }
    if (patch && patch.scope !== undefined) x.scope = normScope(patch.scope);
    if (patch && patch.ask !== undefined) x.ask = normAsk(patch.ask);
    if (patch && patch.idea !== undefined) x.idea = normIdea(patch.idea);
    save();
    return { ok: true };
  }
  /* 只在同一个 scope 内换位置（两组的顺序分开看） */
  function move(id, dir){
    var x = get(id);
    if (!x) return { err: '没这个处理方法' };
    var i = st.list.indexOf(x);
    var peers = [];
    st.list.forEach(function(p, k){ if (p.scope === x.scope) peers.push(k); });
    var at = peers.indexOf(i);
    var tj = peers[at + (dir < 0 ? -1 : 1)];
    if (tj === undefined) return { err: '' };
    var t = st.list[i]; st.list[i] = st.list[tj]; st.list[tj] = t;
    save();
    return { ok: true };
  }

  /* 拖动排序：按 id 数组重排整张表（两组的相对顺序都跟着变，看到什么就是什么） */
  function reorder(order){
    var by = {}, out = [], used = {};
    st.list.forEach(function(x){ by[x.id] = x; });
    (order || []).forEach(function(id){
      if (by[id] && !used[id]) { out.push(by[id]); used[id] = 1; }
    });
    st.list.forEach(function(x){ if (!used[x.id]) out.push(x); });
    st.list = out;
    save();
    return { ok: true };
  }

  /* 只重排某一组：把这一组按 order 放回它们原来的位置，别组的相对顺序一根都不动 */
  function reorderIn(scope, order){
    var slots = [], by = {};
    st.list.forEach(function(x, i){ if (x.scope === scope) { slots.push(i); by[x.id] = x; } });
    if (!slots.length) return { ok: true };
    var sorted = [];
    (order || []).forEach(function(id){ if (by[id]) { sorted.push(by[id]); delete by[id]; } });
    st.list.forEach(function(x){ if (x.scope === scope && by[x.id]) { sorted.push(x); delete by[x.id]; } });
    slots.forEach(function(idx, k){ if (sorted[k]) st.list[idx] = sorted[k]; });
    save();
    return { ok: true };
  }

  function remove(id){
    var before = st.list.length;
    st.list = st.list.filter(function(x){ return x.id !== id; });
    if (st.list.length === before) return { err: '没这个处理方法' };
    save();
    return { ok: true };
  }
  /* 只补缺的内置方法，不动他已经改过的 */
  function resetBuiltins(){
    var have = {};
    st.list.forEach(function(x){ have[x.id] = 1; });
    var add = 0;
    BUILTIN.forEach(function(b){ if (!have[b.id]) { st.list.push(builtinCopy(b)); add++; } });
    if (add) save();
    return add;
  }

  App.Prompts = {
    init: init, list: list, get: get, add: add, update: update, remove: remove, move: move, reorder: reorder,
    reorderIn: reorderIn,
    resetBuiltins: resetBuiltins, builtins: function(){ return BUILTIN.map(builtinCopy); },
    mergeFrom: mergeFrom
  };
})(window.App = window.App || {});
