/* 全屏面板的进出场状态机（v3.30.0）
   规矩：开着 = display:flex 且不在退场；退场期间 isOpen 必须是假，但 display 要等动画结束才 none。
   动画本身是 CSS（.fv / .pn-in / .pn-out），这里只验状态和定时器。 */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';
const els = {};
function mkEl(id) {
  return { id, style: {}, className: '', offsetWidth: 0,
    setAttribute() {}, getAttribute() { return ''; }, addEventListener() {},
    querySelector() { return null; }, querySelectorAll() { return []; } };
}
global.window = global;
global.document = { readyState: 'loading',
  getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelectorAll(sel) {
    if (sel !== '.fv') return [];
    return Object.keys(els).map(k => els[k]).filter(e => (' ' + e.className + ' ').indexOf(' fv ') >= 0);
  },
  querySelector() { return null; }, addEventListener() {}, createElement() { return mkEl('c'); } };
global.XB = { load() { return ''; }, save() {}, rewrite() {}, writeIndex() {}, readText() { return ''; },
  writeText() {}, dirPath() { return '/fake'; }, copy() {}, shared() { return null; }, ver() { return 'x'; } };
eval(fs.readFileSync(BASE + '10-core.js', 'utf8'));

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}
const wait = ms => new Promise(r => setTimeout(r, ms));
const has = (e, c) => (' ' + e.className + ' ').indexOf(' ' + c + ' ') >= 0;

