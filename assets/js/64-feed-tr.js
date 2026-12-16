/* BanNote · 64-feed-tr —— 资讯翻译（标题 / 正文）
   只管三件事：判断哪条是外语、拼提示词发请求、把模型返回的破 JSON 收成能用的数组。
   不碰 DOM（渲染在 68-feed），不直接写 feed.json（改完让 68 存）。

   为什么单独一块：翻译的提示词和解析规则要能单独测，也不该把 68-feed 再撑大。 */
(function(App){
  'use strict';

  var TITLE_BATCH = 30;        /* 一次请求译多少条标题 */
  var BODY_CHARS = 3500;       /* 正文一次最多给多少字 */

  /* ---------- 语言判断（纯函数） ---------- */
  function cjkCount(s){ return (String(s || '').match(/[\u3400-\u9fff]/g) || []).length; }
  function latinCount(s){ return (String(s || '').match(/[A-Za-z]/g) || []).length; }

  /* 中文字符占比低于三成、且英文够多 → 当外语。短标题（少于 8 个字母）不判 */
  function isForeign(s){
    s = String(s || '');
    var c = cjkCount(s), a = latinCount(s);
    if (a < 8) return false;
    return c / (c + a) < 0.3;
  }

  /* 粗估花费（元）：只用来在按钮上给个数，不是账单 */
  function estimate(n, chars){
    if (chars) return Math.max(0.01, chars * 0.000012);
    return Math.max(0.01, (n || 0) * 0.0006);
  }

  /* ---------- 请求 ---------- */
  var SYS = '你是翻译。用户会给一批带编号的英文文本，逐条译成自然、准确的中文。\n' +
    '规则：\n' +
    '- 专有名词、产品名、人名、机构名、论文名保留原文，必要时括号里给中文。\n' +
    '- 标题译短一点（不超过 30 字），不加书名号，不加解释。\n' +
    '- 正文按原文语气翻，不要扩写、不要省略、不要加自己的评论。\n' +
    '- 只输出 JSON 数组，形如 [{"i":1,"z":"译文"}]，不要代码块、不要任何说明。\n' +
    '- 原文没有的信息不要编。';

  function parseArray(s){
    s = String(s || '').trim();
    s = s.replace(/^```[a-zA-Z]*\s*/, '').replace(/```\s*$/, '').trim();
    var a = s.indexOf('['), b = s.lastIndexOf(']');
    if (a < 0 || b <= a) return null;
    try {
      var v = JSON.parse(s.slice(a, b + 1));
      return Array.isArray(v) ? v : null;
    } catch(e) { return null; }
  }

  function clean(z){
    return String(z == null ? '' : z)
      .replace(/^["'“”「」\s]+/, '').replace(/["'“”「」\s]+$/, '')
      .replace(/\s+/g, ' ').trim();
  }

  /* items = [{i, t}] → cb(err, {i: 译文}) */
  function transBatch(items, cb){
    var user = items.map(function(x){ return x.i + '. ' + x.t; }).join('\n');
    App.AI.chat(SYS, user, 2000, function(err, content){
      if (err) { cb(err); return; }
      var arr = parseArray(content);
      if (!arr) { cb('模型返回的不是 JSON'); return; }
      var out = {};
      arr.forEach(function(x){
        if (!x) return;
        var i = +x.i, z = clean(x.z);
        if (i > 0 && z) out[i] = z;
      });
      cb(null, out);
    });
  }

  /* ---------- 标题 ---------- */
  var busyT = 0;

  /* list = [{id, t}]，全部译完再回调；中途某批失败就停在那儿，已成功的照样留 */
  function transTitles(list, onProgress, cb){
    var queue = (list || []).slice();
    var done = 0, total = queue.length, got = {};
    busyT = total || 0;
    if (!total) { cb(null, got); return; }

    function step(){
      if (!queue.length) { busyT = 0; cb(null, got); return; }
      var batch = queue.splice(0, TITLE_BATCH);
      var items = batch.map(function(x, k){ return { i: k + 1, t: x.t }; });
      transBatch(items, function(err, map){
        if (err) { busyT = 0; cb(err, got); return; }
        batch.forEach(function(x, k){
          var z = map[k + 1];
          if (z) { got[x.id] = z; done++; }
        });
        if (onProgress) onProgress(done, total);
        step();
      });
    }
    step();
  }

  /* ---------- 正文 ---------- */
  /* blocks = ['段落1', '段落2', ...] → cb(err, {list:[译文...], done, total}) */
  function transBlocks(blocks, cb){
    var all = (blocks || []).map(function(s){ return String(s || '').trim(); });
    var used = [], chars = 0, cut = all.length;
    for (var i = 0; i < all.length; i++) {
      var n = all[i].length;
      if (chars + n > BODY_CHARS) { cut = i; break; }
      used.push(all[i]); chars += n;
    }
    if (!used.length) { cb('正文是空的'); return; }

    var user = used.map(function(s, k){ return '[' + (k + 1) + ']\n' + s; }).join('\n\n');
    App.AI.chat(SYS, user, 4000, function(err, content){
      if (err) { cb(err); return; }
      var arr = parseArray(content);
      if (!arr) { cb('模型返回的不是 JSON'); return; }
      var out = [];
      arr.forEach(function(x){
        if (!x) return;
        var k = +x.i, z = clean(x.z);
        if (k > 0 && z) out[k - 1] = z;
      });
      cb(null, { list: out, done: used.length, total: all.length });
    });
  }

  function isBusy(){ return busyT > 0; }
  function busyCount(){ return busyT; }

  App.FeedTr = {
    isForeign: isForeign, estimate: estimate,
    transTitles: transTitles, transBlocks: transBlocks,
    isBusy: isBusy, busyCount: busyCount,
    _parse: parseArray, _clean: clean, SYS: SYS
  };
})(window.App = window.App || {});
