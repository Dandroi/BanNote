/* BanNote · 14-types —— 分类（笔记本）的唯一型号层
   types.json = { list:[{n,c}], def, inbox }
   别的模块只读 App.Types.list()/names()/color()/def()/inbox()；
   增删改一律走这里 —— 改分类名的时候把笔记的 type 一起搬，落盘只走 Store。 */
(function(App){
  'use strict';
  var S = App.State;

  var DEFAULT_LIST = [
    {n:'想法', c:'#ffb454'}, {n:'灵感', c:'#5fd3c4'}, {n:'吐槽', c:'#ff7b8a'},
    {n:'待做', c:'#8aa2ff'}, {n:'摘录', c:'#c297ff'}, {n:'素材', c:'#9ad46b'},
    {n:'收件箱', c:'#ff9ec4'}, {n:'主题页', c:'#7dd3fc'}
  ];
  var THEME = '主题页';
  var META = 'meta.json';
  var PALETTE = ['#ffb454','#5fd3c4','#ff7b8a','#8aa2ff','#c297ff',
                 '#9ad46b','#ff9ec4','#7dd3fc','#f0c674','#8b93a7'];
  var FILE = 'types.json';

  var T = { list: [], def: '想法', inbox: '' };

  function normName(s){
    return String(s == null ? '' : s).trim().replace(/^#+/, '')
      .replace(/[\/\\\n\r\t]/g, '').replace(/\s+/g, ' ')
      .trim().slice(0, 12).trim();
  }
  function normColor(c, i){
    c = String(c == null ? '' : c).trim();
    if (/^#[0-9a-fA-F]{6}$/.test(c)) return c.toLowerCase();
    return PALETTE[Math.abs(i || 0) % PALETTE.length];
  }
  function save(){ App.Store.writeJson(FILE, { list: T.list, def: T.def, inbox: T.inbox }); }
  /* 分类变了：列表要重画筛选行和卡片颜色，管理页开着也要跟着刷 */
  function notify(){
    try { App.List.render(); } catch(e) {}
    try { if (App.TypesView) App.TypesView.refresh(); } catch(e) {}
  }
  function fallbackList(){
    T.list = DEFAULT_LIST.map(function(x){ return { n: x.n, c: x.c }; });
    T.def = '想法';
    T.inbox = has('收件箱') ? '收件箱' : '';
  }

  /* 「主题页」是 v3.11 才有的分类：老库第一次启动补一次，删掉就不再补回来 */
  function readMeta(){
    var m = null;
    try { m = App.Store.readJson(META, null); } catch(e) { m = null; }
    return (m && typeof m === 'object') ? m : {};
  }
  function ensureTheme(list){
    if (list.some(function(x){ return x.n === THEME; })) return false;
    var m = readMeta();
    if (m.typesTheme === 'no') return false;
    list.push({ n: THEME, c: '#7dd3fc' });
    m.typesTheme = 'yes';
    App.Store.writeJson(META, m);
    return true;
  }
  function dropThemeMark(){
    var m = readMeta();
    m.typesTheme = 'no';
    App.Store.writeJson(META, m);
  }

  function init(){
    var o = null;
    try { o = App.Store.readJson(FILE, null); } catch(e) { o = null; }
    if (!o || !Array.isArray(o.list) || !o.list.length) {
      fallbackList(); save(); return;
    }
    var seen = {}, list = [];
    o.list.forEach(function(x, i){
      if (!x) return;
      var n = normName(x.n);
      if (!n || seen[n]) return;
      seen[n] = 1;
      list.push({ n: n, c: normColor(x.c, i) });
    });
    if (!list.length) { fallbackList(); save(); return; }
    T.list = list;
    var d = normName(o.def);
    T.def = seen[d] ? d : list[0].n;
    var ib = normName(o.inbox);
    T.inbox = (ib && seen[ib]) ? ib : '';
    if (ensureTheme(T.list)) save();
  }

  /* ---------- 读 ---------- */
  function list(){ return T.list; }
  function names(){ return T.list.map(function(x){ return x.n; }); }
  function get(n){
    var s = normName(n);
    for (var i = 0; i < T.list.length; i++) if (T.list[i].n === s) return T.list[i];
    return null;
  }
  function has(n){ return !!get(n); }
  function color(n){ var x = get(n); return x ? x.c : '#8b93a7'; }
  function def(){ return T.def; }
  function inbox(){ return T.inbox; }
  function palette(){ return PALETTE.slice(); }
  function count(n){
    var s = normName(n), c = 0;
    S.items.forEach(function(it){ if (it.type === s) c++; });
    return c;
  }
  /* 笔记里存在、但分类列表里没有的旧分类（导入别的库会出现） */
  function unknown(){
    var cnt = {}, order = [];
    S.items.forEach(function(it){
      if (!it.type || get(it.type)) return;
      if (!cnt[it.type]) { cnt[it.type] = 0; order.push(it.type); }
      cnt[it.type]++;
    });
    return order.map(function(n){ return { n: n, c: '#8b93a7', count: cnt[n] }; })
      .sort(function(a, b){ return b.count - a.count; });
  }

  /* ---------- 写 ---------- */
  function add(name, col){
    var n = normName(name);
    if (!n) return { err: '名字不能为空' };
    if (get(n)) return { err: '已经有这个分类了' };
    T.list.push({ n: n, c: normColor(col, T.list.length) });
    save(); notify();
    return { ok: true, n: n };
  }

  function setColor(n, col){
    var x = get(n);
    if (!x) return { err: '没这个分类' };
    x.c = normColor(col, 0);
    save(); notify();
    return { ok: true };
  }

  /* 改名：名字撞上已有分类就是合并（笔记并过去，原分类消失） */
  function rename(from, to){
    var a = normName(from), b = normName(to);
    if (!get(a)) return { err: '没这个分类' };
    if (!b) return { err: '名字不能为空' };
    if (a === b) return { ok: true, moved: 0, merged: false };
    var merged = !!get(b), moved = count(a);
    /* 先把笔记搬过去：批量失败就整个别动，分类表也保持原样（v3.53.3） */
    if (moved) {
      var res = App.Store.batch(function(arr){
        arr.forEach(function(it){ if (it.type === a) it.type = b; });
        return arr;
      });
      if (res && res.ok === false) return { err: '改笔记失败：' + (res.error || '未知错误') };
    }
    if (merged) {
      var src = get(a);
      var dst = get(b);
      if (!dst.c) dst.c = src.c;
      T.list = T.list.filter(function(x){ return x.n !== a; });
    } else {
      get(a).n = b;
    }
    if (T.def === a) T.def = b;
    if (T.inbox === a) T.inbox = b;
    save();
    notify();
    return { ok: true, moved: moved, merged: merged, n: b };
  }

  function remove(n){
    var a = normName(n);
    if (!get(a)) return { err: '没这个分类' };
    if (T.list.length <= 1) return { err: '至少留一个分类' };
    var moved = count(a);
    var left = T.list.filter(function(x){ return x.n !== a; });
    var to = (T.def !== a) ? T.def : left[0].n;
    if (moved) {
      var res = App.Store.batch(function(arr){
        arr.forEach(function(it){ if (it.type === a) it.type = to; });
        return arr;
      });
      if (res && res.ok === false) return { err: '改笔记失败：' + (res.error || '未知错误') };
    }
    T.list = left;
    if (T.def === a) T.def = to;
    if (T.inbox === a) T.inbox = '';
    if (a === THEME) dropThemeMark();
    save();
    notify();
    return { ok: true, moved: moved, to: to };
  }

  function setDef(n){
    var a = normName(n);
    if (!get(a)) return { err: '没这个分类' };
    T.def = a;
    save(); notify();
    return { ok: true };
  }

  /* 顺序就是首页筛选行的顺序；dir = -1 往前、+1 往后 */
  function move(n, dir){
    var a = normName(n);
    var i = -1;
    for (var k = 0; k < T.list.length; k++) if (T.list[k].n === a) i = k;
    if (i < 0) return { err: '没这个分类' };
    var j = i + (dir < 0 ? -1 : 1);
    if (j < 0 || j >= T.list.length) return { err: '' };
    var tmp = T.list[i]; T.list[i] = T.list[j]; T.list[j] = tmp;
    save(); notify();
    return { ok: true };
  }

  /* 拖动排序后按名字数组重排（没提到的留在末尾，别丢） */
  function reorder(order){
    var by = {}, out = [], used = {};
    T.list.forEach(function(x){ by[x.n] = x; });
    (order || []).forEach(function(n){
      var k = normName(n);
      if (by[k] && !used[k]) { out.push(by[k]); used[k] = 1; }
    });
    T.list.forEach(function(x){ if (!used[x.n]) out.push(x); });   // 没提到的留在末尾，别丢
    T.list = out;
    save(); notify();
    return { ok: true };
  }

  /* 转发收件箱：传空就是关掉 */
  function setInbox(n){
    if (!n) { T.inbox = ''; save(); notify(); return { ok: true, n: '' }; }
    var a = normName(n);
    if (!get(a)) {
      var r = add(a, '#ff9ec4');
      if (r.err) return r;
    }
    T.inbox = a;
    save(); notify();
    return { ok: true, n: a };
  }

  App.Types = {
    init: init, save: save,
    list: list, names: names, get: get, has: has, color: color,
    def: def, inbox: inbox, count: count, unknown: unknown, palette: palette,
    add: add, setColor: setColor, rename: rename, remove: remove,
    setDef: setDef, setInbox: setInbox, move: move, reorder: reorder
  };
})(window.App = window.App || {});
