/* 折叠态不许露半行（v3.33.1 回归修复）
   2026-12-05 尺度那批的间距例外表按「选择器里含 .card」匹配，把
   .card .text.fold * 的 margin-bottom:0 !important 改成了 12px、.mdcode 的 padding:0 !important 改成了 12px 16px，
   折叠高度按 6 行算就切在行中间。这里把折叠态的规矩钉死。 */
const fs = require('fs');
const CSS = fs.readFileSync('/workspace/memo-android/assets/app.css', 'utf8').replace(/\/\*.*?\*\//gs, '');
const LIST = fs.readFileSync('/workspace/memo-android/assets/js/30-list.js', 'utf8');

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}

const rules = [];
for (const m of CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)) rules.push([m[1].trim().replace(/\s+/g, ' '), m[2]]);

/* 1. 折叠态所有块：26px 行高 + 上下外边距 0（必须带 !important，压得住 Markdown 自己的排版） */
const star = rules.find(r => r[0] === '.card .text.fold *');
eq('找得到 .card .text.fold * 规则', !!star, true);
if (star) {
  eq('行高统一 26px × 显示系数 !important', /line-height:\s*calc\(26px \* var\(--fx\)\)\s*!important/.test(star[1]), true);
  eq('margin-top 是 0 !important', /margin-top:\s*0\s*!important/.test(star[1]), true);
  eq('margin-bottom 是 0 !important', /margin-bottom:\s*0\s*!important/.test(star[1]), true);
}

/* 2. 折叠态里任何规则都不许再给块加外边距或内边距（行高必须处处相等，cap 才是整行） */
const bad = [];
for (const [sel, body] of rules) {
  if (!sel.startsWith('.card .text.fold')) continue;
  for (const m of body.matchAll(/(?:^|;)\s*(margin-top|margin-bottom|padding)\s*:\s*([^;]+)/g)) {
    if (!/^\s*0(\s*!important)?\s*$/.test(m[2])) bad.push(sel + ' { ' + m[1] + ': ' + m[2].trim() + ' }');
  }
}
eq('折叠态没有非零的 margin/padding', bad.join(' | '), '');

/* 3. 折叠高度必须是行高的整数倍（v3.40.0 起高度写在 CSS 里，JS 只判断要不要露「展开」；
      v3.43.0 起两者都乘 --fx 跟着显示大小缩放） */
const foldRule = rules.find(r => r[0] === '.card .text.fold');
eq('有 .card .text.fold 限高规则', !!foldRule, true);
const mh = foldRule && foldRule[1].match(/max-height:\s*calc\((\d+)px \* var\(--fx\)\)/);
eq('折叠高度是 6 行', mh ? +mh[1] / 26 : -1, 6);
eq('30-list 的 FOLD_CAP 基准跟 CSS 一致', /var FOLD_CAP = (\d+);/.test(LIST) && +LIST.match(/var FOLD_CAP = (\d+);/)[1] === (mh ? +mh[1] : -1), true);
eq('折叠判断走 foldCap()（跟着显示大小缩放）', /scrollHeight > foldCap\(\)/.test(LIST), true);
eq('收起时把 inline max-height 清掉（高度交回 CSS）', /tx\.style\.maxHeight = ''/.test(LIST), true);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
