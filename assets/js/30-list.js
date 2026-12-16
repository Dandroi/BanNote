/* BanNote · 30-list —— 主列表：筛选、渲染、卡片交互
   只有这个模块管 q / fType / fTags 三个筛选条件。别的模块要筛选：List.filterByTag / List.reset。

   渲染两种：
     render()      整表（首次、换筛选/搜索、批量变动）
     patch(ids)    只重建这几张卡，别的不动、滚动位置也不动（改一条笔记走这条）
   Store 的 emit 会带 {ids, full}，80-init 按这个选哪条路。 */
(function(App){
  'use strict';
  var S = App.State;
  var $ = App.$, esc = App.esc, pad = App.pad, toast = App.toast;
  var fmtDate = App.fmtDate, linkify = App.linkify;
  var tagHtml = App.Tags.html, tagList = App.Tags.list, hasTag = App.Tags.has;

  var q = '', fType = '全部', fTags = {};
  var cand = null;        // 搜索候选集（null = 不限制；只做预筛，最终仍由 match 精确判）
  var qTimer = null;
  var longPressTimer = null, longPressFired = false;
  var shownIds = [];      // 上次画出来的顺序（全是符合筛选的，不只是画出来的）
  var shownList = [];     // 同上，存对象（虚拟列表要按它取内容）
  var cardEls = {};       // id → 卡片元素（只有真的画出来的那些）
  var openSet = {};       // 展开着的笔记 id：重画之后要还原，不能一点别处就自己收起来
  var FOLD_CAP = 156;     // 标准档：6 行 × 26px（跟着 --fx 缩放，实际值用 foldCap()）
  function foldCap(){
    try { var f = App.Theme && App.Theme.fx ? App.Theme.fx() : 1; return Math.round(156 * f); }
    catch(e) { return 156; }
  }

  /* ---------- 虚拟列表 ----------
     只画屏幕附近那几条，上下各一个占位块撑住总高度，滚动条长度还是对的。
     高度先按 EST 估，画出来量到真高就记进 sizes；窗口只在滚出已画范围时才重画。
     出问题可以 App.List.mode('full') 退回整表渲染（老行为）。 */
  var MODE = 'virtual';
  var sizes = {};          // id → 量到的高度
  var EST = 176;           // 没量过的先按这个估
  var OVER = 700;          // 上下多画这么多像素，滚动时不至于露白
  var winFrom = 0, winTo = 0;
  var pre = [0], preDirty = true;

  /* 别的功能想插手卡片交互，从这里登记；列表自己不认识它们是谁。
     decorate(it) -> 额外的 class；tap(id, ev) -> 返回 true 表示这次点击我处理了；
     press(id) -> 返回 true 表示长按别弹菜单。 */
  var hooks = { decorate: null, tap: null, press: null };
  function use(h){
    h = h || {};
    if (typeof h.decorate === 'function') hooks.decorate = h.decorate;
    if (typeof h.tap === 'function') hooks.tap = h.tap;
    if (typeof h.press === 'function') hooks.press = h.press;
  }
  /* 不重画列表、只改卡片选中态（滚动位置不动） */
  function markSelected(isSel){
    var box = $('list');
    if (!box || !box.querySelectorAll) return;
    var cards = box.querySelectorAll('.card');
    for (var i = 0; i < cards.length; i++) {
      var id = cards[i].getAttribute('data-id');
      cards[i].classList.toggle('sel', !!isSel(id));
    }
  }
  /* 小写正文：优先拿索引里缓存的那份（几千条时不用每次重新拼 + 转小写） */
  function hayOf(it){
    try { var h = App.Store.hay(it.id); if (h != null) return h; } catch(e) {}
    return (it.text + ' ' + it.tags.join(' ') + ' ' + it.links.join(' ')).toLowerCase();
  }
  /* 搜索词变了 / 数据变了：重算候选。算不出来（null）就退回全量扫。 */
  function recalcCand(){
    cand = null;
    if (!q) return;
    var ids = null;
    try { ids = App.Store.searchCand(q); } catch(e) { ids = null; }
    if (!ids) return;
    var o = Object.create(null);
    for (var i = 0; i < ids.length; i++) o[ids[i]] = 1;
    cand = o;
  }
  function match(it){
    if (cand && !cand[it.id]) return false;
    if (fType !== '全部' && it.type !== fType) return false;
    for (var k in fTags) { if (fTags[k] && !hasTag(it, k)) return false; }
    if (!q) return true;
    var words = q.toLowerCase().split(/\s+/).filter(Boolean);
    var hay = hayOf(it);
    for (var i=0;i<words.length;i++){
      var w = words[i];
      if (w.charAt(0) === '#') {
        if (it.tags.join(' ').toLowerCase().indexOf(w.slice(1)) < 0) return false;
      } else if (hay.indexOf(w) < 0) return false;
    }
    return true;
  }

  function renderFilters(){
    var tr = $('typeRow');
    var names = ['全部'].concat(App.Types.names());
    /* 数据里有、分类表里没有的旧分类也摆出来，不然选了它没法取消 */
    App.Types.unknown().forEach(function(x){ if (names.indexOf(x.n) < 0) names.push(x.n); });
    if (fType !== '全部' && names.indexOf(fType) < 0) names.push(fType);
    tr.innerHTML = names.map(function(n){
      return '<span class="chip'+(n===fType?' on':'')+'" data-t="'+esc(n)+'">'+esc(n)+'</span>';
    }).join('') + '<span class="chip tyadd" data-t="＋" aria-label="管理分类">＋</span>';
    Array.prototype.forEach.call(tr.children, function(el){
      el.onclick = function(){
        var t = el.getAttribute('data-t');
        if (t === '＋') { App.TypesView.open(); return; }
        fType = t; render();
      };
    });

    // 标签行：父级在前，子级紧跟（缩一个色阶），点父级连子级一起筛
    var tl = tagList();
    var roots = tl.filter(function(x){ return x.t.indexOf('/') < 0; });
    var subs  = tl.filter(function(x){ return x.t.indexOf('/') >= 0; });
    var order = [];
    roots.forEach(function(r){
      order.push(r);
      subs.forEach(function(s){
        if (s.t.indexOf(r.t + '/') === 0 && order.indexOf(s) < 0) order.push(s);
      });
    });
    subs.forEach(function(s){ if (order.indexOf(s) < 0) order.push(s); });

    /* 选中的标签必须出现在这一行里 —— 否则从抽屉点进来以后，首页就没地方取消它 */
    var chosen = Object.keys(fTags).filter(function(k){ return fTags[k]; });
    var head = [], headSet = {};
    chosen.forEach(function(t){
      if (headSet[t]) return;
      headSet[t] = 1;
      var hit = null;
      for (var i = 0; i < tl.length; i++) if (tl[i].t === t) hit = tl[i];
      head.push(hit || { t: t, n: 0 });          // 标签已经被删干净了也留一个壳，能点掉
    });
    order = head.concat(order.filter(function(x){ return !headSet[x.t]; }));
    order = order.slice(0, 24 + head.length);

    var tg = $('tagRow');
    tg.style.display = order.length ? 'flex' : 'none';
    tg.innerHTML = order.map(function(x){
      var on = fTags[x.t];
      var sub = x.t.indexOf('/') >= 0 ? ' sub' : '';
      return '<span class="chip'+(on ? ' on' : '')+sub+'" data-g="'+esc(x.t)+'">'+tagHtml(x.t)+
        ' <span class="sl">'+x.n+'</span>'+(on ? '<b class="cx">×</b>' : '')+'</span>';
    }).join('');
    Array.prototype.forEach.call(tg.children, function(el){
      el.onclick = function(){
        var t = el.getAttribute('data-g');
        if (fTags[t]) delete fTags[t]; else fTags[t] = 1;
        render();
      };
    });
  }

  /* ---------- 渲染 ---------- */

  function sortShown(){
    return S.items.filter(match).sort(function(a, b){
      if (!!a.pin !== !!b.pin) return a.pin ? -1 : 1;
      return b.ts - a.ts;
    });
  }

  function findItem(id){
    if (App.Store && App.Store.get) return App.Store.get(id);
    for (var i = 0; i < S.items.length; i++) if (S.items[i].id === id) return S.items[i];
    return null;
  }

  /* 反向链接：有索引就查索引；单独测这个模块时退回现算 */
  function backSource(){
    if (App.Store && App.Store.backlinks) {
      return function(id){ return App.Store.backlinks(id); };
    }
    var b = {};
    S.items.forEach(function(src){
      App.Link.parse(src.text).forEach(function(l){
        var arr = b[l.id] || (b[l.id] = []);
        if (arr.indexOf(src) < 0) arr.push(src);
      });
    });
    return function(id){ return b[id] || []; };
  }

  /* 一张卡片的 HTML，字段全是现取的，所以 patch 单张重画也不会漏状态 */
  function cardHtml(it, backOf){
    var c = App.Types.color(it.type);
    var extra = hooks.decorate ? (hooks.decorate(it) || '') : '';
    var isOpen = !!openSet[it.id];
    var html = '<div class="card'+(it.pin?' pin':'')+(extra ? ' ' + esc(extra) : '')+'" data-id="'+it.id+'">';
    html += '<div class="meta"><span class="dot" style="background:'+c+'"></span>'+
      '<span class="time">'+fmtDate(it.ts)+'</span>'+
      '<span class="ty">'+esc(it.type)+'</span>'+
      (it.pin?'<span class="pinmark">已钉</span>':'')+
      '<span class="more" data-more="1">···</span></div>';
    if (it.tags && it.tags.length) {
      html += '<div class="tags">' + it.tags.map(function(t){
        return '<span class="tag" data-tag="'+esc(t)+'">'+tagHtml(t)+'</span>';
      }).join('') + '</div>';
    }
    if (it.audios && it.audios.length) {
      html += '<div class="audios">' + it.audios.map(function(a){
        var sec = Math.max(0, Math.round((a.ms||0)/1000));
        return '<div class="au" data-au="'+esc(a.p)+'"><span class="apl">▶</span>' +
          '<span class="adur">'+Math.floor(sec/60)+':'+pad(sec%60)+'</span>' +
          '<span class="abar"><i></i></span></div>';
      }).join('') + '</div>';
    }
    if (it.text) html += '<div class="text note-md '+(isOpen?'open':'fold')+'">'+App.Link.mdHtml(it.text)+'</div>';
    if (App.Rel) html += App.Rel.cardExtra(it);
    if (App.Article) {
      var ab = App.Article.badge(it);
      if (ab) html += '<div class="artline">' + ab + '</div>';
    }
    html += '<div class="expand" style="display:'+(isOpen?'block':'none')+'">'+(isOpen?'收起':'展开')+'</div>';
    if (it.imgs && it.imgs.length) {
      html += '<div class="imgs">' + it.imgs.map(function(p){
        return '<img loading="lazy" src="file://'+esc(S.baseDir)+'/'+esc(p)+'">';
      }).join('') + '</div>';
    }
    var bl = backOf(it.id);
    if (bl && bl.length) {
      html += '<div class="blinks">↩ 被 ' + bl.length + ' 条引用：' +
        bl.slice(0, 3).map(function(x){
          return '<span class="blk" data-lk="' + x.id + '">' + esc(App.Link.short(x)) + '</span>';
        }).join('') +
        (bl.length > 3 ? '<span class="blmore">+' + (bl.length - 3) + '</span>' : '') +
        '</div>';
    }
    return html + '</div>';
  }

  /* 折叠按钮：展开/收起只切 class，高度由 CSS 的 max-height 管。
     展开状态记在 openSet 里——重画（虚拟列表滚动、别处点一下触发重绘）之后照样是展开的。 */
  function expander(tx, ex){
    return function(ev){
      ev.stopPropagation();
      var card = tx.closest ? tx.closest('.card') : null;
      var id = card ? card.getAttribute('data-id') : '';
      if (tx.className.indexOf('open') >= 0) {
        if (id) delete openSet[id];
        tx.className = 'text note-md fold'; ex.textContent = '展开';
      } else {
        if (id) openSet[id] = 1;
        tx.className = 'text note-md open'; ex.textContent = '收起';
      }
      if (card) remeasure(id, card);
      updateCollapseBtn();
    };
  }

  /* 折叠判断的读写分离：先把所有 scrollHeight 读完（只触发一次布局），
     再统一决定谁露「展开」。以前是「写一个样式读一次布局」，几千张卡就是几千次强制布局。 */
  function measureFold(cards){
    var need = [], i, tx, ex, open;
    for (i = 0; i < cards.length; i++){
      tx = cards[i].querySelector('.text');
      ex = cards[i].querySelector('.expand');
      if (!tx || !ex) continue;
      open = tx.className.indexOf('open') >= 0;
      if (open || tx.scrollHeight > foldCap() + 1) need.push({ tx: tx, ex: ex, open: open });
    }
    for (i = 0; i < need.length; i++){
      need[i].ex.style.display = 'block';
      need[i].ex.textContent = need[i].open ? '收起' : '展开';
      need[i].ex.onclick = expander(need[i].tx, need[i].ex);
    }
  }

  /* 纯决策：哪些卡该删、哪些该重建、顺序有没有变。测试直接打这个。 */
  function planPatch(prevIds, nextIds, changed){
    var inNext = {}, i, removed = [], rebuild = [];
    for (i = 0; i < nextIds.length; i++) inNext[nextIds[i]] = 1;
    for (i = 0; i < prevIds.length; i++) if (!inNext[prevIds[i]]) removed.push(prevIds[i]);
    for (i = 0; i < (changed || []).length; i++){
      if (inNext[changed[i]] && rebuild.indexOf(changed[i]) < 0) rebuild.push(changed[i]);
    }
    var orderChanged = prevIds.length !== nextIds.length;
    if (!orderChanged) {
      for (i = 0; i < nextIds.length; i++) if (prevIds[i] !== nextIds[i]) { orderChanged = true; break; }
    }
    return { removed: removed, rebuild: rebuild, orderChanged: orderChanged };
  }

  /* 记住「屏幕最上面那张卡 + 相对屏幕的偏移」，重画完摆回原位 —— 改一条不再跳回顶部 */
  function saveAnchor(){
    var box = $('list');
    if (!box || !box.getBoundingClientRect) return null;
    var r = box.getBoundingClientRect();
    try {
      if (document.elementFromPoint) {
        var el = document.elementFromPoint(r.left + Math.min(r.width / 2, 40), r.top + 6);
        var card = el && el.closest ? el.closest('.card') : null;
        if (card) {
          return { id: card.getAttribute('data-id'), off: card.getBoundingClientRect().top - r.top };
        }
      }
    } catch(e) {}
    return null;
  }
  function restoreAnchor(a){
    if (!a) return;
    var box = $('list'), el = cardEls[a.id];
    if (!box || !el || !box.getBoundingClientRect || !el.getBoundingClientRect) return;
    var delta = (el.getBoundingClientRect().top - box.getBoundingClientRect().top) - a.off;
    if (delta) box.scrollTop += delta;
  }

  function buildCard(it, backOf){
    var box = document.createElement('div');
    box.innerHTML = cardHtml(it, backOf);
    var el = box.firstElementChild;
    if (!el) return null;
    if (App.Gloss) { var tx = el.querySelector('.text'); if (tx) App.Gloss.mark(tx); }
    return el;
  }

  function emptyHtml(){
    return '<div class="empty">' + (S.items.length
      ? '没有匹配的条目。<br>换个词，或者把筛选清掉。'
      : '箱子里还是空的。<br>想到什么就丢进来，一句话也算。') + '</div>';
  }

  /* 前缀和：pre[i] = 前 i 条的累计高度（虚拟列表靠它定位窗口） */
  function prefixOf(ids, sz, est){
    var n = ids.length, arr = new Array(n + 1);
    arr[0] = 0;
    for (var i = 0; i < n; i++) arr[i + 1] = arr[i] + (sz[ids[i]] || est);
    return arr;
  }
  function prefix(){
    if (preDirty || pre.length !== shownIds.length + 1){
      pre = prefixOf(shownIds, sizes, EST);
      preDirty = false;
    }
    return pre;
  }
  function markPre(){ preDirty = true; }

  /* 第一个「底边超过 y」的下标 */
  function lowerBound(p, y){
    var lo = 0, hi = p.length - 1;
    while (lo < hi){
      var mid = (lo + hi) >> 1;
      if (p[mid + 1] <= y) lo = mid + 1; else hi = mid;
    }
    return lo;
  }

  /* 当前该画哪一段（纯计算，测试直接打） */
  function rangeCalc(p, top, vh, over, n){
    if (!n) return { from: 0, to: 0 };
    if (top > p[n] - vh) top = Math.max(0, p[n] - vh);
    if (top < 0) top = 0;
    var from = lowerBound(p, top - over);
    var to = lowerBound(p, top + vh + over) + 1;
    if (from > n - 1) from = Math.max(0, n - 1);
    if (to > n) to = n;
    if (to <= from) to = Math.min(n, from + 1);
    return { from: from, to: to };
  }

  function vRange(){
    var box = $('list');
    var vh = (box && box.clientHeight) || 800;
    var top = (box && box.scrollTop) || 0;
    return rangeCalc(prefix(), top, vh, OVER, shownIds.length);
  }

  function vSpacers(){
    var box = $('list');
    if (!box || !box.children || !box.children.length) return null;
    var first = box.children[0], last = box.children[box.children.length - 1];
    return (first && first.className === 'vspace' && last && last.className === 'vspace')
      ? { top: first, bot: last } : null;
  }

  function vFixSpacers(){
    var sp = vSpacers();
    if (!sp) return;
    var p = prefix();
    sp.top.style.height = p[winFrom] + 'px';
    sp.bot.style.height = Math.max(0, p[shownIds.length] - p[winTo]) + 'px';
  }

  function vRender(){
    var box = $('list');
    if (!box) return;
    var n = shownIds.length;
    if (!n) { box.innerHTML = emptyHtml(); winFrom = winTo = 0; cardEls = {}; return; }

    var anchor = saveAnchor();
    var range = vRange();
    var from = range.from, to = range.to;
    var p = prefix();

    var backOf = backSource();
    var html = '<div class="vspace" style="height:' + p[from] + 'px"></div>';
    for (var i = from; i < to; i++) html += cardHtml(shownList[i], backOf);
    html += '<div class="vspace" style="height:' + Math.max(0, p[n] - p[to]) + 'px"></div>';
    box.innerHTML = html;

    winFrom = from; winTo = to;
    cardEls = {};
    var els = box.querySelectorAll ? box.querySelectorAll('.card') : [];
    var cards = [], dirty = false;
    for (var j = 0; j < els.length; j++){
      var el = els[j];
      var id = el.getAttribute('data-id');
      cardEls[id] = el;
      cards.push(el);
      var h = el.offsetHeight || 0;
      if (h > 0 && Math.abs(h - (sizes[id] || EST)) > 1) { sizes[id] = h; dirty = true; }
    }
    if (dirty) { markPre(); vFixSpacers(); }
    for (j = 0; j < cards.length; j++) bindCard(cards[j]);
    /* 解释过的概念：拼完再打点，别把 span 拼进字符串里（48-gloss） */
    if (App.Gloss) {
      Array.prototype.forEach.call(box.querySelectorAll('.text'), function(tx){ App.Gloss.mark(tx); });
    }
    measureFold(cards);
    restoreAnchor(anchor);
    updateCollapseBtn();
  }

  /* 滚动时只在窗口真的需要换的时候重画 */
  function vMaybeRender(){
    if (!shownIds.length) return;
    var r = vRange();
    if (r.from === winFrom && r.to === winTo && vSpacers()) return;
    vRender();
  }

  /* 单张卡改高度（展开/收起）后，记住新高度并把占位块补齐 */
  function remeasure(id, card){
    if (!card || !id) return;
    var h = card.offsetHeight || 0;
    if (h > 0) { sizes[id] = h; markPre(); }
    if (MODE === 'virtual') vFixSpacers();
  }

  function render(){
    renderFilters();
    shownList = sortShown();
    shownIds = [];
    for (var i = 0; i < shownList.length; i++) shownIds.push(shownList[i].id);
    /* 展开状态里记着的笔记要是被删了，顺手清掉 */
    for (var k in openSet) if (!findItem(k)) delete openSet[k];
    $('cnt').textContent = S.items.length ? ('共 ' + S.items.length + ' 条') : '';
    cardEls = {};
    markPre();
    if (!shownIds.length) {
      var box = $('list');
      if (box) box.innerHTML = emptyHtml();
      winFrom = winTo = 0;
      return;
    }
    if (MODE === 'virtual') return vRender();
    renderFull();
  }

  /* 老行为：整表一次画完（出问题时 App.List.mode('full') 退回到这儿） */
  function renderFull(){
    var list = $('list');
    var backOf = backSource();
    var html = '';
    for (var i = 0; i < shownList.length; i++) html += cardHtml(shownList[i], backOf);
    list.innerHTML = html;

    cardEls = {};
    var cards = list.querySelectorAll ? list.querySelectorAll('.card') : [];
    for (var j = 0; j < cards.length; j++){
      cardEls[cards[j].getAttribute('data-id')] = cards[j];
      bindCard(cards[j]);
    }
    if (App.Gloss) {
      Array.prototype.forEach.call(list.querySelectorAll('.text'), function(tx){ App.Gloss.mark(tx); });
    }
    measureFold(Array.prototype.slice.call(cards));
    updateCollapseBtn();
  }

  function patch(ids){
    var list = $('list');
    /* 假 DOM / 空列表 / 还没画过：退回整表，最稳 */
    if (!list || !list.firstElementChild || !list.insertBefore || !shownIds.length) return render();
    if (!ids || !ids.length) return render();
    /* 虚拟模式只画十几张，重算窗口比逐张补还便宜 */
    if (MODE === 'virtual') return render();

    var anchor = saveAnchor();
    renderFilters();

    var next = sortShown();
    var nextIds = [], i;
    for (i = 0; i < next.length; i++) nextIds.push(next[i].id);
    var plan = planPatch(shownIds, nextIds, ids);
    var backOf = backSource();

    // 1) 不再符合筛选 / 被删掉的，先摘下来
    for (i = 0; i < plan.removed.length; i++){
      var old = cardEls[plan.removed[i]];
      if (old && old.parentNode) old.parentNode.removeChild(old);
      delete cardEls[plan.removed[i]];
    }

    // 2) 改过的重建内容
    var touched = [];
    for (i = 0; i < plan.rebuild.length; i++){
      var rid = plan.rebuild[i];
      var it = findItem(rid);
      if (!it) continue;
      var node = buildCard(it, backOf);
      if (!node) continue;
      var prev = cardEls[rid];
      if (prev && prev.parentNode) prev.parentNode.replaceChild(node, prev);
      cardEls[rid] = node;
      touched.push(node);
    }

    // 3) 按新顺序摆（新笔记、置顶变化都在这一步插队）
    var cur = list.firstElementChild;
    for (i = 0; i < next.length; i++){
      var el = cardEls[nextIds[i]];
      if (!el) {
        el = buildCard(next[i], backOf);
        if (!el) continue;
        cardEls[nextIds[i]] = el;
        touched.push(el);
      }
      if (el !== cur) list.insertBefore(el, cur || null);
      cur = el.nextElementSibling;
    }
    shownIds = nextIds;
    shownList = next;
    markPre();

    for (i = 0; i < touched.length; i++) bindCard(touched[i]);
    if (touched.length) measureFold(touched);
    restoreAnchor(anchor);
    updateCollapseBtn();
  }

  /* Store 改完的统一入口：带了变更集就只补那几张，没带就整表重画 */
  function onStoreChange(ch){
    if (q) recalcCand();                 // 数据变了，搜索候选也得跟着变
    if (ch && ch.ids && !ch.full) patch(ch.ids);
    else render();
  }

  function bindCard(el){
    el.addEventListener('touchstart', function(ev){
      if (hooks.press && hooks.press(el.getAttribute('data-id'))) { clearTimeout(longPressTimer); return; }
      if (ev.target && ev.target.tagName === 'IMG') return;
      /* 正文区交给系统选词：长按这里是要选字解释，不是弹卡片菜单（48-gloss） */
      if (ev.target && ev.target.closest && ev.target.closest('.note-md')) return;
      longPressFired = false;
      clearTimeout(longPressTimer);
      longPressTimer = setTimeout(function(){
        longPressFired = true;
        App.Menu.open(el.getAttribute('data-id'));
      }, 480);
    }, {passive:true});
    el.addEventListener('touchmove', function(){ clearTimeout(longPressTimer); }, {passive:true});
    el.addEventListener('touchend', function(){ clearTimeout(longPressTimer); });
    el.addEventListener('click', function(ev){
      if (longPressFired) { longPressFired = false; return; }
      if (hooks.tap && hooks.tap(el.getAttribute('data-id'), ev)) { ev.preventDefault(); return; }
      var au = ev.target.closest ? ev.target.closest('.au') : null;
      if (au) { ev.stopPropagation(); App.Audio.toggle(au.getAttribute('data-au'), au); return; }
      var im = ev.target.closest ? ev.target.closest('img') : null;
      if (im && im.getAttribute('src')) {
        ev.preventDefault(); ev.stopPropagation();
        App.Viewer.open(im.getAttribute('src'));
        return;
      }
      var mo = ev.target.closest ? ev.target.closest('.more') : null;
      if (mo) { App.Menu.open(el.getAttribute('data-id')); return; }
      var tg = ev.target.closest ? ev.target.closest('[data-tag]') : null;
      if (tg) {
        var t = tg.getAttribute('data-tag');
        fTags = {}; fTags[t] = 1;
        render(); window.scrollTo(0,0);
        var m = $('list'); if (m) m.scrollTop = 0;
        return;
      }
      var lk = ev.target.closest ? ev.target.closest('[data-lk]') : null;
      if (lk) { ev.stopPropagation(); App.Link.open(lk.getAttribute('data-lk')); return; }
      /* 正文里的链接由 80-init 的全局委托打开（在系统浏览器里），这里不管 */
      /* 正文点一下不弹菜单（要菜单点 ··· 或者长按卡片空白） */
      if (ev.target.closest && ev.target.closest('.note-md')) return;
      App.Menu.open(el.getAttribute('data-id'));
    });
  }

  /* 元素有没有落在屏幕里（底栏那块不算，被它盖住等于看不见） */
  function inView(el){
    if (!el || !el.getBoundingClientRect) return false;
    var r = el.getBoundingClientRect();
    var h = window.innerHeight || document.documentElement.clientHeight || 800;
    return r.bottom > 0 && r.top < h - 4;
  }

  /* 悬浮「收起」只在「展开的正文还在屏幕上，但它自己的收起按钮还没滑到眼前」时出现。
     整条笔记都滑出屏幕（在看后面别的笔记）就不该再冒出来。 */
  function updateCollapseBtn(){
    var opened = document.querySelectorAll('#list .text.open');
    var btn = $('collapseBtn');
    if (!opened.length) { btn.className = ''; if (App.fabLift) App.fabLift(false); return; }
    var need = false;
    for (var i = 0; i < opened.length; i++) {
      var tx = opened[i];
      var card = tx.closest ? tx.closest('.card') : null;
      var ex = card ? card.querySelector('.expand') : null;
      if (!inView(tx)) continue;      // 这条展开的正文自己都不在屏上了 → 不用悬浮
      if (inView(ex)) continue;       // 自己的收起已经在眼前 → 不用悬浮
      need = true; break;
    }
    btn.className = need ? 'on' : '';
    if (App.fabLift) App.fabLift(need);
  }

  /* 滚动时重算，别每帧都算 */
  var scrollTick = false;
  function onListScroll(){
    if (scrollTick) return;
    scrollTick = true;
    var run = function(){ scrollTick = false; updateCollapseBtn(); if (MODE === 'virtual') vMaybeRender(); };
    if (window.requestAnimationFrame) window.requestAnimationFrame(run); else setTimeout(run, 16);
  }

  /* 收起所有展开的，就地收，不跳位置（他嫌一点就跳回那条） */
  function collapseAll(){
    openSet = {};
    Array.prototype.forEach.call(document.querySelectorAll('#list .text.open'), function(tx){
      var card = tx.closest ? tx.closest('.card') : null;
      var ex = card ? card.querySelector('.expand') : null;
      tx.className = 'text note-md fold';
      tx.style.maxHeight = '';        // 高度交给 CSS 的 .fold 规则
      if (ex) ex.textContent = '展开';
      if (card) remeasure(card.getAttribute('data-id'), card);
    });
    if (MODE === 'virtual') vFixSpacers();
    updateCollapseBtn();
  }

  function resetFilters(){
    fType = '全部'; fTags = {}; q = ''; cand = null;
    if ($('q')) $('q').value = '';
    var w = $('searchwrap'); if (w) w.className = '';
  }
  function filterByTag(t){ fTags = {}; fTags[t] = 1; render(); }
  /* 现在筛的是哪个分类（'全部' 表示没筛）；编辑器用它当新笔记的默认分类 */
  function curType(){ return fType; }

  // 从洞察报告跳到某条笔记：清筛选 → 重画 → 滚到卡片并高亮
  function focus(id){
    var it = findItem(id);
    if (!it) return false;
    resetFilters();
    render();
    var idx = shownIds.indexOf(id);
    if (idx < 0) return false;
    if (MODE === 'virtual') {
      var box = $('list');
      if (box) {
        var p = prefix();
        box.scrollTop = Math.max(0, p[idx] - 120);
        vRender();
      }
    }
    var el = cardEls[id];
    if (!el) return false;
    if (el.scrollIntoView) el.scrollIntoView({behavior:'smooth', block:'center'});
    el.classList.add('hi');
    setTimeout(function(){ try { el.classList.remove('hi'); } catch(e) {} }, 2400);
    return true;
  }

  /* 从外面（长按图标快捷方式）直接把搜索条打开并聚焦 */
  function openSearch(){
    var w = $('searchwrap');
    if (!w) return;
    if (w.className !== 'on') { w.className = 'on'; }
    if ($('q')) $('q').focus();
  }

  function init(){
    $('searchBtn').onclick = function(){
      var w = $('searchwrap');
      if (w.className === 'on') { w.className = ''; q = ''; cand = null; $('q').value = ''; render(); }
      else { w.className = 'on'; $('q').focus(); }
    };
    /* 打字不每一下都重排：停 150ms 再算（手机上中文输入法会连着喷 input） */
    $('q').oninput = function(){
      var v = $('q').value.trim();
      if (qTimer) { clearTimeout(qTimer); qTimer = null; }
      if (v === q) return;
      qTimer = setTimeout(function(){
        qTimer = null;
        q = v; recalcCand(); render();
      }, 150);
    };
    $('collapseBtn').onclick = collapseAll;
    var main = $('list').closest ? $('list').closest('main') : null;
    if (main) main.addEventListener('scroll', onListScroll, {passive: true});
  }

  /* 当前列表上看得见的那些（多选「全选」只选这些） */
  function visible(){
    return S.items.filter(match).map(function(x){ return x.id; });
  }

  function setMode(m){
    MODE = (m === 'full') ? 'full' : 'virtual';
    winFrom = winTo = -1;
    cardEls = {};
    render();
    return MODE;
  }
  /* 字号/尺度变了（现在还没有）或者高度算得不对时，清空高度缓存重来 */
  function reflow(){
    sizes = {};
    markPre();
    render();
  }

  App.List = {
    init: init, render: render, patch: patch, onStoreChange: onStoreChange,
    mode: setMode, reflow: reflow,
    filterByTag: filterByTag, reset: resetFilters,
    focus: focus, searchOpen: openSearch, visible: visible, curType: curType,
    use: use, markSelected: markSelected,
    scrollTop: function(){ var m = $('list'); if (m) m.scrollTop = 0; },
    _pure: {
      planPatch: planPatch, cardHtml: cardHtml, sortShown: sortShown, FOLD_CAP: FOLD_CAP,
      prefixOf: prefixOf, rangeCalc: rangeCalc, lowerBound: lowerBound, EST: EST, OVER: OVER,
      expander: expander,
      openOf: function(id){ return !!openSet[id]; },
      setOpen: function(id, v){ if (v) openSet[id] = 1; else delete openSet[id]; }
    }
  };
})(window.App = window.App || {});
