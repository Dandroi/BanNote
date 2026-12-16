/* BanNote · 62-feed-pull —— 资讯的抓取调度
   只管：拉一个源（B站要换中转站）、失败重试、并发抓一批、接 Java 的回调。
   数据读写全走 App.FeedData，抓完只 save()/cap()，界面靠 FeedData 的 emit 自己重画；
   这个文件不认识任何 DOM、不认识 68。 */
(function(App){
  'use strict';
  var S = App.State;
  var D = App.FeedData;
  var toast = App.toast;

  var HUBS = D.HUBS;         // RSSHub 公共实例（B站 / 微博 都轮着试）
  var fetching = false;
  var wait = {}, seq = 0;    // 请求号 → 回调（抓源和抓正文共用）

  function track(cb){ var rid = 'r' + (++seq); wait[rid] = cb; return rid; }
  function untrack(rid){ delete wait[rid]; }
  function isFetching(){ return fetching; }

  /* ---------- 抓取 ---------- */

  /* 拉一个源。B站源会依次换 RSSHub 实例，成功那个记住 */
  /* 失败隔 1.2 秒再试一次：站点偶发抽风很常见 */
  function pullRetry(f, cb){
    pull(f, function (code, data, err) {
      if (data && data.items && data.items.length) { cb(code, data, err); return; }
      setTimeout(function () { pull(f, cb); }, 1200);
    });
  }

  /* RSS 的 channel 标题转成源名字：B站「xx的bilibili空间」、微博「xx的微博」 */
  function titleOf(f, t){
    if (f.kind === 'weibo') return D.weiboName(t);
    return D.biliName(t) || t;
  }

  /* 走 RSSHub 的源（B站 / 微博）：只是路径不同，都是「换个实例再试」 */
  function hubRoute(f){
    if (f.kind === 'bili') return '/bilibili/user/video/' + f.mid;
    if (f.kind === 'weibo') return '/weibo/user/' + f.uid;
    return '';
  }

  function pull(f, cb){
    var route = hubRoute(f);
    if (!route) {
      var rid0 = 'r' + (++seq);
      wait[rid0] = cb;
      try { XB.rssFetch(rid0, f.url, f.ib || ''); }
      catch (e) { delete wait[rid0]; cb(-1, null, '请求没发出去'); }
      return;
    }
    var start = Math.max(0, HUBS.indexOf(f.hub || ''));
    var k = 0;
    function next(){
      if (k >= HUBS.length) { cb(-1, null, '中转站都没响应'); return; }
      var hub = HUBS[(start + k) % HUBS.length];
      k++;
      var rid = 'r' + (++seq);
      wait[rid] = function (code, data, err) {
        if (data && data.items && data.items.length) {
          f.hub = hub;
          f.url = hub + route;
          cb(code, data, err);
        } else {
          next();
        }
      };
      try { XB.rssFetch(rid, hub + route, ''); }
      catch (e) { delete wait[rid]; next(); }
    }
    next();
  }

  function fetchAll(manual){
    if (fetching) return;
    D.ensure();
    var list = S.feed.feeds.filter(function (f) { return f.on; });
    if (!list.length) { if (manual) toast('还没有信源，先去「信源」加两个'); return; }
    fetching = true;
    D.emit();
    var left = list.length, added = 0, failed = 0, finished = false;

    function finish(){
      if (finished) return;
      finished = true;
      fetching = false;
      D.cap();
      S.feed.last = Date.now();
      D.save();
      if (manual) {
        if (added) toast('抓到 ' + added + ' 条新的');
        else if (failed) toast('没抓到新内容，' + failed + ' 个源出错');
        else toast('已经是最新的了');
      }
      if (App.FeedPick) App.FeedPick.maybePick();
    }
    var guard = setTimeout(finish, 95000);

    list.forEach(function (f) {
      /* 单个源炸了只算它一个失败，不许把整批拖死（fetching 卡住的话刷新键就废了） */
      function done(code, data, err) {
        if (data && data.items) {
          data.items.forEach(function (o) { o.f = f.id; });
          var n = D.merge(data.items);
          added += n;
          var tn = titleOf(f, data.title);
          if (tn && (!f.name || f.name === D.hostOf(f.url) || /^(B站 UP |微博 )/.test(f.name))) f.name = tn;
          if (!f.site && data.site) f.site = data.site;
          f.ok = Date.now(); f.err = '';
        } else {
          failed++;
          f.err = D.errHuman(err || ('HTTP ' + code));
        }
        if (--left <= 0) { clearTimeout(guard); finish(); }
      }
      try { pullRetry(f, done); }
      catch (e) { done(-1, null, String((e && e.message) || e)); }
    });
  }

  /* 刚加的源立刻拉一次：成功就改名/记站点，失败就把这个源撤掉 */
  function fetchOne(f){
    D.ensure();
    pull(f, function (code, data, err) {
      if (data && data.items && data.items.length) {
        var tn = titleOf(f, data.title);
        if (tn && (!f.name || f.name === D.hostOf(f.url) || /^(B站 UP |微博 )/.test(f.name))) f.name = tn;
        if (data.site) f.site = data.site;
        data.items.forEach(function (o) { o.f = f.id; });
        D.merge(data.items);
        f.ok = Date.now(); f.err = '';
        D.cap(); D.save();
        toast('「' + f.name + '」加好了');
      } else {
        S.feed.feeds = S.feed.feeds.filter(function (x) { return x.id !== f.id; });
        D.save();
        toast('抓不到这个地址：' + (err || ('HTTP ' + code)));
      }
    });
  }

  window.__rssCb = function (reqId, code, json, err) {
    var cb = wait[reqId];
    if (!cb) return;
    delete wait[reqId];
    var data = null;
    try { data = JSON.parse(json || '{}'); } catch (e) { data = null; }
    cb(code, data, err);
  };

  window.__rssArtCb = function (reqId, code, text, err) {
    var cb = wait[reqId];
    if (!cb) return;
    delete wait[reqId];
    cb(code, text, err);
  };

  App.FeedPull = {
    fetchAll: fetchAll, fetchOne: fetchOne, pull: pull,
    track: track, untrack: untrack, isFetching: isFetching
  };
})(window.App = window.App || {});
