/* BanNote · 15-store —— 唯一数据层
   规矩：整个 App 只有这里能读写 memo.jsonl（XB.load/save/rewrite）和建索引。
   别的模块改完数据必须调 Store.add/remove/pin/changed，界面靠 onChange 自动重画。 */
(function(App){
  'use strict';
  var S = App.State;
  var pad = App.pad, dayKey = App.dayKey, hhmm = App.hhmm, tagPath = App.Tags.path;

  /* 内存索引：id 表 / 标签计数 / 反向链接。增删改只动受影响的那条，不再每次全库扫。
     （App.Index 在 09-index.js，加载顺序在它之前） */
  var IX = App.Index.create();

  var listeners = [];
  function onChange(fn){ listeners.push(fn); }
  /* ch = { ids: [改动的id] | null, full: 要不要整表重画 } */
  function emit(ch){ for (var i = 0; i < listeners.length; i++) { try { listeners[i](ch); } catch(e) {} } }
  /* 脏字段只收敛类型，不猜内容：一条字段写坏不许把整条笔记吞掉 */
  function arr(v){ return Array.isArray(v) ? v : []; }
  function tsNum(v){ v = Number(v); return (isFinite(v) && v > 0) ? v : 0; }

  /* 解析失败的原始行：以前是直接丢掉，下一次全量重写就把它们从文件里抹了。
     现在留着原文另存一份，至少能捞回来。 */
  var badLines = [];
  function parseInto(raw){
    var out = [];
    badLines = [];
    String(raw || '').split('\n').forEach(function(line){
      line = line.trim(); if (!line) return;
      var o;
      try { o = JSON.parse(line); } catch(e) { badLines.push(line); return; }
      if (!o || typeof o !== 'object' || Array.isArray(o) || !o.id) { badLines.push(line); return; }
      o.type = o.type ? String(o.type) : App.Types.def();
      o.text = (o.text == null) ? '' : String(o.text);
      o.tags = arr(o.tags).filter(function(t){ return typeof t === 'string'; })
        .map(tagPath).filter(function(t){ return t; })
        .filter(function(t, i, a){ return a.indexOf(t) === i; });
      o.imgs = arr(o.imgs).filter(function(x){ return typeof x === 'string' && x; });
      o.audios = arr(o.audios).filter(function(x){ return x && typeof x === 'object'; });
      o.links = arr(o.links).filter(function(x){ return typeof x === 'string' && x; });
      o.ts = tsNum(o.ts) || Date.now();
      o.mt = tsNum(o.mt) || o.ts;
      out.push(o);
    });
    return out;
  }

  function readTextRaw(name){
    try { return XB.readText(name) || ''; } catch(e) { return ''; }
  }

  function keepBad(lines){
    try {
      var d = new Date();
      var stamp = d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+' '+hhmm(d.getTime());
      var txt = '# ' + stamp + ' 有 ' + lines.length + ' 行读不懂（原文保留）\n' + lines.join('\n') + '\n';
      if (XB.appendText) XB.appendText('memo.bad.txt', txt);
      try { App.toast('有 ' + lines.length + ' 行数据读不懂，原文已另存'); } catch(e) {}
    } catch(e) {}
  }

  /* 主文件一条都读不出来（截断 / 写坏）但备份还在 → 用备份救回来 */
  function selfHeal(raw){
    var bak = readTextRaw('memo.jsonl.bak');
    if (!bak.replace(/\s+/g, '')) return false;
    var keepItems = S.items, keepBad = badLines;
    var got = parseInto(bak);
    badLines = keepBad;
    if (!got.length) { S.items = keepItems; return false; }
    S.items = got;
    IX.reset(S.items);
    try { XB.rewrite(allJson()); } catch(e) {}
    flushIndex(true);
    try { App.toast('主数据读不出来，已用上次的备份恢复 ' + got.length + ' 条'); } catch(e) {}
    return true;
  }

  function loadAll(){
    var raw = '';
    try { raw = XB.load() || ''; } catch(e) { raw = ''; }
    S.items = parseInto(raw);
    IX.reset(S.items);
    if (badLines.length) keepBad(badLines);
    if (!S.items.length && raw.replace(/\s+/g, '')) selfHeal(raw);
  }

  function allJson(){
    return S.items.map(function(o){ return JSON.stringify(o); }).join('\n') + (S.items.length ? '\n' : '');
  }

  function buildIndex(){
    var now = new Date();
    var md = '# 灵感箱 · 索引\n\n共 ' + S.items.length + ' 条，最后更新 ' +
      now.getFullYear()+'-'+pad(now.getMonth()+1)+'-'+pad(now.getDate())+' '+hhmm(now.getTime()) + '\n\n';
    var sorted = S.items.slice().sort(function(a,b){ return b.ts - a.ts; });
    sorted.forEach(function(it){
      var first = (it.text||'').replace(/\s+/g,' ');
      if (first.length > 60) first = first.slice(0,60) + '…';
      md += '- ' + dayKey(it.ts) + ' ' + hhmm(it.ts) + ' | ' + it.type +
        (it.tags.length ? ' | ' + it.tags.map(function(t){return '#'+t;}).join(' ') : '') +
        (it.imgs.length ? ' | [' + it.imgs.length + '图]' : '') +
        (it.links.length ? ' | [链接]' : '') +
        ' | ' + first + ' | id=' + it.id + '\n';
    });
    return md;
  }

  /* ---------- index.md：别再每次改动都写一遍 ----------
     它只是「给人看的摘要」，小斑读笔记是直读 memo.jsonl。
     所以：改动只打脏标记，停手 4 秒后写一次；导出前、切后台、导入完强制写。 */
  var idxDirty = false, idxTimer = null;
  function touchIndex(){
    idxDirty = true;
    if (idxTimer) return;
    try {
      idxTimer = setTimeout(function(){ idxTimer = null; flushIndex(); }, 4000);
      if (idxTimer && idxTimer.unref) idxTimer.unref();   // node 测试进程别被它吊着
    } catch(e) { idxTimer = null; flushIndex(); }
  }
  function flushIndex(force){
    if (!force && !idxDirty) return;
    idxDirty = false;
    if (idxTimer) { clearTimeout(idxTimer); idxTimer = null; }
    try { XB.writeIndex(buildIndex()); } catch(e) {}
  }
  function syncIndex(){ flushIndex(true); }

  function daysUsed(){
    var st = {};
    S.items.forEach(function(o){ st[dayKey(o.ts)] = 1; });
    return Object.keys(st).length;
  }

  /* ---------- 对外接口 ---------- */
  function init(){
    try { S.baseDir = XB.dirPath() || ''; } catch(e) { S.baseDir = ''; }
    loadAll();
    /* 切后台前把还没落盘的改动推下去（Java 那边 onPause 也会兜一层） */
    try {
      if (typeof document !== 'undefined' && document.addEventListener) {
        document.addEventListener('visibilitychange', function(){
          if (document.visibilityState === 'hidden') { flush(); flushIndex(); }
        });
      }
      if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('pagehide', function(){ flush(); flushIndex(); });
    } catch(e) {}
  }
  function all(){ return S.items; }
  /* 自愈：万一有代码绕过 Store 直接改了 S.items（老测试、以后新加的模块），
     条数或对象对不上就整表重建。正常情况下这就是一次 O(1) 比较。 */
  function ensureIndex(){
    if (IX.size() !== S.items.length ||
        (S.items.length && IX.get(S.items[0].id) !== S.items[0])) IX.reset(S.items);
  }
  function get(id){ ensureIndex(); return IX.get(id); }
  /* 写盘失败时 Java 会回调这里（异步写，失败只能事后告诉用户） */
  var failAt = 0;
  function _saveFail(msg){
    S.saveErr = String(msg || '存盘失败');
    var now = Date.now();
    if (now - failAt < 5000) return;
    failAt = now;
    try { App.toast('存不进去：' + S.saveErr); } catch(e) {}
  }
  function flush(){ try { if (XB.flush) XB.flush(); } catch(e) {} }

  /* 落盘 + 通知界面。ch 里带这次改了哪些 id，列表可以只重画那几张卡 */
  function persist(ch){
    var ok = true;
    try { ok = XB.rewrite(allJson()); } catch(e) { ok = false; }
    touchIndex();
    emit(ch || { ids: null, full: true });
    if (ok === false) _saveFail('存盘失败');
  }

  /* 兜底：外面直接改了对象字段再调 changed(id)，这里把这条重新过一遍索引 */
  function resync(ids){
    var list = typeof ids === 'string' ? [ids] : (ids || []);
    var want = {}, i;
    for (i = 0; i < list.length; i++) want[list[i]] = 1;
    var hit = {};
    for (i = 0; i < S.items.length; i++){
      var it = S.items[i];
      if (want[it.id]) { IX.add(it); hit[it.id] = 1; }
    }
    for (i = 0; i < list.length; i++) if (!hit[list[i]]) IX.del(list[i]);
  }

  /* changed() 不带参数 = 不知道改了啥，整表重建索引、整表重画（老写法，尽量少用） */
  function changed(ids){
    if (ids === undefined || ids === null || ids === true) {
      IX.reset(S.items);
      persist({ ids: null, full: true });
      return;
    }
    resync(ids);
    persist({ ids: typeof ids === 'string' ? [ids] : ids, full: false });
  }

  function add(it){ S.items.push(it); IX.add(it); persist({ ids: [it.id], full: false }); }
  function addMany(list){
    if (!list || !list.length) return;
    var ids = [], i;
    for (i = 0; i < list.length; i++){ S.items.push(list[i]); IX.add(list[i]); ids.push(list[i].id); }
    persist({ ids: ids, full: false });
  }
  function remove(id){
    S.items = S.items.filter(function(x){ return x.id !== id; });
    IX.del(id);
    persist({ ids: [id], full: false });
  }
  function removeMany(ids){
    var set = {};
    (ids || []).forEach(function(id){ set[id] = 1; IX.del(id); });
    S.items = S.items.filter(function(x){ return !set[x.id]; });
    persist({ ids: (ids || []).slice(), full: false });
  }
  function update(id, patch){
    var it = get(id);
    if (!it) return false;
    Object.keys(patch || {}).forEach(function(k){ it[k] = patch[k]; });
    it.mt = Date.now();
    IX.add(it);
    persist({ ids: [id], full: false });
    return true;
  }
  /* 批量事务的隔离副本：笔记对象浅拷一份，可变数组也各拷一份，
     回调里改坏了也不碰原数据（v3.53.3）。 */
  function cloneForBatch(it){
    var copy = Object.assign({}, it);
    ['tags', 'imgs', 'audios', 'links'].forEach(function(k){
      if (Array.isArray(it[k])) copy[k] = it[k].slice();
    });
    return copy;
  }
  /* 一次事务里改一批：fn 拿到隔离副本数组，必须返回数组；成功才提交、落盘、通知，只落盘一次。
     回调抛异常或返回非法结果 → 什么都不动，返回 {ok:false, error}（不改数据 / 不重建索引 / 不写盘 / 不通知）。
     批里改了什么不好逐条算，索引整表重建（一次 O(n)，AI 批量操作才走这里）。 */
  function batch(fn){
    var next;
    try {
      var working = S.items.map(cloneForBatch);
      next = fn(working);
      if (!Array.isArray(next)) throw new Error('批量操作返回结果无效');
    } catch(e) {
      try { console.error('[Store.batch]', e); } catch(_e) {}
      return { ok: false, error: String(e) };
    }
    S.items = next;
    IX.reset(S.items);
    persist({ ids: null, full: true });
    return { ok: true };
  }
  function pin(id, v){
    var it = get(id);
    if (it) it.pin = (v === undefined ? !it.pin : v);
    persist({ ids: [id], full: false });
  }
  function days(){ return daysUsed(); }

  /* ---------- 索引查询（别再自己全库扫） ---------- */
  function tagCounts(){ ensureIndex(); return IX.tagCounts(); }
  function idsOfTag(t){ ensureIndex(); return IX.idsOfTag(t); }
  /* 搜索：小写正文缓存（拼一次就够）；cand 只给候选，null 表示这查询得全量扫 */
  function hay(id){ ensureIndex(); return IX.hay(id); }
  function searchCand(q){ ensureIndex(); return IX.search(q); }
  /* 谁引用了我：返回笔记对象，按时间新的在前（卡片底部「被 N 条引用」） */
  function backlinks(id){
    ensureIndex();
    var out = [], ids = IX.backIds(id);
    for (var i = 0; i < ids.length; i++){
      var it = IX.get(ids[i]);
      if (it) out.push(it);
    }
    out.sort(function(a, b){ return (b.ts || 0) - (a.ts || 0); });
    return out;
  }
  function readJson(name, dflt){
    try { var raw = XB.readText(name); return raw ? JSON.parse(raw) : dflt; }
    catch(e) { return dflt; }
  }
  function writeJson(name, obj){
    try { XB.writeText(name, JSON.stringify(obj)); } catch(e) {}
  }

  App.Store = {
    init: init, all: all, get: get, allJson: allJson, indexMd: buildIndex,
    syncIndex: syncIndex, flushIndex: flushIndex, changed: changed,
    add: add, addMany: addMany, remove: remove, removeMany: removeMany,
    update: update, batch: batch, pin: pin, days: days,
    tagCounts: tagCounts, idsOfTag: idsOfTag, backlinks: backlinks,
    hay: hay, searchCand: searchCand,
    readJson: readJson, writeJson: writeJson, onChange: onChange,
    flush: flush, _saveFail: _saveFail
  };
})(window.App = window.App || {});
