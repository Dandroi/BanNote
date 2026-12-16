/* BanNote · 68-feed —— 资讯的界面与装配
   只管：渲染（列表 / 阅读页 / 信源 / 推荐）、事件绑定、对外出口。
   数据在 61（App.FeedData），抓取在 62（App.FeedPull），AI 精选在 63（App.FeedPick）。
   下面那串 `var save = D.save` 是为了让渲染代码保持原样；新代码请直接调 D./P./K.，别再摸 S.feed。 */
(function(App){
  'use strict';
  var S = App.State;
  var D = App.FeedData, P = App.FeedPull, K = App.FeedPick;
  var $ = App.$, esc = App.esc, toast = App.toast;
  var showPanel = App.showPanel, hidePanel = App.hidePanel;
  var dayKey = App.dayKey, hhmm = App.hhmm;

  /* ---------- 数据层 / 抓取层 / 精选层的薄转接 ---------- */
  var save = D.save, cap = D.cap, hash = D.hash, feedById = D.feedById, itemById = D.itemById,
      timeLabel = D.timeLabel, catOf = D.catOf, srcName = D.srcName, unreadCount = D.unreadCount,
      hostOf = D.hostOf, parseBili = D.parseBili, biliName = D.biliName,
      parseWeibo = D.parseWeibo, weiboName = D.weiboName, errHuman = D.errHuman,
      feedSub = D.feedSub, makeFeed = D.makeFeed, merge = D.merge, mergeStored = D.mergeStored,
      todayItems = D.todayItems, hasPicks = D.hasPicks, ensure = D.ensure,
      aiReady = K.aiReady, maybePick = K.maybePick, runPicks = K.runPicks;
  var PRESET = D.PRESET, CATS = D.CATS, HUBS = D.HUBS;

  var filter = 'all', catF = '', srcCat = '', cur = '', bodyCache = {};
  var trShown = true, trArm = 0, bodyArm = 0;   /* 译文显示开关 / 二次确认计时 */

  /* ---------- 渲染：列表 ---------- */

  function renderSub(){
    var el = $('fdSub');
    if (!el) return;
    var on = S.feed.feeds.filter(function (f) { return f.on; }).length;
    var t = on + ' 个源';
    if (P.isFetching()) t += ' · 正在抓…';
    else if (S.feed.last) t += ' · 上次 ' + timeLabel(S.feed.last);
    el.textContent = t;
  }

  function renderChips(){
    var el = $('fdChips');
    if (!el) return;
    var un = unreadCount(), star = 0, today = todayItems().length;
    S.feed.items.forEach(function (i) { if (i.st) star++; });
    var list = [
      ['all', '全部'],
      ['unread', '未读' + (un ? ' ' + un : '')],
      ['today', '今天' + (today ? ' ' + today : '')],
      ['star', '收藏' + (star ? ' ' + star : '')]
    ];
    el.innerHTML = list.map(function (x) {
      return '<span class="fdc' + (filter === x[0] ? ' on' : '') + '" data-f="' + x[0] + '">' +
        esc(x[1]) + '</span>';
    }).join('');
    renderCats();
  }

  /* 领域：只列「开着的源里还有未读」的那几个，省得一行全是 0 */
  function catStat(){
    var on = {};
    S.feed.feeds.forEach(function (f) { if (f.on) on[f.id] = 1; });
    var m = {}, order = [];
    S.feed.items.forEach(function (i) {
      if (!on[i.f] || i.rd) return;
      var c = catOf(feedById(i.f));
      if (m[c] == null) { m[c] = 0; order.push(c); }
      m[c]++;
    });
    order.sort(function (a, b) { return CATS.indexOf(a) - CATS.indexOf(b); });
    return { m: m, order: order };
  }

  function renderCats(){
    var el = $('fdCats');
    if (!el) return;
    var cs = catStat();
    if (cs.order.length < 2) {
      el.style.display = 'none';
      el.innerHTML = '';
      catF = '';
      return;
    }
    if (catF && cs.order.indexOf(catF) < 0) catF = '';
    el.style.display = '';
    var h = '<span class="fdc' + (catF ? '' : ' on') + '" data-c="">全部领域</span>';
    cs.order.forEach(function (c) {
      h += '<span class="fdc' + (catF === c ? ' on' : '') + '" data-c="' + esc(c) + '">' +
        esc(c) + ' <em>' + cs.m[c] + '</em></span>';
    });
    el.innerHTML = h;
  }

  function visibleItems(){
    var on = {};
    S.feed.feeds.forEach(function (f) { if (f.on) on[f.id] = 1; });
    var tk = dayKey(Date.now());
    return S.feed.items.filter(function (it) {
      if (!on[it.f]) return false;
      if (catF && catOf(feedById(it.f)) !== catF) return false;
      if (filter === 'unread') return !it.rd;
      if (filter === 'star') return !!it.st;
      if (filter === 'today') return dayKey(it.ts) === tk;
      return true;
    }).sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
  }

  function itemHtml(it){
    var img = it.img ? '<img class="im" src="' + esc(it.img) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : '';
    return '<div class="fdi' + (it.rd ? ' rd' : '') + '" data-i="' + esc(it.id) + '">' +
      '<i class="dot"></i><div class="fx"><div class="ft">' + esc(it.t) + '</div>' +
      (trShown && it.tr ? '<div class="ftr">' + esc(it.tr) + '</div>' : '') +
      '<div class="fm"><i>' + esc(srcName(it)) + '</i> · ' + timeLabel(it.ts) + '</div></div>' +
      img + '</div>';
  }

  function renderList(){
    var el = $('fdList');
    if (!el) return;
    renderChips();
    renderTrBar();
    var h = '';

    if (filter === 'all' && !catF) {
      if (K.isPicking()) {
        h += '<div class="fdsec">今日精选<span class="sm">小斑在挑…</span></div>' +
          '<div class="fdnone">正在从今天的 ' + todayItems().length + ' 条里挑</div>';
      } else if (hasPicks()) {
        var ids = S.feed.picks.ids;
        h += '<div class="fdsec">今日精选<span class="sm">小斑从 ' + todayItems().length + ' 条里挑的</span>' +
          '<span class="grow"></span><span class="lnk" data-repick="1">重挑</span></div>';
        ids.forEach(function (id) {
          var it = itemById(id);
          if (!it) return;
          h += '<div class="fdpick" data-i="' + esc(it.id) + '">' +
            '<div class="t">' + esc(it.t) + '</div>' +
            '<div class="m">' + esc(catOf(feedById(it.f))) + ' · ' + esc(srcName(it)) +
              ' · ' + timeLabel(it.ts) + '</div>' +
            (S.feed.picks.why[id] ? '<div class="w">' + esc(S.feed.picks.why[id]) + '</div>' : '') +
            '</div>';
        });
      } else if (aiReady() && todayItems().length) {
        h += '<div class="fdsec">今日精选<span class="sm">还没挑</span>' +
          '<span class="grow"></span><span class="lnk" data-repick="1">让 AI 挑</span></div>';
      }
    }

    var list = visibleItems();
    if (!list.length) {
      h += '<div class="fdnone">' + (P.isFetching() ? '正在抓取…' :
        (S.feed.feeds.length ? '这里还是空的，下拉刷新一下' : '还没有信源，去「信源」加两个')) + '</div>';
      el.innerHTML = h;
      return;
    }

    var lastDay = '';
    list.forEach(function (it) {
      var k = dayKey(it.ts);
      if (k !== lastDay) {
        lastDay = k;
        if (filter !== 'today') h += '<div class="fdsec">' + dayLabelOf(it.ts) + '</div>';
      }
      h += itemHtml(it);
    });
    el.innerHTML = h;
  }

  /* ---------- 译标题 ---------- */
  function trPending(){
    return visibleItems().filter(function (it) {
      return !it.tr && App.FeedTr && App.FeedTr.isForeign(it.t);
    });
  }

  function renderTrBar(){
    var bar = $('fdTrBar');
    if (!bar) return;
    var list = visibleItems();
    var pend = trPending();
    var any = list.some(function (it) { return !!it.tr; });
    var h = '';
    if (App.FeedTr && App.FeedTr.isBusy()) {
      h = '<span class="fdtrbtn on">正在译…</span>';
    } else if (pend.length) {
      h = '<span class="fdtrbtn" data-tr="go">译外语标题 ' + pend.length + '</span>';
    }
    if (any) h += '<span class="lnk" data-tr="toggle">' + (trShown ? '收起译文' : '显示译文') + '</span>';
    bar.innerHTML = h;
    bar.style.display = h ? '' : 'none';
  }

  function runTitles(pend){
    var list = pend.map(function (it) { return { id: it.id, t: it.t }; });
    toast('开始译 ' + list.length + ' 条标题');
    App.FeedTr.transTitles(list, function () {
      renderTrBar();
    }, function (err, got) {
      var n = 0;
      Object.keys(got || {}).forEach(function (id) {
        var it = itemById(id);
        if (it) { it.tr = got[id]; n++; }
      });
      if (n) { D.save(); renderList(); }
      if (err) toast('译到一半停了：' + err);
      else toast(n ? '译好了 ' + n + ' 条标题' : '这次没译出东西');
    });
  }

  function clickTr(el){
    var act = el.getAttribute('data-tr');
    if (act === 'toggle') { trShown = !trShown; renderList(); return; }
    if (act !== 'go') return;
    if (App.FeedTr && App.FeedTr.isBusy()) return;
    var pend = trPending();
    if (!pend.length) return;
    if (Date.now() < trArm) {
      trArm = 0;
      runTitles(pend.slice(0, 60));
      return;
    }
    trArm = Date.now() + 6000;
    var est = App.FeedTr.estimate(pend.length);
    el.textContent = '≈¥' + est.toFixed(2) + ' · 点确认';
    el.className = 'fdtrbtn on';
    setTimeout(function () { trArm = 0; renderTrBar(); }, 6000);
  }

  function dayLabelOf(ts){
    var k = dayKey(ts), now = Date.now();
    if (k === dayKey(now)) return '今天';
    if (k === dayKey(now - 86400000)) return '昨天';
    var d = new Date(ts);
    return (d.getMonth() + 1) + '月' + d.getDate() + '日';
  }

  /* ---------- 渲染：阅读页 ---------- */

  function renderRead(){
    var it = itemById(cur);
    if (!it) { hidePanel('feedread'); return; }
    $('frSrc').textContent = srcName(it);
    $('frStar').textContent = it.st ? '★' : '☆';
    $('frStar').style.color = it.st ? 'var(--acc)' : 'var(--txt2)';
    $('frTitle').textContent = it.t;
    var tz = $('frTitleZh');
    if (tz) {
      tz.textContent = it.tr || '';
      tz.style.display = (it.tr && trShown) ? '' : 'none';
    }
    var bits = [timeLabel(it.ts)];
    if (it.ts) { var d = new Date(it.ts); bits.push((d.getMonth() + 1) + '月' + d.getDate() + '日 ' + hhmm(it.ts)); }
    if (it.u) bits.push(hostOf(it.u));
    $('frMeta').textContent = bits.join(' · ');

    var node = $('frBody'), hasBody = false;
    var body = bodyCache[it.id];
    if (!body) {
      var hh = '';
      try { hh = XB.readRel('feed/' + hash(it.id) + '.html') || ''; } catch (e) {}
      if (hh && bodyIsWall(hh)) body = { wall: 1 };
      else if (hh) body = { h: hh };
      else {
        var tt = '';
        try { tt = XB.readRel('feed/' + hash(it.id) + '.txt') || ''; } catch (e) {}
        if (tt) body = { t: tt };
      }
      if (body) bodyCache[it.id] = body;
    }

    if (body && body.h) {
      node.innerHTML = body.h;
      prepHtml(node);
      node.className = 'frbody html';
      if (App.Gloss) App.Gloss.mark(node);
      hasBody = true;
    } else {
      var txt = (body && body.t) || it.s || '';
      if (body && body.wall) {
        node.innerHTML = '';
        var tip = document.createElement('div');
        tip.className = 'fdnone';
        tip.textContent = '原文要登录或被站方挡了，下面是 RSS 的摘要';
        node.appendChild(tip);
        var pv = document.createElement('div');
        pv.textContent = txt || '（摘要也没有，点下面「原文」直接看）';
        node.appendChild(pv);
        node.className = 'frbody txt';
        node.setAttribute('data-raw', txt || '');
        if (App.Gloss) App.Gloss.mark(node);
        hasBody = !!txt;
      } else {
        node.textContent = txt || '（这条没有正文，点下面「原文」在浏览器里看）';
        node.className = 'frbody txt' + (txt ? '' : ' empty');
        node.setAttribute('data-raw', txt || '');
        if (App.Gloss && txt) App.Gloss.mark(node);
        hasBody = !!txt;
      }
    }
    finishRead(it, hasBody);
  }

  /* 每次阅读页渲染完统一收尾：标题译文、底部按钮状态、正文对照 */
  function finishRead(it, hasBody){
    var tb = $('frTr');
    if (tb) {
      var has = !!(it.trb && it.trb.list && it.trb.list.length);
      tb.textContent = has ? (trShown ? '收起译文' : '显示译文') : '译全文';
      tb.className = 'fbtn' + (has && trShown ? ' on' : '');
      tb.style.display = hasBody ? '' : 'none';
    }
    applyBodyTr(it);
  }

  /* ---------- 正文翻译 ---------- */

  /* 取要翻的块：HTML 按块元素（短于 20 字的跳过），纯文本按空行切 */
  function bodyBlocks(node){
    var out = [];
    if (!node) return out;
    if (node.className.indexOf('html') >= 0) {
      var els = node.querySelectorAll('p,h1,h2,h3,h4,li,blockquote');
      for (var i = 0; i < els.length; i++) {
        var s = (els[i].textContent || '').replace(/\s+/g, ' ').trim();
        if (s.length >= 20) out.push(s);
      }
      return out;
    }
    var raw = node.getAttribute('data-raw') || '';
    raw.split(/\n{2,}/).forEach(function (p) {
      p = p.trim();
      if (p) out.push(p);
    });
    return out;
  }

  /* 把译文插回正文：HTML 跟块走，纯文本重建段落 */
  function applyBodyTr(it){
    var node = $('frBody');
    if (!node || !it || !it.trb || !it.trb.list || !it.trb.list.length) return;
    if (!trShown) return;

    if (node.className.indexOf('html') >= 0) {
      var els = node.querySelectorAll('p,h1,h2,h3,h4,li,blockquote');
      var k = 0;
      for (var i = 0; i < els.length; i++) {
        var s = (els[i].textContent || '').replace(/\s+/g, ' ').trim();
        if (s.length < 20) continue;
        var z = it.trb.list[k++];
        if (!z) continue;
        var nx = els[i].nextSibling;
        if (nx && nx.className === 'tblk') continue;      /* 已经插过 */
        var d = document.createElement('div');
        d.className = 'tblk';
        d.textContent = z;
        els[i].parentNode.insertBefore(d, els[i].nextSibling);
      }
      return;
    }

    if (node.getAttribute('data-tr') === '1') return;
    var raw = node.getAttribute('data-raw') || '';
    if (!raw) return;
    var h = '', k2 = 0;
    raw.split(/\n{2,}/).forEach(function (p) {
      p = p.trim();
      if (!p) return;
      h += '<p>' + esc(p) + '</p>';
      var z = it.trb.list[k2++];
      if (z) h += '<div class="tblk">' + esc(z) + '</div>';
    });
    node.innerHTML = h;
    node.setAttribute('data-tr', '1');
    if (App.Gloss) App.Gloss.mark(node);
  }

  function doBodyTr(it, blocks){
    var tb = $('frTr');
    if (tb) { tb.textContent = '译中…'; tb.className = 'fbtn busy'; }
    App.FeedTr.transBlocks(blocks, function (err, res) {
      if (err) { toast('没译成：' + err); renderRead(); return; }
      it.trb = { ts: Date.now(), list: res.list, cut: Math.max(0, res.total - res.done) };
      D.save();
      renderRead();
      toast(res.total > res.done ? '译了 ' + res.done + ' / ' + res.total + ' 段，后面的太长了' : '译好了');
    });
  }

  function runBody(){
    var it = itemById(cur);
    if (!it) return;
    var node = $('frBody');
    var has = !!(it.trb && it.trb.list && it.trb.list.length);
    if (has) { trShown = !trShown; renderRead(); return; }

    var blocks = bodyBlocks(node);
    if (!blocks.length) { toast('正文还没抓到，等它加载完'); return; }
    if (Date.now() < bodyArm) { bodyArm = 0; doBodyTr(it, blocks); return; }

    bodyArm = Date.now() + 6000;
    var est = App.FeedTr.estimate(0, blocks.join('').length);
    var tb = $('frTr');
    if (tb) { tb.textContent = '≈¥' + est.toFixed(2) + ' · 点确认'; tb.className = 'fbtn on'; }
    setTimeout(function () { bodyArm = 0; renderRead(); }, 6000);
  }

  function openRead(id){
    var it = itemById(id);
    if (!it) return;
    cur = id;
    if (!it.rd) { it.rd = 1; save(); }
    renderRead();
    showPanel('feedread');
    loadBody(it);
    $('frScroll').scrollTop = 0;
  }

  /* 抓回来的「正文」可能根本不是文章：登录墙、订阅墙、反爬挑战页、SPA 空壳。
     判出来就退回 RSS 摘要，别把 Google 登录按钮当正文渲染。 */
  function bodyIsWall(h){
    if (!h) return false;
    var t = String(h)
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ').trim();
    if (t.length > 1500) return false;          // 长文不猜，正常文章比这长得多
    if (t.length < 40) return true;             // 空壳（SPA / 404 / 跳转页）；快讯只有一百来字，别一刀切
    if (/type=["']password["']/i.test(h)) return true;
    var hits = 0, low = t.toLowerCase();
    ['sign in', 'log in', 'sign-in', 'continue with google', 'institution',
     'create an account', '订阅', '登录', '注册', 'password'].forEach(function (k) {
      if (low.indexOf(k) >= 0) hits++;
    });
    return hits >= 2;
  }

  /* 正文：先看缓存/RSS 摘要，再后台抓一次网页全文；抓到就替换 */
  function loadBody(it){
    if (!it.u) return;
    if (bodyCache[it.id]) return;

    // 抓到信源时自带的全文（带图带表），直接用，省一次网页请求
    var h = D.takeHtml(it.f, it.id);
    if (h) {
      bodyCache[it.id] = { h: h };
      try { XB.writeRel('feed/' + hash(it.id) + '.html', h); } catch (e) {}
      renderRead();
      return;
    }

    var cached = '';
    try { cached = XB.readRel('feed/' + hash(it.id) + '.html') || ''; } catch (e) {}
    if (cached && bodyIsWall(cached)) { bodyCache[it.id] = { wall: 1 }; renderRead(); return; }
    if (cached) { bodyCache[it.id] = { h: cached }; renderRead(); return; }
    try { cached = XB.readRel('feed/' + hash(it.id) + '.txt') || ''; } catch (e) { cached = ''; }
    if (cached) { bodyCache[it.id] = { t: cached }; renderRead(); return; }

    var rid = P.track(function (code, text, err) {
      if (code >= 400 || !text) return;
      if (bodyIsWall(text)) {
        bodyCache[it.id] = { wall: 1 };        // 记住是个墙，别每次打开都重抓
        if (cur === it.id && App.isOpen('feedread')) renderRead();
        return;
      }
      bodyCache[it.id] = { h: text };
      try { XB.writeRel('feed/' + hash(it.id) + '.html', text); } catch (e) {}
      if (cur === it.id && App.isOpen('feedread')) renderRead();
    });
    try { XB.rssArticle(rid, it.u); } catch (e) { P.untrack(rid); }
  }

  /* 正文里的图 / 表：图片别带 Referer（很多站防盗链），表格套一层横向滚动 */
  function prepHtml(box){
    var imgs = box.querySelectorAll('img');
    for (var i = 0; i < imgs.length; i++) {
      imgs[i].setAttribute('loading', 'lazy');
      try { imgs[i].referrerPolicy = 'no-referrer'; } catch (e) {}
    }
    var tbs = box.querySelectorAll('table');
    for (var j = 0; j < tbs.length; j++) {
      var p = tbs[j].parentNode;
      if (p && p.className === 'tw') continue;
      var d = document.createElement('div');
      d.className = 'tw';
      p.insertBefore(d, tbs[j]);
      d.appendChild(tbs[j]);
    }
  }

  /* ---------- 存成笔记 ---------- */

  function noteText(it){
    var s = '【' + it.t + '】\n' + (it.u || '');
    var sum = String(it.s || '').trim();
    if (sum) s += '\n\n' + (sum.length > 300 ? sum.slice(0, 300) + '…' : sum);
    return s;
  }

  function openSave(){
    var it = itemById(cur);
    if (!it) return;
    var types = App.Types.list();
    $('fsTypes').innerHTML = types.map(function (t) {
      return '<span class="fdc' + (t.n === App.Types.inbox() ? ' on' : '') +
        '" data-ty="' + esc(t.n) + '">' + esc(t.n) + '</span>';
    }).join('');
    $('fsave').className = 'on';
  }
  function saveTo(type){
    var it = itemById(cur);
    if (!it) return;
    if (!type) type = App.Types.inbox() || App.Types.def();
    var now = Date.now();
    var note = {
      id: App.uid(), ts: now, mt: now, type: type,
      text: noteText(it), tags: [], imgs: [], audios: [],
      links: it.u ? [it.u] : [], pin: false
    };
    App.Store.add(note);
    $('fsave').className = '';
    toast('已存进「' + type + '」');
    if (it.u && App.Article) App.Article.fetch(note.id);
  }

  /* ---------- 信源管理 ---------- */

  /* 出错文案：墙外的源连不上，直接告诉他开代理，别只写「没连上」 */
  function errText(f){
    var m = errHuman(f.err);
    if (!f.px) {
      var pre = PRESET.filter(function (p) { return p.u === f.url; })[0];
      if (pre && pre.px) f.px = 1;
    }
    if (f.px && /没连上|连接超时/.test(m)) return m + ' · 开代理再试';
    return m;
  }

  function renderSrc(){
    var el = $('fsList');
    if (!el) return;
    var on = S.feed.feeds.filter(function (f) { return f.on; }).length;
    $('fsSub').textContent = S.feed.feeds.length + ' 个源 · ' + on + ' 个开着 · 每天自动抓一次';
    renderSrcCats();
    if (!S.feed.feeds.length) {
      el.innerHTML = '<div class="fdnone">还没有信源。点下面「添加信源」贴一个 RSS 地址，<br>或者从「推荐」里挑几个。</div>';
      return;
    }
    var un = {};
    S.feed.items.forEach(function (i) { if (!i.rd) un[i.f] = (un[i.f] || 0) + 1; });

    function rowHtml(f){
      return '<div class="fsr' + (f.on ? '' : ' off') + '" data-f="' + esc(f.id) + '">' +
        '<span class="fsg"><i></i><i></i><i></i></span>' +
        '<span class="nm"><b>' + esc(f.name) + '</b><span' + (f.err ? ' class="fe"' : '') + '>' +
          esc(f.err ? errText(f) : (catOf(f) + ' · ' + feedSub(f))) + '</span></span>' +
        (un[f.id] ? '<span class="nw">' + un[f.id] + '</span>' : '') +
        '<span class="fsw' + (f.on ? ' on' : '') + '" data-sw="1"></span></div>';
    }

    var list = S.feed.feeds.filter(function (f) { return !srcCat || catOf(f) === srcCat; });
    var h = '';
    if (srcCat) {
      h = list.map(rowHtml).join('');
    } else {
      /* 全部视图按领域分段；这个视图里不给拖（跨段拖没意义），点进某个领域再拖 */
      CATS.forEach(function (c) {
        var g = list.filter(function (f) { return catOf(f) === c; });
        if (!g.length) return;
        h += '<div class="fsgh">' + esc(c) + ' · ' + g.length + '</div>' + g.map(rowHtml).join('');
      });
    }
    el.innerHTML = h || '<div class="fdnone">这个领域还没有源</div>';
  }

  function renderSrcCats(){
    var el = $('fsCats');
    if (!el) return;
    var cnt = {}, order = [];
    S.feed.feeds.forEach(function (f) {
      var c = catOf(f);
      if (cnt[c] == null) { cnt[c] = 0; order.push(c); }
      cnt[c]++;
    });
    if (order.length < 2) { el.style.display = 'none'; el.innerHTML = ''; srcCat = ''; return; }
    order.sort(function (a, b) { return CATS.indexOf(a) - CATS.indexOf(b); });
    if (srcCat && order.indexOf(srcCat) < 0) srcCat = '';
    el.style.display = '';
    var h = '<span class="fdc' + (srcCat ? '' : ' on') + '" data-c="">全部</span>';
    order.forEach(function (c) {
      h += '<span class="fdc' + (srcCat === c ? ' on' : '') + '" data-c="' + esc(c) + '">' +
        esc(c) + ' <em>' + cnt[c] + '</em></span>';
    });
    el.innerHTML = h;
  }

  /* 只重排这次露出来的那几条，别把没显示的源全挤到前面 */
  function saveOrder(order){
    var pos = {};
    order.forEach(function (id, i) { pos[id] = i; });
    var idx = [], picked = [];
    S.feed.feeds.forEach(function (f, i) {
      if (pos[f.id] != null) { idx.push(i); picked.push(f); }
    });
    picked.sort(function (a, b) { return pos[a.id] - pos[b.id]; });
    idx.forEach(function (p, k) { S.feed.feeds[p] = picked[k]; });
    save();
  }

  function toggleFeed(id){
    var f = feedById(id);
    if (!f) return;
    f.on = !f.on;
    save();
    renderSrc();
    badge();
  }

  function delFeed(id){
    var f = feedById(id);
    if (!f) return;
    S.feed.feeds = S.feed.feeds.filter(function (x) { return x.id !== id; });
    S.feed.items = S.feed.items.filter(function (x) { return x.f !== id; });
    save();
    renderSrc();
    renderList();
    badge();
    toast('已删掉「' + f.name + '」');
  }

  /* 走 RSSHub 的两类源：B站 UP、微博账号。只是路径和默认名不同，其余一样 */
  function addHub(kind, id, name){
    id = String(id);
    var mine = kind === 'bili' ? 'mid' : 'uid';
    var exist = S.feed.feeds.filter(function (f) { return f.kind === kind && f[mine] === id; })[0];
    if (exist) { toast(kind === 'bili' ? '这个 UP 已经加了' : '这个微博已经加了'); return false; }
    var f = {
      id: 'f' + hash(kind + ':' + id),
      name: name || ((kind === 'bili' ? 'B站 UP ' : '微博 ') + id),
      kind: kind, cat: kind === 'bili' ? '科技' : '其他',
      hub: HUBS[0],
      url: HUBS[0] + (kind === 'bili' ? '/bilibili/user/video/' : '/weibo/user/') + id,
      site: '', on: true, ok: 0, err: ''
    };
    f[mine] = id;
    S.feed.feeds.push(f);
    save();
    renderSrc();
    P.fetchOne(f);
    return true;
  }
  function addBili(mid, name){ return addHub('bili', mid, name); }
  function addWeibo(uid, name){ return addHub('weibo', uid, name); }

  function addFeed(url, name, cat){
    url = String(url || '').trim();
    var mid = parseBili(url);
    if (mid) return addBili(mid, name);
    var uid = parseWeibo(url);
    if (uid) return addWeibo(uid, name);
    if (!/^https?:\/\//i.test(url)) { toast('要 http(s) 开头，或 B站 UID'); return false; }
    var exist = S.feed.feeds.filter(function (f) { return f.url === url; })[0];
    if (exist) { toast('这个源已经加了'); return false; }
    var pre = PRESET.filter(function (p) { return p.u === url; })[0];
    var f = makeFeed(name, url, true, cat, pre && pre.ib);
    S.feed.feeds.push(f);
    save();
    renderSrc();
    P.fetchOne(f);
    return true;
  }

  function askAdd(){
    App.ask({
      title: '添加信源',
      placeholder: 'RSS 地址 / B站 UID / 微博主页链接',
      hint: 'RSS 直接粘；B站填 UID（如 2267573）或 space.bilibili.com/xxx；微博粘主页链接（weibo.com/u/xxx），纯数字会先当成 B站。',
      ok: function (v) { addFeed(v); }
    });
  }

  function renderRec(){
    var el = $('frecList');
    if (!el) return;
    var has = {};
    S.feed.feeds.forEach(function (f) { has[f.url] = 1; });
    var h = '';
    CATS.forEach(function (c) {
      var g = PRESET.map(function (p, i) { return { p: p, i: i }; })
        .filter(function (x) { return x.p.cat === c; });
      if (!g.length) return;
      h += '<div class="fsgh">' + esc(c) + '</div>';
      g.forEach(function (x) {
        var own = has[x.p.u];
        h += '<div class="frc" data-p="' + x.i + '">' +
          '<span class="nm"><b>' + esc(x.p.n) + '</b><span>' + esc(hostOf(x.p.u)) + '</span></span>' +
          '<span class="add' + (own ? ' own' : '') + '">' + (own ? '已添加' : '＋ 添加') + '</span></div>';
      });
    });
    el.innerHTML = h;
  }
  /* ---------- 打开 / 关闭 ---------- */

  function open(){
    ensure();
    var added = D.absorbJob();
    if (added) toast('自动抓回来 ' + added + ' 条');
    renderSub(); renderList();
    showPanel('feedview');
    if (!S.feed.items.length || Date.now() - (S.feed.last || 0) > 20 * 60000) {
      setTimeout(function () { P.fetchAll(false); }, 200);
    }
    maybePick();
    badge();
  }

  function closeAll(){
    hidePanel('feedview'); hidePanel('feedread'); hidePanel('feedsrc'); hidePanel('frec');
    $('fsave').className = '';
  }

  /* ---------- 事件 ---------- */

  function init(){
    ensure();
    badge();
    /* 数据一变（抓取完成 / 精选 / 信源增删）就重画；信源页开着连它一起刷 */
    D.onChange(function () {
      badge(); renderSub(); renderList();
      if (App.isOpen('feedsrc')) renderSrc();
    });

    $('fdClose').onclick = function () {
      hidePanel('feedview');
      if (App.isOpen('settingsview')) App.Settings.back();
    };
    $('fdRefresh').onclick = function () { D.absorbJob(); P.fetchAll(true); };
    $('fdSrc').onclick = function () { renderSrc(); showPanel('feedsrc'); };
    $('fdChips').onclick = function (ev) {
      var el = ev.target.closest ? ev.target.closest('.fdc') : null;
      if (!el) return;
      filter = el.getAttribute('data-f');
      renderList();
    };
    $('fdCats').onclick = function (ev) {
      var el = ev.target.closest ? ev.target.closest('.fdc') : null;
      if (!el) return;
      catF = el.getAttribute('data-c') || '';
      renderList();
    };
    $('fdList').onclick = function (ev) {
      var rp = ev.target.closest ? ev.target.closest('[data-repick]') : null;
      if (rp) { runPicks(); return; }
      var el = ev.target.closest ? ev.target.closest('.fdi,.fdpick') : null;
      if (!el) return;
      openRead(el.getAttribute('data-i'));
    };

    $('frBack').onclick = function () { hidePanel('feedread'); renderList(); };
    $('frStar').onclick = function () {
      var it = itemById(cur);
      if (!it) return;
      it.st = it.st ? 0 : 1;
      save(); renderRead(); renderChips(); badge();
    };
    $('frBody').onclick = function (ev) {
      var a = ev.target.closest ? ev.target.closest('a') : null;
      var href = a && a.getAttribute('href');
      if (href) { ev.preventDefault(); try { XB.openUrl(href); } catch (e) {} }
    };
    $('frTr').onclick = runBody;
    $('fdTrBar').onclick = function (ev) {
      var el = ev.target.closest ? ev.target.closest('[data-tr]') : null;
      if (el) clickTr(el);
    };
    $('frSave').onclick = openSave;
    $('frWeb').onclick = function () {
      var it = itemById(cur);
      if (it && it.u) XB.openUrl(it.u);
    };
    $('frShare').onclick = function () {
      var it = itemById(cur);
      if (!it) return;
      try { XB.copy(it.t + '\n' + (it.u || '')); } catch (e) {}
    };
    $('fsave').onclick = function (ev) {
      var el = ev.target.closest ? ev.target.closest('.fdc') : null;
      if (el) { saveTo(el.getAttribute('data-ty')); return; }
      if (ev.target.className === 'fsmask' || ev.target.id === 'fsCancel') {
        $('fsave').className = '';
      }
    };

    $('fsBack').onclick = function () { hidePanel('feedsrc'); renderList(); };
    $('fsCats').onclick = function (ev) {
      var el = ev.target.closest ? ev.target.closest('.fdc') : null;
      if (!el) return;
      srcCat = el.getAttribute('data-c') || '';
      renderSrc();
    };
    $('fsAdd').onclick = askAdd;
    $('fsAdd2').onclick = askAdd;
    $('fsRec').onclick = function () { renderRec(); showPanel('frec'); };
    $('fsList').onclick = function (ev) {
      var el = ev.target.closest ? ev.target.closest('.fsr') : null;
      if (!el) return;
      toggleFeed(el.getAttribute('data-f'));
    };
    /* 长按一行 = 删掉这个源（不弹窗，能在「推荐」里加回来） */
    var holdTimer = 0, holdEl = null;
    $('fsList').addEventListener('touchstart', function (ev) {
      var el = ev.target.closest ? ev.target.closest('.fsr') : null;
      if (!el) return;
      holdEl = el;
      holdTimer = setTimeout(function () {
        holdTimer = 0;
        delFeed(el.getAttribute('data-f'));
        holdEl = null;
      }, 700);
    }, { passive: true });
    function cancelHold(){ if (holdTimer) { clearTimeout(holdTimer); holdTimer = 0; } }
    $('fsList').addEventListener('touchmove', cancelHold, { passive: true });
    $('fsList').addEventListener('touchend', cancelHold, { passive: true });

    /* 拖动排序（复用 App.Sort） */
    if (App.Sort) {
      App.Sort.bind($('fsList'), {
        row: '.fsr', hold: 420,
        /* 「全部」视图按领域分段，跨段拖没意义；点进某个领域再拖 */
        canDrag: function () { return !!srcCat; },
        onDrop: function () {
          var order = [];
          Array.prototype.forEach.call($('fsList').querySelectorAll('.fsr'), function (r) {
            order.push(r.getAttribute('data-f'));
          });
          saveOrder(order);
        }
      });
    }

    $('frecBack').onclick = function () { hidePanel('frec'); };
    $('frecDone').onclick = function () { hidePanel('frec'); renderSrc(); };
    $('frecList').onclick = function (ev) {
      var el = ev.target.closest ? ev.target.closest('.frc') : null;
      if (!el) return;
      var p = PRESET[+el.getAttribute('data-p')];
      if (!p) return;
      if (addFeed(p.u, p.n, p.cat)) {
        el.querySelector('.add').textContent = '已添加';
        el.querySelector('.add').className = 'add own';
      }
    };
  }


  function badge(){
    var el = $('fdBadge');
    if (!el) return;
    var n = unreadCount();
    el.textContent = n > 99 ? '99+' : (n || '');
    el.style.display = n ? '' : 'none';
  }

  /* 正在读的那篇（对话面板要用它当上下文）；没在读给 null */
  function reading(){
    var it = cur ? itemById(cur) : null;
    return it ? { id: it.id, t: it.title || '', s: it.s || '' } : null;
  }

  App.Feed = {
    init: init, open: open, closeAll: closeAll, badge: badge, reading: reading,
    fetchAll: P.fetchAll, runPicks: runPicks, addFeed: addFeed, mergeFrom: D.mergeFrom,
    /* 给测试用的纯函数 */
    _pure: {
      merge: merge, mergeStored: mergeStored, cap: cap, hash: hash, pickParse: K._pure.pickParse, fixImg: D.fixImg,
      noteText: noteText, timeLabel: timeLabel, unreadCount: unreadCount,
      hostOf: hostOf, itemHtml: itemHtml, parseBili: parseBili, biliName: biliName,
      parseWeibo: parseWeibo, weiboName: weiboName, addWeibo: addWeibo, errText: errText,
      bodyIsWall: bodyIsWall,
      errHuman: errHuman,
      /* 领域相关（v3.24.0） */
      pickBalance: K._pure.pickBalance, pickPrompt: K._pure.pickPrompt, migrate: D.migrate,
      makeFeed: makeFeed, catOf: catOf, preset: PRESET
    }
  };
})(window.App = window.App || {});
