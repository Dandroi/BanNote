/* BanNote · 61-feed-data —— 资讯的数据层
   只管：常量表、纯函数、feed.json 的读写 / 合并 / 裁剪 / 未读、后台任务包合并。
   不碰 DOM、不发请求（抓取在 62，AI 精选在 63，界面在 68）。
   数据一变就 save() → emit()；谁要重画谁自己 App.FeedData.onChange(fn)。 */
(function(App){
  'use strict';
  var S = App.State;
  var dayKey = App.dayKey, hhmm = App.hhmm;

  var MAX_PER_FEED = 40;      // 每个源留多少条
  var MAX_TOTAL = 900;        // 总共留多少条
  var MAX_AGE = 30 * 86400000;
  var PICK_MIN = 6;           // 今天少于这么多条就不跑精选
  var PICK_MAX = 10;          // 精选最多几条
  var PICK_TECH_MAX = 3;      // 科技类最多几条（别让科技把别的领域挤没）
  var CATS = ['科技', '商业', '国际', '科学', '生活', '其他'];

  /* 预置信源：都是实测能抓的 RSS / Atom 地址；cat 是领域。
     加新源先在工作区真发一次请求，别凭印象抄地址。 */
  var PRESET = [
    /* 科技 —— 原来的 14 个 */
    { n: '少数派', u: 'https://sspai.com/feed', cat: '科技' },
    { n: '阮一峰的网络日志', u: 'https://www.ruanyifeng.com/blog/atom.xml', cat: '科技' },
    { n: 'V2EX', u: 'https://www.v2ex.com/index.xml', cat: '科技' },
    { n: '机核', u: 'https://www.gcores.com/rss', cat: '科技' },
    { n: '爱范儿', u: 'https://www.ifanr.com/feed', cat: '科技' },
    { n: '小众软件', u: 'https://www.appinn.com/feed/', cat: '科技' },
    { n: '掘金', u: 'https://juejin.cn/rss', cat: '科技' },
    { n: '极客公园', u: 'https://www.geekpark.net/rss', cat: '科技' },
    { n: 'Hacker News', u: 'https://hnrss.org/frontpage', cat: '科技' },
    { n: 'The Verge', u: 'https://www.theverge.com/rss/index.xml', cat: '科技' },
    { n: 'Solidot', u: 'https://www.solidot.org/index.rss', cat: '科技' },
    { n: 'IT之家', u: 'https://www.ithome.com/rss/', cat: '科技' },
    { n: '量子位', u: 'https://www.qbitai.com/feed', cat: '科技' },
    { n: '数字生命卡兹克', u: 'https://decemberpei.cyou/rssbox/wechat-shuzishengmingkazike.xml', cat: '科技' },
    /* 商业 */
    { n: '界面新闻', u: 'https://a.jiemian.com/index.php?m=article&a=rss', cat: '商业' },
    { n: 'FT中文网', u: 'https://www.ftchinese.com/rss/feed', cat: '商业', px: 1 },
    { n: '澎湃新闻', u: 'https://feedx.net/rss/thepaper.xml', cat: '商业', ib: 'https://imgpai.thepaper.cn', px: 1 },
    /* 国际 */
    { n: 'BBC 中文', u: 'https://feeds.bbci.co.uk/zhongwen/simp/rss.xml', cat: '国际', px: 1 },
    { n: '纽约时报中文网', u: 'https://cn.nytimes.com/rss/', cat: '国际', px: 1 },
    { n: '德国之声中文', u: 'https://rss.dw.com/rdf/rss-chi-all', cat: '国际', px: 1 },
    /* 科学（英文，手机端要挂代理） */
    { n: 'Nature', u: 'https://www.nature.com/nature.rss', cat: '科学', px: 1 },
    { n: 'ScienceDaily', u: 'https://www.sciencedaily.com/rss/top/science.xml', cat: '科学' },
    { n: 'Nautilus', u: 'https://nautil.us/feed/', cat: '科学', px: 1 },
    { n: 'Quanta', u: 'https://www.quantamagazine.org/feed/', cat: '科学' },
    /* 生活 / 心理（公众号转的 RSS，只留最新几篇） */
    { n: 'Voicer', u: 'https://decemberpei.cyou/rssbox/wechat-voicer.xml', cat: '生活' },
    { n: '利维坦', u: 'https://decemberpei.cyou/rssbox/wechat-liweitan.xml', cat: '生活' },
    { n: 'KnowYourself', u: 'https://decemberpei.cyou/rssbox/wechat-knowyourself.xml', cat: '生活' }
  ];
  /* 老数据升到 v2 时自动挂上的新领域源里，默认开哪几个 */
  var NEW_ON = ['界面新闻', 'BBC 中文', '纽约时报中文网'];
  /* B站没有开放接口，走 RSSHub 的 /bilibili/user/video/:uid；公共实例轮着试 */
  var HUBS = [
    'https://rsshub.ktachibana.party',
    'https://rsshub.isrss.com',
    'https://rsshub.liumingye.cn',
    'https://rsshub.app'
  ];
  var FIRST_ON = ['少数派', '阮一峰的网络日志', 'V2EX', '机核'];


  var htmlWait = {};        // 刚抓到、还没落盘的 HTML（源|id → html）

  /* ---------- 小工具 ---------- */

  function hash(s){
    var h = 5381;
    s = String(s || '');
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }
  function hostOf(u){
    var m = String(u || '').match(/^https?:\/\/([^\/?#]+)/i);
    return m ? m[1].replace(/^www\./, '') : '';
  }

  /* 图片地址洗一遍。源里的地址常常是坏的：
       · https:https://img.xx/a.jpg            协议套了两层（界面新闻）
       · https://a.jiemian.com/https:https://… 真地址被拼在源域名后面
       · data:image/gif;base64,…               1 像素占位图（澎湃的懒加载）
     洗不干净或本来就是占位图的，返回空串，宁可不显示也不留碎图。 */
  function fixImg(u){
    u = String(u || '').trim();
    for (var i = 0; i < 4 && u; i++) {
      var l = u.toLowerCase();
      if (/^(data|javascript|vbscript|blob|file):/.test(l) || l.charAt(0) === '#') return '';
      if (/^https?:(https?:\/\/)/.test(l)) { u = u.slice(u.indexOf(':') + 1); continue; }
      var k = l.indexOf('/https:'), k2 = l.indexOf('/http:');
      if (k2 >= 0 && (k < 0 || k2 < k)) k = k2;
      if (k > 8) { u = u.slice(k + 1); continue; }
      if (l.indexOf('/data:') > 8) return '';      /* 占位图被拼在了源域名后面 */
      break;
    }
    if (u.indexOf('//') === 0) u = 'https:' + u;
    return u;
  }
  function fixItem(it){
    var g = fixImg(it.img);
    if (g !== (it.img || '')) it.img = g;
    return it;
  }

  function feedById(id){
    var l = S.feed.feeds;
    for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i];
    return null;
  }
  function itemById(id){
    var l = S.feed.items;
    for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i];
    return null;
  }
  function timeLabel(ts){
    var now = Date.now(), d = now - ts;
    if (!ts) return '';
    if (d < 60000) return '刚刚';
    if (d < 3600000) return Math.floor(d / 60000) + ' 分钟前';
    if (dayKey(ts) === dayKey(now)) return Math.floor(d / 3600000) + ' 小时前';
    if (dayKey(ts) === dayKey(now - 86400000)) return '昨天 ' + hhmm(ts);
    var dt = new Date(ts);
    return (dt.getMonth() + 1) + '月' + dt.getDate() + '日';
  }
  function parseBili(v){
    var t = String(v || '').trim();
    var m = t.match(/space\.bilibili\.com\/(\d+)/i) || t.match(/^(\d{3,12})$/);
    return m ? m[1] : '';
  }
  /* 微博只认链接：纯数字跟 B站 UID 分不开，纯数字一律先当 B站
     weibo.com/u/123、weibo.com/123、m.weibo.cn/u/123、m.weibo.cn/profile/123 */
  function parseWeibo(v){
    var t = String(v || '').trim();
    var m = t.match(/weibo\.c(?:om|n)\/(?:u\/|profile\/)?(\d{5,16})/i);
    return m ? m[1] : '';
  }
  function weiboName(t){
    return String(t || '').replace(/\s*的\s*微博\s*$/, '').trim();
  }
  function biliName(t){
    return String(t || '').replace(/\s*的\s*bilibili\s*(空间|视频|投稿)\s*$/, '').trim();
  }
  function errHuman(e){
    e = String(e || '');
    if (!e) return '抓取失败';
    if (/Unexpected|XmlPullParser|START_DOCUMENT/i.test(e)) return '返回的不是 RSS（站点挡了）';
    if (/SocketTimeout|timeout|timed out/i.test(e)) return '连接超时';
    if (/UnknownHost|Failed to connect|HTTP 0|没连上/i.test(e)) return '没连上';
    if (/HTTP 40[13]/.test(e)) return '站点不让抓（40x）';
    if (/中转站都没响应/.test(e)) return 'B站中转站都没响应';
    return e.length > 36 ? e.slice(0, 36) + '…' : e;
  }
  function feedSub(f){
    if (f.kind === 'bili') return 'B站 · UID ' + f.mid;
    if (f.kind === 'weibo') return '微博 · UID ' + f.uid;
    return hostOf(f.url) || f.url;
  }
  function srcName(it){
    var f = feedById(it.f);
    return f ? f.name : '资讯';
  }

  /* ---------- 数据 ---------- */

  function defaultFeeds(){
    return PRESET.filter(function(p){ return FIRST_ON.indexOf(p.n) >= 0; })
      .map(function(p){ return makeFeed(p.n, p.u, true, p.cat, p.ib); });
  }
  function makeFeed(name, url, on, cat, ib){
    var f = { id: 'f' + hash(url), name: name || hostOf(url) || url, url: url, cat: cat || '其他',
      site: '', on: on !== false, ok: 0, err: '' };
    if (ib) f.ib = ib;                 /* 图片单独放在别的域名上的源（如澎湃） */
    return f;
  }
  function catOf(f){
    return (f && f.cat) || '其他';
  }
  /* v1 → v2：给老源补领域；把商业/国际/科学/生活的源挂进来（科技的不自动塞，留给「推荐」） */
  function migrate(d){
    var byUrl = {}, byName = {};
    PRESET.forEach(function(p){ byUrl[p.u] = p.cat; byName[p.n] = p.cat; });
    d.feeds.forEach(function(f){
      f.cat = byUrl[f.url] || byName[f.name] || f.cat || (f.kind === 'bili' ? '科技' : '其他');
    });
    var has = {};
    d.feeds.forEach(function(f){ has[f.url] = 1; });
    PRESET.forEach(function(p){
      if (has[p.u] || p.cat === '科技') return;
      d.feeds.push(makeFeed(p.n, p.u, NEW_ON.indexOf(p.n) >= 0, p.cat, p.ib));
    });
  }

  function load(){
    var d = null;
    try { d = App.Store.readJson('feed.json', null); } catch (e) { d = null; }
    if (!d || !(d.feeds instanceof Array)) {
      d = { v: 3, feeds: defaultFeeds(), items: [], picks: null, last: 0 };
      try { App.Store.writeJson('feed.json', d); } catch (e) {}
    }
    d.items = d.items instanceof Array ? d.items : [];
    d.feeds = d.feeds instanceof Array ? d.feeds : [];
    d.picks = d.picks || null;
    if (!d.v || d.v < 2) {
      migrate(d);
      d.v = 2;
      try { App.Store.writeJson('feed.json', d); } catch (e) {}
    }
    if (d.v < 3) {
      /* v3：把图地址按现在的规则重洗一遍（老数据里全是 https:https:// 这种坏地址），
         洗空的等下次抓取补回来；正文缓存里也是坏图，直接丢掉重抓 */
      PRESET.forEach(function (p) {
        if (!p.ib) return;
        d.feeds.forEach(function (f) { if (f.url === p.u && !f.ib) f.ib = p.ib; });
      });
      d.items.forEach(fixItem);
      d.v = 3;
      d.last = 0;
      try { XB.clearDir('feed'); } catch (e) {}
      try { App.Store.writeJson('feed.json', d); } catch (e) {}
    }
    d.items.forEach(fixItem);
    S.feed = d;
  }
  function save(){
    try { App.Store.writeJson('feed.json', S.feed); } catch (e) {}
    emit();
  }

  /* 后台任务抓回来的：合并进正式数据，然后删文件 */
  function absorbJob(){
    var raw = '';
    try { raw = XB.readText('feed-job.json') || ''; } catch (e) { return 0; }
    if (!raw) return 0;
    var pack = null;
    try { pack = JSON.parse(raw); } catch (e) { pack = null; }
    var added = 0;
    if (pack && pack.items instanceof Array) {
      added = merge(pack.items);
      if (pack.feeds) pack.feeds.forEach(function (f) {
        var x = feedById(f.id);
        if (x && f.ok) x.ok = f.ok;
      });
      if (pack.errs) {
        Object.keys(pack.errs).forEach(function (id) {
          var x = feedById(id);
          if (x) x.err = '上次自动抓取出错';
        });
      }
    }
    try { XB.delFile('feed-job.json'); } catch (e) {}
    if (added) { cap(); save(); }
    return added;
  }

  /* 合并：按 源|id 去重，保留已读/收藏状态 */
  function merge(list){
    var byKey = {}, added = 0;
    S.feed.items.forEach(function (i) { byKey[i.f + '|' + i.id] = i; });
    list.forEach(function (o) {
      if (!o || !o.id || !o.title) return;
      var fid = o.f || '', k = fid + '|' + o.id;
      var old = byKey[k];
      if (old) {
        if (!old.u && o.url) old.u = o.url;
        if (!old.s && o.desc) old.s = o.desc;
        if (!old.ts && o.ts) old.ts = o.ts;
        var gi = fixImg(o.img);
        if (!old.img && gi) old.img = gi;
        return;
      }
      byKey[k] = {
        id: String(o.id), f: fid, t: String(o.title),
        u: o.url || '', s: o.desc || '', ts: o.ts || Date.now(),
        img: fixImg(o.img), rd: 0, st: 0
      };
      if (o.html && o.html.length > 60) htmlWait[k] = o.html;
      added++;
    });
    S.feed.items = Object.keys(byKey).map(function (k) { return byKey[k]; });
    return added;
  }

  /* 每个源留 60 条、总共 500 条；太老的已读条目清掉 */
  function cap(){
    var byFeed = {}, now = Date.now();
    S.feed.items.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
    var keep = [];
    for (var i = 0; i < S.feed.items.length; i++) {
      var it = S.feed.items[i];
      var n = byFeed[it.f] = (byFeed[it.f] || 0) + 1;
      if (n > MAX_PER_FEED) continue;
      if (now - (it.ts || 0) > MAX_AGE && it.rd && !it.st) continue;
      keep.push(it);
      if (keep.length >= MAX_TOTAL) break;
    }
    S.feed.items = keep;
  }

  function unreadCount(){
    var on = {};
    S.feed.feeds.forEach(function (f) { if (f.on) on[f.id] = 1; });
    var n = 0;
    S.feed.items.forEach(function (i) { if (!i.rd && on[i.f]) n++; });
    return n;
  }

  function mergeStored(list){
    var have = {}, added = 0;
    S.feed.items.forEach(function(i){ have[i.f + '|' + i.id] = 1; });
    list.forEach(function(o){
      if (!o || !o.id || !o.t) return;
      var k = (o.f || '') + '|' + o.id;
      if (have[k]) return;
      var nw = {
        id: String(o.id), f: o.f || '', t: String(o.t),
        u: o.u || '', s: o.s || '', ts: +o.ts || Date.now(),
        img: fixImg(o.img), rd: o.rd ? 1 : 0, st: o.st ? 1 : 0
      };
      /* 译文跟着备份走：换设备不用重新花钱译一遍 */
      if (o.tr) nw.tr = String(o.tr);
      if (o.trb && typeof o.trb === 'object' && Array.isArray(o.trb.list)) nw.trb = o.trb;
      S.feed.items.push(nw);
      have[k] = 1; added++;
    });
    return added;
  }

  /* 导入备份用：信源按 id 补（本地有的不动），条目走 mergeStored + cap，精选取新的那份。
     故意不带 err / last —— 新设备上「上次抓取出错」没意义，让它自己抓一次。 */
  function mergeFrom(src){
    var r = { feeds: 0, items: 0, picks: false };
    if (!src || !(src.feeds instanceof Array)) return r;
    ensure();
    var d = S.feed, have = {};
    d.feeds.forEach(function(f){ have[f.id] = 1; });
    src.feeds.forEach(function(f){
      if (!f || !f.url) return;
      var id = String(f.id || ('f' + hash(f.url)));
      if (have[id]) return;
      var nf = makeFeed(f.name, f.url, f.on !== false, f.cat, f.ib);
      nf.id = id;                     /* 跟备份里的条目对得上：条目靠 f 挂源 */
      nf.ok = 0; nf.err = '';
      d.feeds.push(nf);
      have[id] = 1; r.feeds++;
    });
    if (src.items instanceof Array) r.items = mergeStored(src.items);
    var sp = (src.picks && typeof src.picks === 'object') ? src.picks : null;
    if (sp && Array.isArray(sp.ids) && sp.ids.length
        && (!d.picks || (+sp.ts || 0) > (+d.picks.ts || 0))) {
      d.picks = { d: sp.d, ids: sp.ids.slice(), why: sp.why || {}, ts: +sp.ts || 0 };
      r.picks = true;
    }
    if (r.feeds || r.items || r.picks) { cap(); save(); }
    return r;
  }


  /* ---------- 今日精选的查询（纯数据） ---------- */

  function todayItems(){
    var k = dayKey(Date.now());
    var on = {};
    S.feed.feeds.forEach(function (f) { if (f.on) on[f.id] = 1; });
    return S.feed.items.filter(function (i) {
      return on[i.f] && dayKey(i.ts) === k;
    }).sort(function (a, b) { return b.ts - a.ts; });
  }
  function hasPicks(){
    return S.feed.picks && S.feed.picks.d === dayKey(Date.now())
      && S.feed.picks.ids && S.feed.picks.ids.length;
  }

  /* ---------- 变更通知 / 懒加载 / 待落盘正文 ---------- */

  var subs = [];
  function onChange(fn){ subs.push(fn); }
  function emit(){ for (var i = 0; i < subs.length; i++) { try { subs[i](); } catch(e) {} } }

  var loaded = false;
  function ensure(){ if (!loaded) { load(); loaded = true; } }

  /* 抓取时 RSS 自带的全文先挂在这，等界面打开那条时再落盘（取一次就删） */
  function takeHtml(fid, id){
    var k = fid + '|' + id, v = htmlWait[k];
    if (v != null) delete htmlWait[k];
    return v || '';
  }

  App.FeedData = {
    ensure: ensure, load: load, save: save, onChange: onChange, emit: emit,
    merge: merge, mergeStored: mergeStored, mergeFrom: mergeFrom, cap: cap, absorbJob: absorbJob,
    hash: hash, hostOf: hostOf, fixImg: fixImg, fixItem: fixItem,
    feedById: feedById, itemById: itemById, timeLabel: timeLabel,
    parseBili: parseBili, biliName: biliName, parseWeibo: parseWeibo, weiboName: weiboName,
    errHuman: errHuman,
    feedSub: feedSub, srcName: srcName, catOf: catOf, makeFeed: makeFeed,
    defaultFeeds: defaultFeeds, migrate: migrate, unreadCount: unreadCount,
    todayItems: todayItems, hasPicks: hasPicks, takeHtml: takeHtml,
    PRESET: PRESET, CATS: CATS, HUBS: HUBS, NEW_ON: NEW_ON, FIRST_ON: FIRST_ON,
    MAX_PER_FEED: MAX_PER_FEED, MAX_TOTAL: MAX_TOTAL, MAX_AGE: MAX_AGE,
    PICK_MIN: PICK_MIN, PICK_MAX: PICK_MAX, PICK_TECH_MAX: PICK_TECH_MAX
  };
})(window.App = window.App || {});
