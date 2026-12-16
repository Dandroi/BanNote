/* BanNote · 63-manage-plan —— 提示词 + 计划解析 + 校验
   AI 吐出来的 JSON 只在这里被翻译成「能执行的操作」，越界的一律丢掉并计数。
   纯计算，不碰界面、不落盘。出口：App.ManagePlan */
(function(App){
  'use strict';

  var MAX_OPS = 50;        // 一次最多执行多少项
  var MAX_TEXT = 4000;     // 单条新增 / 改写的正文上限
  var MAX_TAGS = 8;        // 单条标签上限

  function tagHint(){
    var list = App.Tags.list().slice(0, 60).map(function(x){ return x.t; });
    return list.length ? '已经有这些标签，能复用就复用：\n' + list.join(' / ') : '（现在还没有标签）';
  }

  /* 每次现拼：分类列表是运行时才有的，写成常量会拿到空数组 */
  function sysRules(){
    return '你是 BanNote 的笔记管家。用户会用一句大白话让你整理他的笔记（新增、改写、删除，或按条件批量删）。\n' +
    '你只能输出一个 JSON 对象，不要输出解释、不要用 markdown 代码块、不要在 JSON 前后写任何字。\n' +
    'JSON 形状：{"summary":"一句话说清准备做什么","ops":[ ... ]}\n' +
    '可用的 op：\n' +
    '1) 新增 {"op":"add","text":"正文","type":"想法","tags":["层级/标签"]}\n' +
    '2) 修改 {"op":"edit","n":12,"text":"改写后的完整正文","type":"灵感","tags":["a","b"]}\n' +
    '   其中 text / type / tags 都可选，但至少给一个；tags 给了就是这条最终的标签集合；text 给了就是整段替换，必须是完整正文。\n' +
    '3) 删除 {"op":"del","n":[3,7,12]}\n' +
    '4) 关联 {"op":"link","n":3,"to":7}  ← 在 3 的正文末尾加一条指向 7 的双链，不动正文\n' +
    '5) 批量改分类 {"op":"settype","n":[1,2,3],"type":"梦境"}  ← 一批笔记改成同一个分类，别一条条写 edit\n' +
    '6) 合并 {"op":"merge","n":[3,7],"text":"合并后的完整正文","tags":["a"],"type":"想法"}\n' +
    '   ← 内容重复 / 讲同一件事的几条并成一条。不给 text 就按时间顺序原样拼起来（省事又安全）；\n' +
    '     给了 text 就是整段替换。合并后保留最早那条（指向它的双链不会断），其余删除。\n' +
    '     只有确实重复或明显是同一件事时才用，拿不准就别合并。\n' +
    '7) 加标签 {"op":"tagadd","n":[1,2],"tags":["书摘"]}  ← 只加，原标签全留着\n' +
    '8) 去标签 {"op":"tagdel","n":[1,2],"tags":["旧标签"]}  ← 只去这几个，别的标签不动\n' +
    '   要改标签优先用这两个，别用 edit 重写整份 tags（容易漏掉原有标签）。\n' +
    '9) 拆分 {"op":"split","n":5,"parts":[{"text":"第一段","tags":["x"]},{"text":"第二段"}]}\n' +
    '   ← 一条里同时讲了好几件事时拆开，至少两段。原条保留第一段，新笔记末尾会自动带 ↗ 指回原条。\n' +
    'type 就是「分类」，也就是笔记本：用户说的「分类 / 笔记本 / 文件夹」指的都是 type。\n' +
    '现有 type：' + (App.Types.names().join(' / ') || '（还没有）') + '。\n' +
    '用户要的 type 还不存在时（比如「梦境笔记本」），直接用干净的短名字写进去（写成 梦境，不要「的笔记本」这种尾巴），系统会自动建这个分类。\n' +
    '规则：\n' +
    '- n 是笔记清单里的方括号编号，只能引用清单里出现过的编号，绝对不能编造。\n' +
    '- 删除要克制：只有用户明确要求删、或明显重复 / 空内容时才删；重复的保留信息更全的那条。\n' +
    '- 改正文时给完整新正文，不能写「同上」「保持原样」「……」这种省略。\n' +
    '- 标签用斜杠层级，尽量复用已有标签。\n' +
    '- 「↗《…》」表示这条已经指向了另一条，「↩被…引用」表示被哪几条指着。\n' +
    '- 只有用户明确说「把这几条串起来 / 关联 / 互链」时才用 link；n 和 to 不能是同一条，已经连过就别重复。\n' +
    '- 一次最多 ' + MAX_OPS + ' 项操作。\n' +
    '- summary 用中文，不超过 40 字。\n' +
    '- 如果用户的指令落不到具体笔记上（比如没说清删哪些），就返回 {"summary":"需要你补充什么","ops":[]}，不要瞎猜。\n' +
    '- 用户只说「整理一下」「清理清理」这种没指向的，不要自己挑一批笔记动手：summary 里反问他\n' +
    '  「要整理哪一块？说个标签（#xx）、时间段（最近/上个月）或者关键词，我再看」。';
  }

  /* ---------- 解析 + 校验 ---------- */
  function parseJson(text){
    var t = String(text || '').replace(/```[a-zA-Z]*/g, '').trim();
    var s = t.indexOf('{'), e = t.lastIndexOf('}');
    if (s < 0 || e <= s) return null;
    var raw = t.slice(s, e + 1);
    try { return JSON.parse(raw); } catch(err) {}
    try { return JSON.parse(raw.replace(/,\s*([}\]])/g, '$1')); } catch(err) {}
    return null;
  }

  function cleanTags(v){
    if (!v) return [];
    var arr = Array.isArray(v) ? v : String(v).split(/[,，]/);
    var out = [];
    arr.forEach(function(t){
      var p = App.Tags.path(t);
      if (p && out.indexOf(p) < 0 && out.length < MAX_TAGS) out.push(p);
    });
    return out;
  }

  /** allowNew：表里没有也认（执行时自动建分类）。名字要洗干净，别让「的笔记本」这种尾巴进分类表 */
  function pickType(v, allowNone, allowNew){
    var s = String(v == null ? '' : v).trim().replace(/^#+/, '').replace(/\s+/g, '').slice(0, 12);
    if (!s) return allowNone ? undefined : App.Types.def();
    if (App.Types.has(s)) return App.Types.get(s).n;
    if (allowNew) return s;
    return allowNone ? undefined : App.Types.def();
  }

  function mapN(n, map, single){
    var arr = Array.isArray(n) ? n : [n];
    var ids = [], seen = {};
    arr.forEach(function(x){
      var k = parseInt(x, 10);
      if (!(k >= 1 && k <= map.length)) return;
      var id = map[k - 1];
      if (seen[id]) return;
      seen[id] = 1; ids.push(id);
    });
    return single ? ids.slice(0, 1) : ids;
  }

  /** 把 AI 的原始 plan 校验成能执行的操作；越界编号 / 空正文 / 未知 op 全丢掉并计数 */
  function check(plan, map){
    var ops = [], bad = 0;
    var src = (plan && plan.ops && plan.ops.length) ? plan.ops : [];
    for (var i = 0; i < src.length; i++) {
      if (ops.length >= MAX_OPS) { bad++; continue; }
      var o = src[i] || {};
      var op = String(o.op || '');
      if (op === 'add') {
        var tx = String(o.text || '').trim().slice(0, MAX_TEXT);
        if (!tx) { bad++; continue; }
        ops.push({ op: 'add', text: tx, type: pickType(o.type, false, true), tags: cleanTags(o.tags) });
      } else if (op === 'del') {
        var ids = mapN(o.n, map, false);
        if (!ids.length) { bad++; continue; }
        ops.push({ op: 'del', ids: ids });
      } else if (op === 'link') {
        var a = mapN(o.n, map, true), b = mapN(o.to, map, true);
        if (!a.length || !b.length || a[0] === b[0]) { bad++; continue; }
        ops.push({ op: 'link', from: a[0], to: b[0] });
      } else if (op === 'edit') {
        var one = mapN(o.n, map, true);
        if (!one.length) { bad++; continue; }
        var p = { op: 'edit', ids: one };
        var nt = String(o.text || '').trim().slice(0, MAX_TEXT);
        if (nt) p.text = nt;
        var ty = pickType(o.type, true, true);
        if (ty) p.type = ty;
        if (o.tags !== undefined && o.tags !== null) p.tags = cleanTags(o.tags);
        if (p.text === undefined && p.type === undefined && p.tags === undefined) { bad++; continue; }
        ops.push(p);
      } else if (op === 'settype') {
        var sids = mapN(o.n, map, false);
        var sty = pickType(o.type, true, true);
        if (!sids.length || !sty) { bad++; continue; }
        sids.forEach(function(id){
          if (ops.length >= MAX_OPS) { bad++; return; }
          ops.push({ op: 'edit', ids: [id], type: sty });
        });
      } else if (op === 'merge') {
        var mids = mapN(o.n, map, false);
        if (mids.length < 2) { bad++; continue; }
        var mop = { op: 'merge', ids: mids };
        var mtx = String(o.text || '').trim();
        if (mtx) mop.text = mtx.slice(0, MAX_TEXT);
        var mty = pickType(o.type, true, true);
        if (mty) mop.type = mty;
        if (o.tags !== undefined && o.tags !== null) mop.tags = cleanTags(o.tags);
        ops.push(mop);
      } else if (op === 'tagadd' || op === 'tagdel') {
        var tids = mapN(o.n, map, false);
        var tts = cleanTags(o.tags);
        if (!tids.length || !tts.length) { bad++; continue; }
        ops.push({ op: op, ids: tids, tags: tts });
      } else if (op === 'split') {
        var sid = mapN(o.n, map, true)[0];
        if (!sid) { bad++; continue; }
        var parts = [];
        (Array.isArray(o.parts) ? o.parts : []).forEach(function(p){
          var pt = String((p && p.text) || '').trim().slice(0, MAX_TEXT);
          if (!pt) return;
          var one = { text: pt };
          var pty = pickType(p && p.type, true, true);
          if (pty) one.type = pty;
          if (p && p.tags !== undefined && p.tags !== null) one.tags = cleanTags(p.tags);
          parts.push(one);
        });
        if (parts.length < 2) { bad++; continue; }
        ops.push({ op: 'split', ids: [sid], parts: parts });
      } else {
        bad++;
      }
    }
    return { ops: ops, bad: bad };
  }

  /** 一条 del 里用户逐条取消的那些 id（off 是 id → 1 的表） */
  function liveIds(op){
    return (op.ids || []).filter(function(id){ return !(op.off && op.off[id]); });
  }

  function countOps(ops){
    var add = 0, edit = 0, del = 0, link = 0, merge = 0, split = 0, tag = 0;
    ops.forEach(function(o){
      if (o.on === false) return;                 // 整项被勾掉
      if (o.op === 'add') add++;
      else if (o.op === 'edit') edit++;
      else if (o.op === 'link') link++;
      else if (o.op === 'merge') merge++;
      else if (o.op === 'split') split++;
      else if (o.op === 'tagadd' || o.op === 'tagdel') tag++;
      else if (o.op === 'del') del += liveIds(o).length;
    });
    return { add: add, edit: edit, del: del, link: link, merge: merge, split: split, tag: tag,
      total: add + edit + del + link + merge + split + tag };
  }


  App.ManagePlan = {
    CFG: { ops: MAX_OPS, text: MAX_TEXT, tags: MAX_TAGS },
    sysRules: sysRules, tagHint: tagHint,
    parseJson: parseJson, cleanTags: cleanTags, pickType: pickType, mapN: mapN,
    check: check, countOps: countOps, liveIds: liveIds
  };
})(window.App = window.App || {});
