/* BanNote · 70-drawer —— 抽屉：统计、标签树、随机看一条
   抽屉自己不存数据，置顶标签走 Store.writeJson('meta.json')。 */
(function(App){
  'use strict';
  var S = App.State;
  var $ = App.$, esc = App.esc, toast = App.toast;
  var dayKey = App.dayKey, dayLabel = App.dayLabel, hhmm = App.hhmm;
  var tagHtml = App.Tags.html, tagList = App.Tags.list, bindLong = App.bindLong;
  function openDrawer(){
    renderDrawer();
    $('drawer').className = 'on';
    /* 每次拉开都从头看：上次滚到标签树中间，再拉出来还停在那儿很别扭。
       注意顺序——抽屉平时是 display:none，必须先显示出来设 scrollTop 才有用。 */
    var sc = $('drawer').querySelector ? $('drawer').querySelector('.dscroll') : null;
    if (sc) {
      sc.scrollTop = 0;
      /* 有些 ROM 会在下一帧把旧位置恢复回来，再压一次 */
      if (window.requestAnimationFrame) window.requestAnimationFrame(function(){ sc.scrollTop = 0; });
    }
  }

  function closeDrawer(){ $('drawer').className = ''; }

  function renderMe(){
    var p = App.Profile.get();
    var n = $('dName');
    if (!n) return;
    n.textContent = p.name || '完善信息';
    n.className = 'mename' + (p.name ? '' : ' noName');
  }

  function renderDrawer(){
    renderMe();
    var tagSet = {}, daySet = {};
    S.items.forEach(function(o){
      (o.tags||[]).forEach(function(t){ tagSet[t] = 1; });
      daySet[dayKey(o.ts)] = 1;
    });
    try { if (App.Feed) App.Feed.badge(); } catch(e) {}
    $('stNote').textContent = S.items.length;
    $('stTag').textContent = Object.keys(tagSet).length;
    $('stDay').textContent = Object.keys(daySet).length;

    var cnt = {};
    S.items.forEach(function(o){ var k = dayKey(o.ts); cnt[k] = (cnt[k]||0)+1; });
    var today = new Date(); today.setHours(0,0,0,0);
    var N = 91, html = '', months = [];
    /* 格子颜色跟主题走：空日子用 --field，写过的用 --acc-rgb 的不同透明度 */
    for (var i = N-1; i >= 0; i--) {
      var d = new Date(today.getTime() - i*86400000);
      var n = cnt[dayKey(d.getTime())] || 0;
      /* 颜色全交给 CSS（--cell / --acc-rgb），这里只说写了多少 */
      var cls = n === 0 ? '' : (n <= 2 ? 'c1' : (n <= 5 ? 'c2' : 'c3'));
      html += '<i class="' + cls + '"></i>';
      if (i === N-1 || i === 45 || i === 0) months.push((d.getMonth()+1) + '月');
    }
    $('dgrid').innerHTML = html;
    var ms = $('dmonths').children;
    for (var j = 0; j < 3; j++) ms[j].textContent = months[j] || '';

    var tl = tagList();
    var nodes = {}, roots = [];
    tl.forEach(function(x){ nodes[x.t] = { t: x.t, n: x.n, kids: [] }; });
    tl.forEach(function(x){
      var seg = x.t.split('/'), p = '';
      for (var i = seg.length - 1; i > 0; i--) {
        var cand = seg.slice(0, i).join('/');
        if (nodes[cand]) { p = cand; break; }
      }
      if (p) nodes[p].kids.push(nodes[x.t]); else roots.push(nodes[x.t]);
    });
    var expanded = S.meta.expanded || [];

    var html = '';
    (function walk(list, depth){
      list.forEach(function(nd){
        var isExp = expanded.indexOf(nd.t) >= 0;
        var kids = nd.kids.length;
        var pin = S.meta.pinned.indexOf(nd.t) >= 0;
        var car = kids
          ? '<span class="carrot' + (isExp ? ' open' : '') + '" data-has="1">' + (isExp ? '\u25BE' : '\u25B8') + '</span>'
          : '<span class="carrot none"></span>';
        html += '<div class="dtag' + (depth > 0 ? ' sub' : '') + '" data-dt="' + esc(nd.t) + '">' +
          car + '<span class="dname">' + tagHtml(nd.t) + '</span>' +
          (pin ? '<span class="pinmark2">顶</span>' : '') +
          '<span class="n">' + nd.n + '</span>' +
          '<span class="dots" data-dots="1">\u22EF</span></div>';
        if (kids && isExp) walk(nd.kids, depth + 1);
      });
    })(roots, 0);

    $('dTagCount').textContent = tl.length ? tl.length + ' 个' : '';
    $('dtags').innerHTML = html || '<div class="demit">还没有标签</div>';

    var pins = S.meta.pinned.filter(function(t){ return nodes[t]; });
    S.meta.pinned = pins;
    $('dsecPin').style.display = pins.length ? 'flex' : 'none';
    $('dpinned').innerHTML = pins.map(function(t){
      return '<div class="dtag" data-dt="' + esc(t) + '">' +
        '<span class="carrot none"></span><span class="dname">' + tagHtml(t) + '</span>' +
        '<span class="n">' + nodes[t].n + '</span>' +
        '<span class="dots" data-dots="1">\u22EF</span></div>';
    }).join('');
  }

  /* ---------- 标签：展开 / 置顶 / 重命名 / 删除 ---------- */
  function saveMeta(){ App.Store.writeJson('meta.json', S.meta); }

  function tagHasKids(t){
    var list = App.Tags.list();
    for (var i = 0; i < list.length; i++) {
      if (list[i].t !== t && list[i].t.indexOf(t + '/') === 0) return true;
    }
    return false;
  }
  function tagNoteCount(t){
    var n = 0;
    S.items.forEach(function(it){
      if ((it.tags || []).some(function(x){ return x === t || x.indexOf(t + '/') === 0; })) n++;
    });
    return n;
  }

  function toggleExpand(t){
    if (!S.meta.expanded) S.meta.expanded = [];
    var i = S.meta.expanded.indexOf(t);
    if (i >= 0) S.meta.expanded.splice(i, 1); else S.meta.expanded.push(t);
    saveMeta();
    renderDrawer();
  }

  var menuTag = '', delArm = false;
  function openTagMenu(t, el){
    menuTag = t; delArm = false;
    $('tmTitle').textContent = '#' + t + ' · ' + tagNoteCount(t) + ' 条';
    $('tmPin').textContent = S.meta.pinned.indexOf(t) >= 0 ? '取消置顶' : '置顶';
    $('tmDel').textContent = '删除标签';
    $('tmDel').className = 'it danger';
    $('tagmenu').className = 'on';
    if (!el || !el.getBoundingClientRect) return;
    /* 贴着三个点浮出来：默认在它左下，底边放不下就翻到上面 */
    var r = el.getBoundingClientRect();
    var box = $('tmBox');
    var w = box.offsetWidth || 130, h = box.offsetHeight || 130;
    var vw = window.innerWidth || 360, vh = window.innerHeight || 640;
    var left = Math.max(8, Math.min(vw - w - 8, r.right - w));
    var top = r.bottom + 6;
    if (top + h > vh - 8) top = Math.max(8, r.top - h - 6);
    box.style.left = left + 'px';
    box.style.top = top + 'px';
  }
  function closeTagMenu(){ $('tagmenu').className = ''; delArm = false; }

  function removeTag(t){
    var n = 0;
    var res = App.Store.batch(function(items){
      var next = items.slice();
      next.forEach(function(it){
        var before = (it.tags || []).length;
        it.tags = (it.tags || []).filter(function(x){ return x !== t && x.indexOf(t + '/') !== 0; });
        if (it.tags.length !== before) { it.mt = Date.now(); n++; }
      });
      return next;
    });
    if (res && res.ok === false) { toast('没改成：' + (res.error || '未知错误')); return; }
    var keep = function(x){ return x !== t && x.indexOf(t + '/') !== 0; };
    S.meta.pinned = (S.meta.pinned || []).filter(keep);
    S.meta.expanded = (S.meta.expanded || []).filter(keep);
    saveMeta();
    renderDrawer();
    toast(n ? '从 ' + n + ' 条笔记上摘掉了 #' + t : '没有笔记带这个标签了');
  }

  var askTag = '';
  function openAsk(t){
    askTag = t;
    $('taTitle').textContent = '重命名 #' + t;
    $('taInput').value = t;
    $('taHint').textContent = tagHasKids(t) ? '下面的子标签会跟着改前缀' : '';
    $('tagask').className = 'on';
    setTimeout(function(){ try { $('taInput').focus(); $('taInput').select(); } catch(e) {} }, 60);
  }
  function closeAsk(){ $('tagask').className = ''; $('taInput').value = ''; }

  function doRename(){
    var ot = askTag;
    var nt = App.Tags.path($('taInput').value);
    if (!nt) { toast('标签名不能为空'); return; }
    if (nt === ot) { closeAsk(); return; }
    var merged = App.Tags.list().some(function(x){ return x.t === nt; });
    var n = 0;
    var res = App.Store.batch(function(items){
      var next = items.slice();
      next.forEach(function(it){
        var ch = false;
        it.tags = (it.tags || []).map(function(x){
          if (x === ot || x.indexOf(ot + '/') === 0) { ch = true; return nt + x.slice(ot.length); }
          return x;
        }).filter(function(x, i, a){ return a.indexOf(x) === i; });
        if (ch) { it.mt = Date.now(); n++; }
      });
      return next;
    });
    if (res && res.ok === false) { toast('没改成：' + (res.error || '未知错误')); return; }
    var mapPath = function(x){ return (x === ot || x.indexOf(ot + '/') === 0) ? nt + x.slice(ot.length) : x; };
    var uniq = function(x, i, a){ return a.indexOf(x) === i; };
    S.meta.pinned = (S.meta.pinned || []).map(mapPath).filter(uniq);
    S.meta.expanded = (S.meta.expanded || []).map(mapPath).filter(uniq);
    saveMeta();
    closeAsk();
    renderDrawer();
    toast(merged ? '并到 #' + nt + ' 了（' + n + ' 条）' : '改成 #' + nt + ' 了（' + n + ' 条）');
  }

  /* 标签行点击：⋯ 开菜单，箭头展开，其余 = 筛选 */
  function onTagClick(ev){
    var el = ev.target.closest ? ev.target.closest('[data-dt]') : null;
    if (!el) return;
    var t = el.getAttribute('data-dt');
    var dots = ev.target.closest ? ev.target.closest('.dots') : null;
    if (dots) { openTagMenu(t, dots); return; }
    var car = ev.target.closest ? ev.target.closest('.carrot') : null;
    if (car && car.getAttribute('data-has') === '1') { toggleExpand(t); return; }
    pickTag(t);
  }

  function pickTag(t){
    App.List.filterByTag(t);
    closeDrawer(); App.List.scrollTop();
  }

  function togglePin(t){
    var i = S.meta.pinned.indexOf(t);
    if (i >= 0) { S.meta.pinned.splice(i, 1); toast('取消置顶'); }
    else { S.meta.pinned.unshift(t); toast('已置顶'); }
    App.Store.writeJson('meta.json', S.meta);
    renderDrawer();
  }

  function pickRandom(skipToday){
    var pool = S.items.slice();
    if (skipToday) {
      var tk = dayKey(Date.now());
      var f = pool.filter(function(o){ return dayKey(o.ts) !== tk; });
      if (f.length) pool = f;
    }
    if (!pool.length) return null;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  var peekId = '';   // 「随机漫游」正亮着哪一条；定位到笔记要用

  function showPeek(it){
    if (!it) { toast('箱子里还没东西'); return; }
    peekId = it.id;
    $('pkMeta').textContent = dayLabel(it.ts) + ' ' + hhmm(it.ts) + ' · ' + it.type +
      (it.tags.length ? '   ' + it.tags.map(function(t){ return '#' + t; }).join(' ') : '');
    $('pkText').textContent = it.text || '（只有图）';
    $('peek').className = 'on';
  }

  // 置顶标签：全 App 只有这一处读 meta.json
  function loadMeta(){
    var m = App.Store.readJson('meta.json', null);
    S.meta = (m && typeof m === 'object') ? m : {};
    if (!Array.isArray(S.meta.pinned)) S.meta.pinned = [];
    if (!Array.isArray(S.meta.expanded)) S.meta.expanded = [];
  }

  /* 随机揭一条：从外面（长按图标快捷方式）调 */
  function randomPeek(){ showPeek(pickRandom(false)); }

  function init(){
    loadMeta();
    $('menuBtn').onclick = openDrawer;
    $('dMe').onclick = function(){ App.Profile.open(); };
    $('dSet').onclick = function(ev){ ev.stopPropagation(); App.Settings.open(); };
    $('dtags').onclick = onTagClick;
    $('dpinned').onclick = onTagClick;
    $('tagmenu').onclick = function(ev){
      var tg = ev.target;
      if (tg && tg.className === 'tmask') { closeTagMenu(); return; }
      var it = tg && tg.closest ? tg.closest('[data-ta]') : null;
      if (!it) return;
      var a = it.getAttribute('data-ta');
      if (a === 'pin') { togglePin(menuTag); closeTagMenu(); return; }
      if (a === 'ren') { var t0 = menuTag; closeTagMenu(); openAsk(t0); return; }
      if (a === 'del') {
        if (!delArm) {
          delArm = true;
          $('tmDel').textContent = '真的删？要从 ' + tagNoteCount(menuTag) + ' 条笔记上摘掉';
          return;
        }
        var t1 = menuTag;
        closeTagMenu();
        removeTag(t1);
      }
    };
    $('tagask').onclick = function(ev){
      var it = ev.target.closest ? ev.target.closest('#taCancel,#taOk') : null;
      if (it) { if (it.id === 'taOk') doRename(); else closeAsk(); return; }
      if (ev.target.className === 'mask') closeAsk();
    };
    $('taInput').onkeydown = function(ev){ if (ev.key === 'Enter') { ev.preventDefault(); doRename(); } };
    $('drawer').querySelector('.dmask').onclick = closeDrawer;
    Array.prototype.forEach.call(document.querySelectorAll('.ditem'), function(el){
      el.onclick = function(){
        var act = el.getAttribute('data-act');
        if (act === 'all') {
          App.List.reset(); closeDrawer(); App.List.render(); App.List.scrollTop();
        } else if (act === 'feed') {
          closeDrawer(); App.Feed.open();
        } else if (act === 'walk') {
          closeDrawer(); showPeek(pickRandom(false));
        } else if (act === 'types') {
          App.TypesView.open();
        } else if (act === 'ai') {
          App.AI.open();
        } else if (act === 'ins') {
          App.Insight.open();
        } else if (act === 'stl') {
          App.Settle.open();
        } else if (act === 'mg') {
          App.Manage.open();
        } else if (act === 'pm') {
          closeDrawer(); App.NoteAI.openManage();
        }
      };
    });
    $('peek').querySelector('.mask').onclick = function(){ $('peek').className = ''; };
    $('pkClose').onclick = function(){ $('peek').className = ''; };
    $('pkNext').onclick = function(){ showPeek(pickRandom(false)); };
    /* 定位到笔记：关掉浮层、收起抽屉，滚到那张卡片并高亮一会儿 */
    $('pkGo').onclick = function(){
      var id = peekId;
      $('peek').className = '';
      if (!id) return;
      closeDrawer();
      if (App.List && !App.List.focus(id)) toast('这条被筛掉了，先清一下筛选');
    };
  }
  function openFromEdge(){ openDrawer(); }

  App.Drawer = { init: init, open: openFromEdge, close: closeDrawer, render: renderDrawer,
    showPeek: showPeek, reloadMeta: loadMeta, random: randomPeek,
    _tag: { open: openTagMenu, remove: removeTag, ask: openAsk, rename: doRename,
      closeMenu: closeTagMenu, closeAsk: closeAsk,
      count: tagNoteCount, hasKids: tagHasKids, expand: toggleExpand } };
})(window.App = window.App || {});
