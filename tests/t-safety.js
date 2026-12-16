/* 15-store 写盘安全层（v3.38.0）
   覆盖：坏行留档 / 主文件写坏用 .bak 自愈 / 空库不误触发 / 备份也坏不覆盖 /
        写失败要能看见 / 失败提示去抖 / flush 透传 / 重写内容是全量 */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';

/* ---------- 假环境 ---------- */
const FILES = {};
const LOG = { rewrite: 0, index: 0, flush: 0, append: 0 };
let rewriteReturns = true;
const TOASTS = [];

global.window = global;
const TOAST_EL = { textContent: '', className: '', _h: 0, querySelector() { return null; }, innerHTML: '' };
global.document = {
  readyState: 'complete',
  visibilityState: 'visible',
  getElementById(id) { return id === 'toast' ? TOAST_EL : null; },
  querySelectorAll() { return []; },
  querySelector() { return null; },
  addEventListener() {},
  createElement() { return { style: {}, setAttribute() {}, appendChild() {} }; }
};
global.setTimeout = global.setTimeout || ((fn) => 0);
global.XB = {
  load() { return FILES['memo.jsonl'] || ''; },
  rewrite(s) { LOG.rewrite++; FILES['memo.jsonl'] = s; return rewriteReturns; },
  writeIndex(s) { LOG.index++; FILES['index.md'] = s; },
  readText(n) { return FILES[n] || ''; },
  writeText(n, t) { FILES[n] = t; return true; },
  appendText(n, t) { LOG.append++; FILES[n] = (FILES[n] || '') + t; return true; },
  flush() { LOG.flush++; },
  dirPath() { return '/fake/dir'; }
};

['09-index', '10-core', '12-tags', '14-types', '15-store']
  .forEach(f => eval(fs.readFileSync(BASE + f + '.js', 'utf8')));

const S = App.Store;
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}
function ok(name, cond) { eq(name, !!cond, true); }
function reset() {
  Object.keys(FILES).forEach(k => delete FILES[k]);
  LOG.rewrite = LOG.index = LOG.flush = LOG.append = 0;
  rewriteReturns = true;
  TOASTS.length = 0;
  TOAST_EL.textContent = '';
  delete App.State.saveErr;
}
/* 记下每次 toast 的文字 */
const realToast = App.toast;
App.toast = function (m) { TOASTS.push(String(m)); TOAST_EL.textContent = String(m); };
function load(raw, bak) {
  reset();
  FILES['memo.jsonl'] = raw || '';
  if (bak != null) FILES['memo.jsonl.bak'] = bak;
  App.Types.init();
  S.init();
}

const T1 = 1764600000000;
const good1 = '{"id":"a1","ts":' + T1 + ',"text":"第一条"}';
const good2 = '{"id":"a2","ts":' + (T1 + 1000) + ',"text":"第二条"}';

/* ========== 1. 坏行留档 ========== */
load([good1, '这不是 JSON', '{"ts":' + T1 + '}', good2].join('\n'));
eq('坏行：好的两条都在', S.all().map(x => x.id), ['a1', 'a2']);
ok('坏行：appendText 被调用', LOG.append === 1);
ok('坏行：原文完整进了 memo.bad.txt',
  (FILES['memo.bad.txt'] || '').indexOf('这不是 JSON') >= 0 &&
  (FILES['memo.bad.txt'] || '').indexOf('{"ts":' + T1 + '}') >= 0);
ok('坏行：文件里带时间戳抬头', /^# \d{4}-\d{2}-\d{2}/.test(FILES['memo.bad.txt'] || ''));
ok('坏行：用户收到提示', TOASTS.some(t => t.indexOf('读不懂') >= 0));

/* 重写后坏行不会留在主文件里（但已经另存） */
S.changed();
ok('重写后主文件只剩好的两条', (FILES['memo.jsonl'] || '').indexOf('这不是 JSON') < 0);
ok('重写后坏行文件里仍然留着', (FILES['memo.bad.txt'] || '').indexOf('这不是 JSON') >= 0);

/* ========== 2. 主文件写坏 → 用 .bak 自愈 ========== */
load('{"id":"a1","text":"写到一半', [good1, good2].join('\n'));
eq('自愈：恢复出两条', S.all().map(x => x.id), ['a1', 'a2']);
ok('自愈：主文件被重写回完整内容', (FILES['memo.jsonl'] || '').indexOf('a2') >= 0);
ok('自愈：用户收到提示', TOASTS.some(t => t.indexOf('备份恢复') >= 0));

/* ========== 3. 真空库不误触发 ========== */
load('', [good1]);
eq('空库：items 为空', S.all(), []);
eq('空库：没有重写', LOG.rewrite, 0);
eq('空库：没有提示', TOASTS.length, 0);

/* 主文件只有空白也不算坏 */
load('\n\n   \n', [good1]);
eq('只有空白：items 为空', S.all(), []);
eq('只有空白：没有重写', LOG.rewrite, 0);

/* ========== 4. 备份也坏 → 不覆盖、不假装恢复 ========== */
load('{"坏', '也坏');
eq('备份也坏：items 为空', S.all(), []);
eq('备份也坏：没有重写', LOG.rewrite, 0);

/* ========== 5. 写失败要能看见 ========== */
load(good1);
rewriteReturns = false;
TOASTS.length = 0;
S.changed();
ok('写失败：S.saveErr 有值', !!App.State.saveErr);
ok('写失败：用户收到提示', TOASTS.some(t => t.indexOf('存不进去') >= 0));

/* ========== 6. 失败提示去抖（5 秒内只吵一次，过了窗口能再提示） ========== */
const nBefore = TOASTS.length;
S.changed(); S.changed(); S.changed();
eq('5 秒内的连续失败不再重复提示', TOASTS.length - nBefore, 0);
const realNow = Date.now;
Date.now = function () { return realNow() + 6000; };
S.changed();
Date.now = realNow;
eq('过了窗口再失败会再提示一次', TOASTS.length - nBefore, 1);

/* ========== 7. Java 侧异步写失败回调 ========== */
TOASTS.length = 0;
App.State.saveErr = '';
S._saveFail('写不进存储');
ok('回调：saveErr 记下来', App.State.saveErr === '写不进存储');

/* ========== 8. flush 透传 ========== */
S.flush();
eq('flush 调到了 XB.flush', LOG.flush, 1);
/* 没有 XB.flush 的环境也不能崩 */
const keepFlush = XB.flush; delete XB.flush;
S.flush();
ok('没有 XB.flush 也不抛异常', true);
XB.flush = keepFlush;

/* ========== 9. 重写的是全量、格式没变 ========== */
load([good1, good2].join('\n'));
S.update('a1', { text: '改过了' });
const lines = (FILES['memo.jsonl'] || '').trim().split('\n');
eq('重写：行数等于条目数', lines.length, 2);
ok('重写：每行都是合法 JSON', lines.every(l => { try { JSON.parse(l); return true; } catch (e) { return false; } }));
eq('重写：改动生效', JSON.parse(lines[0]).text, '改过了');

/* ========== 10. 写操作不再静默吞错 ========== */
load(good1);
rewriteReturns = false;
S.add({ id: 'n1', ts: T1 + 5, text: '新的', tags: [], imgs: [], audios: [], links: [] });
ok('add 写失败也会被记下来', !!App.State.saveErr);
eq('add 本身仍然把条目放进了内存', S.get('n1') != null, true);

console.log('\n' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
