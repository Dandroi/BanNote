/* BanNote · 63-feed-pick —— 资讯的今日精选（AI）
   只管：什么时候自动跑、提示词、解析、领域配额兜底。
   挑完写进数据层就 save()（内含通知），不认识 DOM、不认识 68。 */
(function(App){
  'use strict';
  var S = App.State;
  var D = App.FeedData;
  var toast = App.toast;
  var dayKey = App.dayKey;

  var PICK_MIN = D.PICK_MIN, PICK_MAX = D.PICK_MAX, PICK_TECH_MAX = D.PICK_TECH_MAX;
  var picking = false, pickTried = '';

  function isPicking(){ return picking; }

  function aiReady(){
    try {
      var c = App.AI.cfg();
      return !!(c && c.url && c.key && c.model);
    } catch (e) { return false; }
  }
  function maybePick(){
    var k = dayKey(Date.now());
    if (picking || pickTried === k) return;
    if (D.hasPicks() || !aiReady()) return;
    if (D.todayItems().length < PICK_MIN) return;
    pickTried = k;
    runPicks();
  }

  function pickPrompt(items){
    var sys = '你是一个资讯筛选助手。下面是用户今天的新文章，每条前面标了领域和来源。' +
      '请挑出他最值得读的 8~10 条，规则：' +
      '①科技类最多 3 条；②商业、国际、科学、生活这几类，只要今天有内容，每类至少挑 1 条；' +
      '③宁缺毋滥，别为了凑数选平庸的；④每条给一句不超过 28 字的中文理由，说清为什么值得看，别复述标题。' +
      '只输出 JSON 数组，格式 [{"i":1,"why":"..."}]，不要任何多余文字。';
    var lines = items.map(function (it, n) {
      var s = it.s ? it.s.replace(/\s+/g, ' ').slice(0, 90) : '';
      return (n + 1) + '. [' + D.catOf(D.feedById(it.f)) + '][' + D.srcName(it) + '] ' +
        it.t + (s ? ' — ' + s : '');
    });
    return { sys: sys, user: lines.join('\n') };
  }

  function pickParse(text){
    var out = [], m = String(text || '').match(/\[[\s\S]*\]/);
    if (m) {
      try {
        var arr = JSON.parse(m[0]);
        if (arr instanceof Array) {
          arr.forEach(function (o) {
            if (o && o.i) out.push({ i: +o.i, why: String(o.why || '').slice(0, 60) });
          });
        }
      } catch (e) {
        /* 模型偶尔会在 JSON 里多写逗号：先去掉再试，还不行就逐对象兜底 */
        try {
          var arr2 = JSON.parse(m[0].replace(/,\s*([\]}])/g, '$1'));
          if (arr2 instanceof Array) {
            arr2.forEach(function (o) {
              if (o && o.i) out.push({ i: +o.i, why: String(o.why || '').slice(0, 60) });
            });
            return out;
          }
        } catch (e2) {}
        var re = /\{[^{}]*\}/g, mm;
        while ((mm = re.exec(m[0]))) {
          try {
            var o = JSON.parse(mm[0]);
            if (o && o.i) out.push({ i: +o.i, why: String(o.why || '').slice(0, 60) });
          } catch (e2) {}
        }
      }
    }
    return out;
  }
  /* 精选配额兜底：科技最多 PICK_TECH_MAX 条；某个领域今天有内容却一条没选，补它最新的一条。
     items 是按时间倒序的候选，arr 是模型回的 [{i, why}]（i 从 1 起）。 */
  function pickBalance(items, arr){
    var out = [], seen = {}, tech = 0;
    (arr || []).forEach(function (x) {
      var it = items[x.i - 1];
      if (!it || seen[it.id]) return;
      var c = D.catOf(D.feedById(it.f));
      if (c === '科技') {
        if (tech >= PICK_TECH_MAX) return;
        tech++;
      }
      seen[it.id] = 1;
      out.push({ i: x.i, why: x.why || '', cat: c });
    });
    out = out.slice(0, PICK_MAX);
    var have = {}, probed = {};
    out.forEach(function (o) { have[o.cat] = 1; });
    items.forEach(function (it, n) {
      var c = D.catOf(D.feedById(it.f));
      if (c === '科技' || have[c] || probed[c]) return;
      probed[c] = 1;
      seen[it.id] = 1;
      if (out.length >= PICK_MAX) out.pop();
      out.push({ i: n + 1, why: '', cat: c });
    });
    return out;
  }

  function runPicks(){
    var items = D.todayItems().slice(0, 40);
    if (items.length < 3) { toast('今天还没什么新内容'); return; }
    if (!aiReady()) { toast('先在「AI 连接」里配好模型'); return; }
    picking = true;
    D.emit();
    var p = pickPrompt(items);
    App.AI.chat(p.sys, p.user, 2000, function (err, out) {
      picking = false;
      if (err) { toast('精选取失败：' + String(err).slice(0, 40)); D.emit(); return; }
      var arr = pickBalance(items, pickParse(out));
      var ids = [], why = {};
      arr.forEach(function (x) {
        var it = items[x.i - 1];
        if (!it) return;
        if (ids.indexOf(it.id) >= 0) return;
        ids.push(it.id);
        if (x.why) why[it.id] = x.why;
      });
      if (!ids.length) {
        toast('没挑出合适的，晚点再试');
        D.emit();
        return;
      }
      S.feed.picks = { d: dayKey(Date.now()), ids: ids, why: why, ts: Date.now() };
      D.save();
    });
  }

  App.FeedPick = {
    maybePick: maybePick, runPicks: runPicks, isPicking: isPicking, aiReady: aiReady,
    _pure: { pickPrompt: pickPrompt, pickParse: pickParse, pickBalance: pickBalance }
  };
})(window.App = window.App || {});
