/* BanNote · 09-index —— 内存索引（纯计算：不认 DOM、不碰磁盘、不认识别的模块）
   为什么要有：100 条时「全库扫一遍」免费，几千条时每次渲染都扫就会卡。
   这里只维护几张表，增删改只动那一条：
     byId    id → 笔记            Store.get() 不用再线性找
     tagN    tag → 条数           抽屉/筛选行的标签统计
     tagIds  tag → { id:1 }       按标签取候选（以后筛选走它）
     back    id → { 引用者id:1 }  正文里 [[标题|id]] 的反向链接
     hay     id → 小写正文        搜索用：text + 标签 + 链接，只算一次
     big     bigram → {id:1}      搜索倒排：候选集，再交给精确 match 复核
   搜索索引只给「有把握」的判断：`#标签`、单字这类查询返回 null，
   调用方老老实实全量扫（几千条也就几毫秒）。候选集一定是真命中的超集，
   所以「先用索引缩候选、再用 match 精确过一遍」不会漏也不会多。

   每条笔记的标签和出链另存一份快照（snap），所以外面直接改对象字段、
   再调一次 add(it) 也能正确换掉旧值 —— 这是给「就地改 + changed()」那些写法兜底的。

   出口：App.Index.{create, RE}
   RE 是双链的唯一正版（27-link 也用它），别在别处再写一份。 */
