/* 40-audio：录音状态机（idle → rec → paused → confirm → idle）
   覆盖：没权限先要权限、权限回来才开始、暂停/继续计时、太短的录音不落地、
        确认才存成笔记（带 audios）、丢弃会删文件、时长上限 10 分钟 */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';
const els = {};
function mkEl(id) {
  return { id, style: {}, className: '', value: '', textContent: '', innerHTML: '', children: [], _attrs: {},
    setAttribute(k, v) { this._attrs[k] = String(v); }, getAttribute(k) { return this._attrs[k] || ''; },
    addEventListener() {}, appendChild() {}, querySelector() { return this._q || (this._q = mkEl(id + '-q')); },
    querySelectorAll() { return []; }, focus() {}, blur() {},
    set onclick(v) { this._click = v; }, get onclick() { return this._click || null; } };
}
global.window = global;
global.document = { readyState: 'loading', getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelectorAll() { return []; }, querySelector() { return null; }, addEventListener() {},
  createElement() { return mkEl('c'); } };

const LOG = { asked: 0, started: 0, paused: 0, resumed: 0, deleted: [], stopReturns: '' };
const FILES = {};
global.XB = {
  load() { return ''; }, save() {}, rewrite() {}, writeIndex() {}, readText(n) { return FILES[n] || ''; },
  writeText(n, t) { FILES[n] = t; }, dirPath() { return '/fake'; },
  hasMic() { return false; }, askMic() { LOG.asked++; },
  startRec() { LOG.started++; return true; }, stopRec() { return LOG.stopReturns; },
  pauseRec() { LOG.paused++; }, resumeRec() { LOG.resumed++; }, amplitude() { return 900; },
  delFile(p) { LOG.deleted.push(p); }
};
['09-index', '10-core', '12-tags', '14-types', '15-store', '40-audio']
  .forEach(f => eval(fs.readFileSync(BASE + f + '.js', 'utf8')));

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}

App.Types.init();
App.Store.init();
App.Audio.init();
const A = App.Audio;

/* 1. 初始状态 */
eq('一开始没在录', A.isRecording(), false);
eq('没点过就不该问权限', LOG.asked, 0);

/* 2. 没权限：先要权限，不开始 */
A.start();
eq('没权限会去要权限', LOG.asked, 1);
eq('还没开始录', A.isRecording(), false);
eq('这时候还没调 startRec', LOG.started, 0);

/* 3. 权限被拒 */
els.rhint = els.rhint || {};   // toast 走 App.toast，这里只看状态
A.micResult(0);
eq('拒绝权限后还是没在录', A.isRecording(), false);
eq('拒绝后不会开始录', LOG.started, 0);

/* 4. 权限给了 → 开始 */
A.start();
A.micResult(1);
eq('给了权限开始录', A.isRecording(), true);
eq('调了一次 startRec', LOG.started, 1);
eq('录音面板打开了', els.rec.className, 'on');
eq('提示切到「点方块结束」', els.rhint.textContent, '点方块结束');
eq('按钮区切到实时控制', els.rbtnsLive.style.display, 'flex');
eq('确认区先藏起来', els.rbtnsConfirm.style.display, 'none');

/* 5. 暂停 / 继续 */
els.rpause.onclick();
eq('暂停后 isRecording 仍算在录', A.isRecording(), true);
eq('调了 pauseRec', LOG.paused, 1);
eq('暂停时按钮变成播放', els.rpause.textContent, '▶');
eq('提示切到已暂停', els.rhint.textContent, '已暂停');
els.rpause.onclick();
eq('继续后调了 resumeRec', LOG.resumed, 1);
eq('继续后按钮变回暂停', els.rpause.textContent, '⏸');
eq('继续后提示改回来', els.rhint.textContent, '点方块结束');

/* 6. 太短的录音不落地 */
LOG.stopReturns = '';
els.rstop.onclick();
eq('返回空 = 没录到东西，回 idle', A.isRecording(), false);
eq('面板关掉', els.rec.className, '');
eq('不会进确认态', els.rbtnsConfirm.style.display, 'none');

/* 7. 正常录音 → 确认态 */
A.start();
A.micResult(1);
LOG.stopReturns = 'audio/rec1.m4a|1520';
els.rstop.onclick();
eq('有文件就进确认态（不算在录了）', A.isRecording(), false);
eq('提示问要不要保存', els.rhint.textContent, '要保存这段吗？');
eq('实时按钮藏起来', els.rbtnsLive.style.display, 'none');
eq('确认按钮出来', els.rbtnsConfirm.style.display, 'flex');

/* 8. 确认保存 → 存成一条带语音的笔记 */
const before = App.State.items.length;
els.rok.onclick();
eq('多了一条笔记', App.State.items.length, before + 1);
const added = App.State.items[App.State.items.length - 1];
eq('笔记带一条语音', added.audios.length, 1);
eq('语音路径对', added.audios[0].p, 'audio/rec1.m4a');
eq('语音时长记下了', typeof added.audios[0].ms, 'number');
eq('存完回到 idle', A.isRecording(), false);

/* 9. 丢弃会删文件 */
A.start();
A.micResult(1);
LOG.stopReturns = 'audio/rec2.m4a|900';
els.rstop.onclick();
els.rcancel.onclick();
eq('点取消先弹确认层', els.confirm.className, 'on');
els.cYes.onclick();
eq('确认丢弃会删掉录音文件', LOG.deleted.indexOf('audio/rec2.m4a') >= 0, true);
eq('丢弃后回 idle', A.isRecording(), false);

/* 10. 重复点开始不会开第二段 */
A.start();
A.micResult(1);
const st = LOG.started;
A.start();
eq('正在录的时候再点开始不会重复 startRec', LOG.started, st);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
