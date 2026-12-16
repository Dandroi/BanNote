/* BanNote · 64-diff —— 改前改后的对照
   给 AI 管理的计划预览用：点「执行」之前先看清它把什么改成了什么。
   出口：App.Diff.{ops, html, stats}
   纯函数，不碰 DOM、不碰数据。 */
(function(App){
  'use strict';
  var esc = App.esc;

  var MAX_CELLS = 250000;   // LCS 表上限，超了就整段替换，别把手机卡死
  var CHEAP = 700;          // 这个长度以内按字对比，最细最好读
  var FOLD = 34;            // 连续没变的超过这么多字就折起来

  /* ---------- 切块 ---------- */
  function byChar(s){ return s.split(''); }

  function bySent(s){
    var out = [], buf = '';
    for (var i = 0; i < s.length; i++){
      var ch = s.charAt(i);
      buf += ch;
      if ('。！？；!?;\n'.indexOf(ch) >= 0){ out.push(buf); buf = ''; }
    }
    if (buf) out.push(buf);
    return out;
  }

  function byLine(s){
    // 换行留在每行末尾，拼回来还是原文
    var a = s.split('\n');
    return a.map(function(x, i){ return i < a.length - 1 ? x + '\n' : x; });
  }

  function tokenize(a, b){
    var big = Math.max(a.length, b.length);
    if (big <= CHEAP) return { lv: 'char', A: byChar(a), B: byChar(b) };
    var sa = bySent(a), sb = bySent(b);
    if (sa.length <= 300 && sb.length <= 300) return { lv: '句', A: sa, B: sb };
    var la = byLine(a), lb = byLine(b);
    if (la.length <= 300 && lb.length <= 300) return { lv: '行', A: la, B: lb };
    return { lv: '句', A: sa.slice(0, 300), B: sb.slice(0, 300) };
  }

  /* ---------- LCS：算出「一样 / 删掉 / 加上」的序列 ---------- */
  function lcs(A, B){
    var n = A.length, m = B.length;
    if (!n || !m || n * m > MAX_CELLS) return null;
    var w = m + 1, dp = new Int32Array((n + 1) * w);
    for (var i = n - 1; i >= 0; i--){
      for (var j = m - 1; j >= 0; j--){
        dp[i * w + j] = (A[i] === B[j])
          ? dp[(i + 1) * w + j + 1] + 1
          : Math.max(dp[(i + 1) * w + j], dp[i * w + j + 1]);
      }
    }
    var out = [], x = 0, y = 0;
    while (x < n && y < m){
      if (A[x] === B[y]) { out.push({ t: '=', s: A[x] }); x++; y++; }
      else if (dp[(x + 1) * w + y] >= dp[x * w + y + 1]) { out.push({ t: '-', s: A[x] }); x++; }
      else { out.push({ t: '+', s: B[y] }); y++; }
    }
    while (x < n) out.push({ t: '-', s: A[x++] });
    while (y < m) out.push({ t: '+', s: B[y++] });
    return out;
  }

  /** 返回 {lv, list}；lv = char/句/行/all/same */
  function ops(a, b){
    a = String(a == null ? '' : a);
    b = String(b == null ? '' : b);
    if (a === b) return { lv: 'same', list: [{ t: '=', s: a }] };
    if (!a) return { lv: 'all', list: [{ t: '+', s: b }] };
    if (!b) return { lv: 'all', list: [{ t: '-', s: a }] };
    var tk = tokenize(a, b);
    var mid = lcs(tk.A, tk.B);
    if (!mid) return { lv: 'all', list: [{ t: '-', s: a }, { t: '+', s: b }] };
    return { lv: tk.lv, list: mid };
  }

  /** 增删了多少字（按 token 累计，句/行级只是估算） */
  function stats(list){
    var add = 0, del = 0;
    (list || []).forEach(function(o){
      if (o.t === '+') add += o.s.length;
      else if (o.t === '-') del += o.s.length;
    });
    return { add: add, del: del };
  }

  function delta(a, b){
    var d = b - a;
    if (!d) return '';
    return '（' + (d > 0 ? '+' : '−') + Math.abs(d) + '）';
  }

  /* ---------- 渲染 ---------- */
  function html(a, b, opt){
    opt = opt || {};
    var max = opt.max || 1200;      // 最多铺多少字的差异，剩下折掉
    a = String(a == null ? '' : a);
    b = String(b == null ? '' : b);
    if (a === b) return '<div class="dfhead">和原来一样，没有变化</div>';

    var r = ops(a, b);
    var lvTxt = r.lv === 'char' ? '字' : (r.lv === '句' ? '句' : '行');
    var head = '<div class="dfhead">原文 ' + a.length + ' 字 → 新文 ' + b.length + ' 字' +
      delta(a.length, b.length) +
      (r.lv === 'all' ? ' · 改动太大，整段替换' : ' · 按' + lvTxt + '对比') + '</div>';

    var list = r.list, parts = [], used = 0, rest = 0;
    for (var i = 0; i < list.length; i++){
      var o = list[i];
      if (o.t === '='){
        var run = '', j = i;
        while (j < list.length && list[j].t === '='){ run += list[j].s; j++; }
        var atHead = (parts.length === 0), atTail = (j >= list.length);
        i = j - 1;
        if (run.length > FOLD){
          parts.push('<span class="dfeq">' +
            (atHead ? esc(run.slice(0, 12)) : '') +
            '…没变 ' + run.length + ' 字…' +
            (atTail ? esc(run.slice(-12)) : '') + '</span>');
        } else {
          parts.push('<span class="dfeq">' + esc(run) + '</span>');
        }
        continue;
      }
      if (used >= max){ rest += o.s.length; continue; }
      used += o.s.length;
      parts.push('<span class="df' + (o.t === '+' ? 'a' : 'd') + '">' + esc(o.s) + '</span>');
    }

    return head + '<div class="dfbody">' + parts.join('') +
      (rest ? '<span class="dfeq">…还有 ' + rest + ' 字差异没展开…</span>' : '') + '</div>';
  }

  App.Diff = { ops: ops, html: html, stats: stats, _tokenize: tokenize };
})(window.App = window.App || {});