(async function () {
  const p = document.getElementById('insview');
  p.className = 'fv'; p.style.display = 'none';
  eq('一开始是关的', App.isOpen('insview'), false);

  /* 1. 开 */
  App.showPanel('insview');
  eq('showPanel → display flex', p.style.display, 'flex');
  eq('showPanel → isOpen', App.isOpen('insview'), true);
  eq('进场用的 pn-in 已经撤掉', has(p, 'pn-in'), false);
  eq('没有 pn-out', has(p, 'pn-out'), false);
  eq('panelOpen() 为真', App.panelOpen(), true);

  /* 2. 关：先退场，逻辑上立刻算关 */
  App.hidePanel('insview');
  eq('hidePanel → 立刻 isOpen 为假', App.isOpen('insview'), false);
  eq('hidePanel → display 还没 none（动画中）', p.style.display, 'flex');
  eq('hidePanel → 挂上 pn-out', has(p, 'pn-out'), true);
  eq('退场中 panelOpen() 为假', App.panelOpen(), false);

  /* 3. 退场途中再关一次：忽略，不重播 */
  const t1 = p._pnT;
  App.hidePanel('insview');
  eq('退场途中重复 hidePanel 不重开定时器', p._pnT === t1, true);

  /* 4. 退场途中又开回来：撤掉退场，不重播进场 */
  App.showPanel('insview');
  eq('退场途中 showPanel → isOpen', App.isOpen('insview'), true);
  eq('pn-out 撤掉', has(p, 'pn-out'), false);
  eq('没重新挂 pn-in', has(p, 'pn-in'), false);
  await wait(330);
  eq('撤回了就不会再被旧定时器关掉', p.style.display, 'flex');

  /* 5. 正常关到底 */
  App.hidePanel('insview');
  await wait(330);
  eq('退场结束 → display none', p.style.display, 'none');
  eq('退场结束 → pn-out 撤掉', has(p, 'pn-out'), false);
  eq('退场结束 → isOpen 假', App.isOpen('insview'), false);

  /* 6. 已经关着的再关：直接 none，不起定时器 */
  App.hidePanel('insview');
  eq('关着的再关 → 没有定时器', !!p._pnT, false);

  /* 7. 系统开了「减少动态效果」：立刻关 */
  App.showPanel('insview');
  global.matchMedia = q => ({ matches: q.indexOf('reduce') >= 0 });
  App.hidePanel('insview');
  eq('减少动态效果 → 立刻 none', p.style.display, 'none');
  eq('减少动态效果 → 不挂 pn-out', has(p, 'pn-out'), false);
  delete global.matchMedia;

  /* 8. closePanelNow（goHome 用）：立刻关并清干净 */
  App.showPanel('insview');
  App.hidePanel('insview');
  App.closePanelNow(p);
  eq('closePanelNow → display none', p.style.display, 'none');
  eq('closePanelNow → pn-out 撤掉', has(p, 'pn-out'), false);
  eq('closePanelNow → 定时器清掉', !!p._pnT, false);
  await wait(330);
  eq('closePanelNow 之后旧定时器不会再动它', p.style.display, 'none');

  /* 9. z-index 只归 app.css（v3.48.4）
     showPanel 以前写死内联 76，内联盖过样式表，#talkview/#mgview 的 CSS 78 一次没生效，
     在资讯阅读页点悬浮球 = 面板开着但被 feedread(76) 按 DOM 顺序盖住，只有键盘弹起来。 */
  const core = fs.readFileSync(BASE + '10-core.js', 'utf8');
  eq('showPanel 不写死 z-index', /style\.zIndex\s*=\s*'\d+'/.test(core), false);

  const css = fs.readFileSync('/workspace/memo-android/assets/app.css', 'utf8');
  function zOf(id) {                       /* 取最后一条：CSS 里后写的覆盖先写的 */
    let last = null;
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (!new RegExp('#' + id + '(?![A-Za-z0-9_-])').test(m[1])) continue;
      const zm = m[2].match(/z-index\s*:\s*(-?\d+)/);
      if (zm) last = parseInt(zm[1], 10);
    }
    return last;
  }
  eq('talkview 在 CSS 里是 78', zOf('talkview'), 78);
  eq('mgview 在 CSS 里是 78', zOf('mgview'), 78);
  eq('资讯阅读页是 76', zOf('feedread'), 76);
  eq('对话面板压得住资讯页', zOf('talkview') > zOf('feedread'), true);

  /* 10. syncFab：资讯页留着球，但对话/AI 管理压上来就得藏 */
  const fab = document.getElementById('fab');
  const fr = document.getElementById('feedread');
  const tv = document.getElementById('talkview');
  fr.className = 'fv'; tv.className = 'fv';   /* panelOpen() 是扫 .fv 的 */
  fr.style.display = 'flex'; tv.style.display = 'none';
  App.syncFab();
  eq('只在资讯页 → 球留着', fab.style.display, '');
  tv.style.display = 'flex';
  App.syncFab();
  eq('对话面板压上来 → 球藏起来', fab.style.display, 'none');
  tv.style.display = 'none'; fr.style.display = 'none';
  App.syncFab();

  /* 10.5 有背景图时，每个全屏面板都要进磨砂名单（v3.52.1）
     2026-12-07 的教训：对话面板 v3.48 才加，忘了登记，结果「改笔记能看到背景、问看不到」。 */
  {
    const html = fs.readFileSync('/workspace/memo-android/assets/index.html', 'utf8');
    const css = fs.readFileSync('/workspace/memo-android/assets/app.css', 'utf8');
    const fvs = new Set();
    for (const m of html.matchAll(/<div[^>]*>/g)) {
      const tag = m[0];
      if (!/class="[^"]*\bfv\b/.test(tag)) continue;
      const idm = tag.match(/id="([A-Za-z0-9_]+)"/);
      if (idm) fvs.add(idm[1]);
    }
    const rule = (css.match(/html\.bg-blur[^{]*\{[^}]*backdrop-filter[^}]*\}/) || [''])[0];
    const listed = new Set([...rule.matchAll(/#([A-Za-z0-9_]+)/g)].map(m => m[1]));
    const missed = [...fvs].filter(id => !listed.has(id));
    eq('全屏面板数 >20（规则没读歪）', fvs.size > 20, true);
    eq('磨砂名单不漏面板', missed.join(','), '');
    eq('对话面板在磨砂名单里', listed.has('talkview'), true);
  }

  /* 11. 静态检查：除了 10-core 自己，谁都不许再直接读 style.display === 'flex' */
  const bad = [];
  fs.readdirSync(BASE).filter(f => f.endsWith('.js') && f !== '10-core.js').forEach(f => {
    fs.readFileSync(BASE + f, 'utf8').split('\n').forEach((ln, i) => {
      if (ln.indexOf("style.display === 'flex'") >= 0) bad.push(f + ':' + (i + 1));
    });
  });
  eq('没有别的模块再直接读 display === flex', bad.join(','), '');

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
