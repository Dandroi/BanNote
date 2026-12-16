/* BanNote · 20-tags —— 标签路径与统计（纯函数，不碰 DOM）
   标签是「a/b/c」形式的完整路径，父级只是前缀关系；点父级筛选连子级一起命中。 */
(function(App){
  'use strict';
  var S = App.State;
  var esc = App.esc;
  function tagPath(t){ return String(t||'').trim().replace(/^#+/, '').replace(/\s*\/\s*/g, '/').replace(/\/+$/,''); }

  function tagList(){
    /* 有索引就用索引的计数（增量维护），没有就现数（单独测这个模块时） */
    var c = (App.Store && App.Store.tagCounts) ? App.Store.tagCounts() : countTags();
    return Object.keys(c).map(function(t){ return {t:t, n:c[t]}; })
      .sort(function(a,b){ return b.n - a.n || a.t.localeCompare(b.t); });
  }
  function countTags(){
    var c = {};
    S.items.forEach(function(it){ (it.tags||[]).forEach(function(t){ c[t] = (c[t]||0)+1; }); });
    return c;
  }

  function hasTag(it, path){
    return (it.tags||[]).some(function(t){
      return t === path || t.indexOf(path + '/') === 0;
    });
  }

  function tagHtml(t){
    var i = t.lastIndexOf('/');
    if (i < 0) return '#' + esc(t);
    return '<span class="sl">#' + esc(t.slice(0, i+1)) + '</span>' + esc(t.slice(i+1));
  }

  App.Tags = { path: tagPath, list: tagList, has: hasTag, html: tagHtml };
})(window.App = window.App || {});
