/* BanNote · 33-multiselect —— 多选批量处理
   「选中了谁」只存在这个模块里；改数据一律走 Store，AI 交给 App.Manage。
   界面：顶部换成「已选中 N 条 · 全选 · 取消 · 删除」，底部浮出四个动作。
   出口：App.Multi.{init,start,exit,toggle,on,has,ids,count,selectAll,openTag,closeTag,openType,closeType}
   测试用纯函数：_normTags */
(function(App){
  'use strict';
  var S = App.State;
  var $ = App.$, esc = App.esc, toast = App.toast;
  var tagPath = App.Tags.path;

  var active = false;
  var sel = {};                 // id -> 1

  function on(){ return active; }
  function has(id){ return !!sel[id]; }
  function count(){ return Object.keys(sel).length; }
  function ids(){
    var out = [], k;
    for (k in sel) if (sel[k] && App.Store.get(k)) out.push(k);
    return out;
  }

  /* ---------- 界面状态 ---------- */
  function paint(){
    document.documentElement.classList.toggle('ms', active);
    if (!active) return;
    var n = count();
    $('msCount').textContent = '已选中 ' + n + ' 条';
    var vis = App.List.visible(), all = vis.length > 0, i;
    for (i = 0; i < vis.length; i++) if (!sel[vis[i]]) { all = false; break; }
    $('msAll').textContent = all ? '取消全选' : '全选';
    var del = $('msDel');
    del.style.opacity = n ? '1' : '.35';
    del.style.pointerEvents = n ? 'auto' : 'none';
  }

  /* 只改卡片选中态，不重画列表，滚动位置不动（DOM 归列表管） */
  function paintCards(){
    App.List.markSelected(function(id){ return !!sel[id]; });
  }

  function start(id){
    if (!active) { sel = {}; active = true; }
    if (id) sel[id] = 1;
    try { App.Menu.close(); } catch(e) {}
    if ($('drawer') && $('drawer').className.indexOf('on') >= 0) App.Drawer.close();
    if ($('searchwrap') && $('searchwrap').className === 'on') $('searchwrap').className = '';
    paint();
    paintCards();
  }

  function exit(){
    active = false;
    sel = {};
    document.documentElement.classList.remove('ms');
    closeTag();
    closeType();
    if ($('msconfirm')) $('msconfirm').className = '';
    paintCards();
  }

  function toggle(id){
    if (!id) return;
    if (sel[id]) delete sel[id]; else sel[id] = 1;
    paintCards();
    paint();
  }

  function selectAll(){
    var vis = App.List.visible(), all = true, i;
    for (i = 0; i < vis.length; i++) if (!sel[vis[i]]) { all = false; break; }
    vis.forEach(function(id){ if (all) delete sel[id]; else sel[id] = 1; });
    paintCards();
    paint();
  }

  /* ---------- 加标签 ---------- */
  function _normTags(list){
    var out = [];
    (list || []).forEach(function(t){
      t = String(t || '').replace(/[#＃]/g, '').trim();
      if (!t) return;
      var p = tagPath(t);
      if (p && out.indexOf(p) < 0) out.push(p);
    });
    return out;
  }

  function addTags(list){
    var tags = _normTags(list);
    if (!tags.length) { toast('没认出标签'); return 0; }
    var want = ids();
    if (!want.length) return 0;
    var set = {}, hit = 0, now = Date.now();
    want.forEach(function(id){ set[id] = 1; });
    var res = App.Store.batch(function(items){
      items.forEach(function(it){
        if (!set[it.id]) return;
        var t = it.tags || (it.tags = []);
        tags.forEach(function(x){ if (t.indexOf(x) < 0) { t.push(x); hit++; } });
        if (hit) it.mt = now;
      });
      return items;
    });
    if (res && res.ok === false) { toast('没改成：' + (res.error || '未知错误')); return -1; }
    return hit;
  }

  function openTag(){
    var list = App.Tags.list(), sug = $('mstagSug');
    sug.innerHTML = list.length
      ? list.slice(0, 14).map(function(x){
          return '<span class="chip" data-mt="' + esc(x.t) + '">' + App.Tags.html(x.t) +
            ' <span class="sl">' + x.n + '</span></span>';
        }).join('')
      : '<span class="mtempty">还没有标签，直接在上面写一个</span>';
    $('mstagIn').value = '';
    $('mstag').className = 'on';
    $('mstag').scrollTop = 0;
    setTimeout(function(){ try { $('mstagIn').focus(); } catch(e) {} }, 60);
  }

  function closeTag(){ if ($('mstag')) $('mstag').className = ''; }

  function tagApply(){
    var raw = $('mstagIn').value;
    var n = addTags(raw.split(/[\s,，、;；]+/));
    if (n <= 0) return;
    toast(n > 1 ? '加了 ' + n + ' 个标签' : '加好了');
    closeTag();
    exit();
  }

  function tagQuick(t){
    var n = addTags([t]);
    if (n < 0) return;
    if (!n) { toast('已经有了'); return; }
    toast('都加上了 #' + t);
    closeTag();
    exit();
  }

  /* ---------- 移动笔记本 ---------- */
  function openType(){
    var list = App.Types.list();
    $('mstypeList').innerHTML = list.map(function(x){
      return '<div class="msit" data-typ="' + esc(x.n) + '"><i style="background:' + x.c + '"></i>' +
        '<span class="grow">' + esc(x.n) + '</span><span class="mtdim">' + App.Types.count(x.n) + '</span></div>';
    }).join('');
    $('mstype').className = 'on';
  }

  function closeType(){ if ($('mstype')) $('mstype').className = ''; }

  function moveTo(name){
    var want = ids();
    if (!want.length || !name) return 0;
    var set = {}, now = Date.now(), hit = 0;
    want.forEach(function(id){ set[id] = 1; });
    var res = App.Store.batch(function(items){
      items.forEach(function(it){
        if (!set[it.id]) return;
        it.type = name;
        it.mt = now;
        hit++;
      });
      return items;
    });
    if (res && res.ok === false) { toast('没改成：' + (res.error || '未知错误')); return -1; }
    return hit;
  }

  /* ---------- 复制 / AI / 删除 ---------- */
  function copyAll(){
    var arr = ids().map(function(id){ return App.Store.get(id); })
      .filter(Boolean).sort(function(a, b){ return a.ts - b.ts; });
    if (!arr.length) return 0;
    var txt = arr.map(function(it){
      var t = String(it.text || '').trim();
      var tg = (it.tags || []).map(function(x){ return '#' + x; }).join(' ');
      return (t || '（只有图）') + (tg ? '\n' + tg : '');
    }).join('\n\n');
    XB.copy(txt);
    toast('复制了 ' + arr.length + ' 条');
    exit();
    return arr.length;
  }

  function toAI(){
    var want = ids();
    if (!want.length) return;
    exit();
    App.Manage.openWith(want);
  }

  function askDelete(){
    var n = count();
    if (!n) return;
    $('msConfirmText').textContent = '删掉选中的 ' + n + ' 条笔记？删了就没了';
    $('msconfirm').className = 'on';
  }

  function doDelete(){
    var want = ids();
    if ($('msconfirm')) $('msconfirm').className = '';
    if (!want.length) return 0;
    App.Store.removeMany(want);
    exit();
    toast('删了 ' + want.length + ' 条');
    return want.length;
  }

  /* ---------- 装配 ---------- */
  function init(){
    /* 列表只开三个钩子，多选从这儿插手；列表本身不认识多选 */
    App.List.use({
      decorate: function(it){ return (active && sel[it.id]) ? 'sel' : ''; },
      tap: function(id){ if (!active) return false; toggle(id); return true; },
      press: function(){ return active; }
    });

    $('msAll').onclick = selectAll;
    $('msCancel').onclick = exit;
    $('msDel').onclick = askDelete;

    $('msAct').onclick = function(ev){
      var d = ev.target.closest ? ev.target.closest('[data-ms]') : null;
      if (!d) return;
      if (!count()) { toast('先选几条'); return; }
      var k = d.getAttribute('data-ms');
      if (k === 'tag') openTag();
      else if (k === 'type') openType();
      else if (k === 'copy') copyAll();
      else if (k === 'ai') toAI();
    };

    $('mstagOk').onclick = tagApply;
    $('mstagIn').onkeydown = function(ev){
      if (ev.key === 'Enter') { ev.preventDefault(); tagApply(); }
    };
    $('mstagSug').onclick = function(ev){
      var c = ev.target.closest ? ev.target.closest('[data-mt]') : null;
      if (c) tagQuick(c.getAttribute('data-mt'));
    };
    $('mstag').querySelector('.mtmask').onclick = closeTag;

    $('mstypeList').onclick = function(ev){
      var it = ev.target.closest ? ev.target.closest('[data-typ]') : null;
      if (!it) return;
      var name = it.getAttribute('data-typ');
      var n = moveTo(name);
      closeType();
      if (n < 0) return;
      if (n) { toast('搬到「' + name + '」了'); exit(); }
    };
    $('mstype').querySelector('.mask').onclick = closeType;

    $('msNo').onclick = function(){ $('msconfirm').className = ''; };
    $('msYes').onclick = doDelete;
    $('msconfirm').querySelector('.mask').onclick = function(){ $('msconfirm').className = ''; };

    /* 笔记被删掉之后，选中集合跟着变干净 */
    App.Store.onChange(function(){
      if (!active) return;
      var alive = {};
      S.items.forEach(function(it){ if (sel[it.id]) alive[it.id] = 1; });
      sel = alive;
      paint();
    });
  }

  App.Multi = {
    init: init, start: start, exit: exit, toggle: toggle,
    on: on, has: has, ids: ids, count: count, selectAll: selectAll,
    openTag: openTag, closeTag: closeTag, openType: openType, closeType: closeType,
    addTags: addTags, moveTo: moveTo, copyAll: copyAll, toAI: toAI,
    askDelete: askDelete, doDelete: doDelete,
    _normTags: _normTags
  };
})(window.App = window.App || {});