(function(App){
  'use strict';

  var RE = /\[\[([^\]|\n]{1,40})\|([a-z0-9]{2,24})\]\]/g;

  function hasAny(o){ for (var k in o) return true; return false; }
  function keysOf(o){ var out = [], k; for (k in o) out.push(k); return out; }

  /* 一整个 hay 的相邻两字对（去重）。
     空格两边的字对永远用不上：查询词是按空白切开的，内部不含空格。 */
  function gramsOf(s){
    var out = [], seen = Object.create(null), i, g;
    for (i = 0; i + 1 < s.length; i++){
      if (s.charCodeAt(i) === 32 || s.charCodeAt(i + 1) === 32) continue;
      g = s.substr(i, 2);
      if (seen[g]) continue;
      seen[g] = 1; out.push(g);
    }
    return out;
  }

  function create(){
    var byId = Object.create(null),
        tagN = Object.create(null),
        tagIds = Object.create(null),
        back = Object.create(null),
        snap = Object.create(null),
        hay = Object.create(null),   // id → 小写正文（搜索缓存）
        big = Object.create(null),   // bigram → { id:1 }
        bigN = Object.create(null),  // bigram → 命中条数（求最短候选用）
        n = 0;                       // 条数：别每次去数 byId

    /* 一条正文里的出链 id（可以重复，去重在下面做） */
    function linksOf(text){
      var out = [], s = String(text || ''), m;
      RE.lastIndex = 0;
      while ((m = RE.exec(s))) out.push(m[2]);
      return out;
    }

    /* ---------- 搜索索引 ---------- */
    function hayText(it){
      var tags = Array.isArray(it.tags) ? it.tags : [];
      var links = Array.isArray(it.links) ? it.links : [];
      return (String(it.text == null ? '' : it.text) + ' ' + tags.join(' ') + ' ' + links.join(' ')).toLowerCase();
    }
    function addBig(id){
      var gs = gramsOf(hay[id] || '');
      for (var i = 0; i < gs.length; i++){
        var g = gs[i];
        var box = big[g] || (big[g] = Object.create(null));
        if (!box[id]) { box[id] = 1; bigN[g] = (bigN[g] || 0) + 1; }
      }
    }
    /* 用缓存的 hay 重新切一遍再摘，省下每条的 bigram 数组（几千条能省好几 MB） */
    function dropBig(id){
      var h = hay[id];
      if (h == null) return;
      var gs = gramsOf(h);
      for (var i = 0; i < gs.length; i++){
        var g = gs[i], box = big[g];
        if (box && box[id]) {
          delete box[id];
          var c = (bigN[g] || 1) - 1;
          if (c <= 0) { delete big[g]; delete bigN[g]; }
          else bigN[g] = c;
        }
      }
      delete hay[id];
    }

    function drop(id){
      var s = snap[id];
      dropBig(id);
      if (!s) { delete byId[id]; return; }
      for (var i = 0; i < s.t.length; i++){
        var k = s.t[i];
        if (tagIds[k]) delete tagIds[k][id];
        if (tagN[k]) { tagN[k]--; if (tagN[k] <= 0) { delete tagN[k]; delete tagIds[k]; } }
      }
      for (var j = 0; j < s.l.length; j++){
        var b = back[s.l[j]];
        if (b) { delete b[id]; if (!hasAny(b)) delete back[s.l[j]]; }
      }
      delete byId[id]; delete snap[id];
    }

    function add(it){
      if (!it || !it.id) return;
      var id = it.id;
      if (!byId[id]) n++;
      drop(id);
      byId[id] = it;
      hay[id] = hayText(it);
      addBig(id);

      var tags = Array.isArray(it.tags) ? it.tags : [];
      var ls = linksOf(it.text);
      snap[id] = { t: tags.slice(), l: ls };

      var seen = Object.create(null);
      for (var i = 0; i < tags.length; i++){
        var k = tags[i];
        if (seen[k]) continue;            // 同一条里重复的标签只算一次
        seen[k] = 1;
        tagN[k] = (tagN[k] || 0) + 1;
        var box = tagIds[k] || (tagIds[k] = Object.create(null));
        box[id] = 1;
      }
      for (var j = 0; j < ls.length; j++){
        var b = back[ls[j]] || (back[ls[j]] = Object.create(null));
        b[id] = 1;
      }
    }

    function del(id){ if (!id) return; if (byId[id] || snap[id]) n--; drop(id); }

    function reset(list){
      byId = Object.create(null); tagN = Object.create(null);
      tagIds = Object.create(null); back = Object.create(null);
      snap = Object.create(null);
      hay = Object.create(null); big = Object.create(null); bigN = Object.create(null);
      n = 0;
      list = list || [];
      for (var i = 0; i < list.length; i++) add(list[i]);
    }

    function keys(o){ var out = [], k; for (k in o) out.push(k); return out; }

    /* ---------- 搜索：只给候选，最终结论仍由调用方的精确 match 下 ----------
       返回 id 数组 = 候选（真命中的超集）；返回 null = 这查询不适合走索引。 */
    function search(q){
      q = String(q == null ? '' : q).trim().toLowerCase();
      if (!q) return null;
      var words = q.split(/\s+/);
      var out = null;
      for (var wi = 0; wi < words.length; wi++){
        var w = words[wi];
        if (!w) continue;
        if (w.charAt(0) === '#' || w.length < 2) return null;   // 标签规则 / 单字：交给全量
        var take = Math.min(w.length - 1, 6), lists = [], best = null, bestN = 0, i, g, c;
        for (i = 0; i < take; i++){
          g = w.substr(i, 2);
          var box = big[g];
          if (!box) return [];                                  // 没有任何一条含这个字对
          lists.push(box);
          c = bigN[g] || 0;
          if (!best || c < bestN) { best = box; bestN = c; }
        }
        var ids = keys(best), pass = Object.create(null), m = 0;
        for (i = 0; i < ids.length; i++){
          var id = ids[i], ok = true;
          for (var j = 0; j < lists.length; j++){
            if (!lists[j][id]) { ok = false; break; }
          }
          if (ok) { pass[id] = 1; m++; }
        }
        if (!m) return [];
        if (!out) { out = pass; continue; }
        var merged = Object.create(null), any = 0;
        for (var k in out) if (pass[k]) { merged[k] = 1; any++; }
        if (!any) return [];
        out = merged;
      }
      return out ? keys(out) : null;
    }

    function hayOf(id){
      var h = hay[id];
      if (h != null) return h;
      var it = byId[id];
      return it ? hayText(it) : null;
    }

    return {
      reset: reset, add: add, del: del,
      get: function(id){ return byId[id] || null; },
      size: function(){ return n; },
      hay: hayOf,
      search: search,
      tagCounts: function(){ return tagN; },
      idsOfTag: function(t){ return tagIds[t] ? keys(tagIds[t]) : []; },
      backIds: function(id){ return back[id] ? keys(back[id]) : []; },
      linksOf: function(id){ return snap[id] ? snap[id].l.slice() : []; }
    };
  }

  App.Index = { create: create, RE: RE };
})(window.App = window.App || {});
