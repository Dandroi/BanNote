/* 返回键顺序：盖在上面的那层必须先关（z-index 大的先关）
   这条规则以前没人管，2026-12-03 就出过「笔记预览开着，返回把底下的 AI 管理关了」 */
const fs = require('fs');
const CSS = '/workspace/memo-android/assets/app.css';
const INIT = '/workspace/memo-android/assets/js/80-init.js';

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}

// ---- 1. 从 app.css 收 z-index（同一选择器组里的每个 #id 都算） ----
const css = fs.readFileSync(CSS, 'utf8');
const z = {};
for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const sel = m[1], body = m[2];
  const zm = body.match(/z-index\s*:\s*(-?\d+)/);
  if (!zm) continue;
  const n = parseInt(zm[1], 10);
  for (const idm of sel.matchAll(/#([A-Za-z0-9_]+)/g)) {
    z[idm[1]] = n;                 // 取最后一条：CSS 里后写的覆盖先写的（以前取第一条，
                                   // #talkview 在组规则里先被记成 76，78 那条永远读不到 → 假绿）
  }
}

// ---- 2. 从 __handleBack 里按顺序抠出判过的 id ----
const src = fs.readFileSync(INIT, 'utf8');
const a = src.indexOf('window.__handleBack = function(){');
const b = src.indexOf('\n  };', a);
eq('找得到 __handleBack', a > 0 && b > a, true);
const body = src.slice(a, b);
const order = [];
for (const m of body.matchAll(/(?:\$\(|App\.isOpen\()'([A-Za-z0-9_]+)'/g)) {   // v3.30.0 起面板开没开走 App.isOpen
  if (order.indexOf(m[1]) < 0) order.push(m[1]);
}
eq('顺序里有 notepop', order.indexOf('notepop') >= 0, true);

const PANEL_Z = 76;   // 全屏面板那一档（app.css 里 #insview,… 那条）

// ---- 3. 盖在面板上面的弹出层，必须排在任何面板前面 ----
const panels = ['mgview','insview','insresult','insrun','inshist','insedit','settingsview',
  'pmview','pmedit','naiview','artview','chatview','typeview','typeedit','bgview','themeview',
  'profileview'];
/* 面板自己不算「浮在面板上面的层」，不然会出现「mgview 比 mgview 先关」这种蠢断言 */
const ALL_PANELS = new Set(['insview','insrun','insedit','inshist','profileview','settingsview',
  'chatview','talkview','insresult','mgview','typeview','typeedit','naiview','selview','pmview',
  'pmedit','artview','themeview','bgview','stlv','stres','sthist','feedview','feedread','feedsrc','frec']);
const above = order.filter(id => (z[id] || 0) > PANEL_Z && !ALL_PANELS.has(id));
eq('高于面板的层就这 6 个', above.join(','), 'askbox,shareview,fsave,napick,notepop,citepop');
for (const p of panels) {
  if (!(p in z)) { console.log('   （跳过，css 里没量到 z-index）', p); continue; }
  const pi = order.indexOf(p);
  if (pi < 0) { eq('返回键里要处理 ' + p, false, true); continue; }
  above.forEach(id => {
    eq(id + ' 比 ' + p + ' 先关', order.indexOf(id) < pi, true);
  });
}

// ---- 4. 这几个之间的相对顺序也要按 z 来 ----
// AI 沉淀那三个面板（stlv/stres/sthist）统一交给 App.Settle.back() 判
const settleAt = body.indexOf('App.Settle.back()');
eq('沉淀面板由 App.Settle.back() 处理', settleAt > 0, true);
eq('沉淀面板在 notepop 之后才处理', settleAt > body.indexOf("$('notepop')"), true);

eq('shareview 在 napick 前', order.indexOf('shareview') < order.indexOf('napick'), true);
eq('napick 在 notepop 前', order.indexOf('napick') < order.indexOf('notepop'), true);
eq('notepop 在 citepop 前', order.indexOf('notepop') < order.indexOf('citepop'), true);

// ---- 5. 低层的东西别反过来压高层（例如 shareview 不许排在 confirm 后面） ----
const pair = (hi, lo) => eq(hi + ' 比 ' + lo + ' 先关（z ' + z[hi] + ' > ' + z[lo] + '）',
  order.indexOf(hi) < order.indexOf(lo), true);
pair('notepop', 'viewer');
pair('notepop', 'confirm');
pair('confirm', 'peek');

// ---- 6. 2026-12-07 那个 bug：对话面板必须压得住资讯阅读页 ----
// 根因是 showPanel 写死内联 z-index 76，把 CSS 里的 78 顶掉了 → 面板开着却被盖住，只有键盘弹出来。
eq('talkview 的 z 比资讯页高', z['talkview'] > z['feedread'], true);
eq('talkview 比资讯页先关', order.indexOf('talkview') < order.indexOf('feedread'), true);
eq('mgview 的 z 比资讯页高', z['mgview'] > z['feedread'], true);
{
  const core = fs.readFileSync('/workspace/memo-android/assets/js/10-core.js', 'utf8');
  eq('showPanel 不写死 z-index', /style\.zIndex\s*=\s*'\d+'/.test(core), false);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
