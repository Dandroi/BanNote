/* 65-manage 全流程冒烟：send → 出计划 → 执行 → 撤销，以及 preview / openWith
   单元测试只覆盖纯函数，这里把界面层的装配（转接 62/63/64）也跑一遍 */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';
const els = {};
function mkEl(id) {
  return { id, style: {}, className: '', value: '', textContent: '', innerHTML: '', children: [], scrollTop: 0, scrollHeight: 0,
    _attrs: {}, setAttribute(k, v) { this._attrs[k] = String(v); }, getAttribute(k) { return this._attrs[k] || ''; },
    addEventListener() {}, appendChild() {}, focus() {}, blur() {},
    querySelector() { return this._q || (this._q = mkEl('q')); }, querySelectorAll() { return []; },
    closest() { return null; },
    set onclick(v) { this._click = v; }, get onclick() { return this._click || null; },
    set oninput(v) { this._input = v; }, get oninput() { return this._input || null; },
    set onblur(v) { this._blur = v; }, get onblur() { return this._blur || null; },
    set onchange(v) {}, get onchange() { return null; } };
}
global.window = global;
global.document = { readyState: 'loading', getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelectorAll() { return []; }, querySelector() { return null; }, addEventListener() {}, createElement() { return mkEl('c'); } };
const FILES = {};
const SAVED = {};
global.XB = { load() { return FILES['memo.jsonl'] || ''; }, save() {}, rewrite(s) { FILES['memo.jsonl'] = s; },
  writeIndex() {}, readText(n) { return FILES[n] || ''; }, writeText(n, t) { FILES[n] = t; SAVED[n] = t; },
  dirPath() { return '/fake'; }, copy() {}, shared() { return null; }, ver() { return 'x'; },
  pickZip() {}, pickExport() {}, readRel() { return ''; }, listFiles() { return '[]'; }, moveFiles() { return 0; }, clearDir() {} };
['09-index', '10-core','12-tags','14-types','15-store','16-profile','17-typesui','18-settings','19-port','25-draw','27-link','28-md',
 '30-list','32-note-actions','34-draft','35-composer','40-audio','45-share','50-ai','60-insight','62-chat','64-diff',
 '62-manage-scope','63-manage-plan','64-manage-apply','65-manage','70-drawer','80-init']
  .forEach(f => eval(fs.readFileSync(BASE + f + '.js', 'utf8')));

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}
function has(name, s, sub) { eq(name, String(s).indexOf(sub) >= 0, true); }

App.Types.init();
App.Store.init();
const S = App.State;
const now = Date.now();
function note(i, text, tags, type) {
  return { id: 'n' + i, ts: now - i * 3600000, mt: now, type: type || '想法', text,
    tags: tags || [], imgs: [], audios: [], links: [], pin: false };
}
S.items = [
  note(1, '重复的想法：做一个笔记 App', ['想法']),
  note(2, '重复的想法：做一个笔记 App', ['想法']),
  note(3, '今天面试的感受', ['待做']),
  note(4, '长笔记原文' + 'x'.repeat(300), ['技术'])
];

// 假 AI：第一轮就吐一份「删掉第 2 条」的计划
let calls = 0;
App.AI.cfg = function(){ return { url: 'http://x', key: 'k', model: 'm' }; };
App.AI.streamMsgs = function(messages, maxtok, opts){
  calls++;
  const sys = messages[0].content;
  // 第二轮（补全文）的提示词不一样，这里不该走到
  if (sys.indexOf('上一轮你已经列好计划') >= 0) { opts.done(null, '{"ops":[]}', 10); return; }
  opts.chunk && opts.chunk('{"summary"');
  opts.done(null, JSON.stringify({ summary: '删掉重复的那条', ops: [{ op: 'del', n: [2] }] }), 1200);
};

// ---- 1. send：本地认出标签范围 → 出计划 ----
App.Manage.send('#想法 把重复的删掉');
let msgs = App.Manage._msgs();
eq('发了 1 条用户消息 + 1 条 AI 消息', msgs.length, 2);
eq('只调了一轮 AI（没走 stage2）', calls, 1);
const planMsg = msgs[1];
eq('拿到计划', !!planMsg.plan, true);
eq('计划 1 项', planMsg.plan.ops.length, 1);
eq('状态是等执行', planMsg.state, 'planned');
eq('范围写进消息', planMsg.range, '#想法');
has('步骤日志里有「范围本地就认出来了」', JSON.stringify(planMsg.steps), '范围本地就认出来了');
has('渲染出来带执行按钮', els['mgMsgs'].innerHTML, 'data-act="go"');

// ---- 2. 点「执行」→ 走 snapshot + applyOps，数据真的少了 ----
App.Manage.init();          // 事件是 init 里绑的，先绑上再点
App.Drawer.render = function(){};   // 抽屉要真 DOM，这里跟本次流程无关
App.Drawer.reloadMeta = function(){};
function click(el, act, i){
  els[el].onclick({ target: { closest(sel){ return sel === '[data-act]' ? { getAttribute(k){ return k === 'data-act' ? act : String(i); } } : null; } },
    stopPropagation(){} });
}
const before = S.items.length;
click('mgMsgs', 'go', 1);
eq('删得多先弹一次确认，还不动数据', S.items.length, before);
eq('第一次点只标了确认过', App.Manage._msgs()[1]._confirmed, true);
click('mgMsgs', 'go', 1);
eq('第二次点才真执行：少了一条', S.items.length, before - 1);
eq('删掉的是重复那条', S.items.some(x => x.id === 'n2'), false);
eq('消息标成已执行', App.Manage._msgs()[1].state, 'done');
eq('执行前留了 undo 快照', !!SAVED['undo.json'], true);

// ---- 3. 撤销 ----
App.Manage.undo();
eq('撤销后条数回来了', S.items.length, before);
eq('撤销后 n2 还在', S.items.some(x => x.id === 'n2'), true);

// ---- 4. preview：现成计划直接进预览 ----
const n = App.Manage._msgs().length;
App.Manage._preview([{ op: 'tagadd', ids: ['n3'], tags: ['书摘'] }], '加个标签');
eq('preview 追加两条消息', App.Manage._msgs().length, n + 2);
eq('preview 状态可直接执行', App.Manage._msgs()[n + 1].state, 'planned');

// ---- 5. openWith：多选进来的范围锁 ----
App.Manage.openWith(['n3', 'n4']);
const p = App.Manage._pinned();
eq('范围锁定到 2 条', p && p.ids.length, 2);
eq('锁定范围只筛这两条', App.Manage._applyScope({ ids: ['n3', 'n4'] }).length, 2);
eq('锁定范围能交给 noteLines', App.Manage._noteLines({ ids: ['n3', 'n4'] }).inScope, 2);

// ---- 5b. 计划里的勾选圈：点它只切换勾选，不能打开笔记（整行都带 data-np） ----
function node(attrs, parent, cls){
  const self = { _a: attrs, _p: parent || null, _cls: cls || '',
    getAttribute(k){ return (k in self._a) ? String(self._a[k]) : null; },
    closest(sel){
      let n = self;
      if (sel.charAt(0) === '[') {
        const key = sel.slice(1, -1);
        while (n) { if (key in n._a) return n; n = n._p; }
        return null;
      }
      if (sel === '.mgplan') { while (n) { if (n._cls === 'mgplan') return n; n = n._p; } return null; }
      return null;
    } };
  return self;
}
const planNode = node({ 'data-i': 1 }, null, 'mgplan');
const rowNode = node({ 'data-np': 'n2' }, planNode);
const chkNode = node({ 'data-tg': 0 }, rowNode);
const ops = App.Manage._msgs()[1].plan.ops;
let opened = 0;
const open0 = App.Link.open;
App.Link.open = function(){ opened++; };
function clickNode(n){ els['mgMsgs'].onclick({ target: n, stopPropagation(){} }); }
clickNode(chkNode);
eq('点勾选圈不会打开笔记', opened, 0);
eq('点勾选圈把这项取消勾选', ops[0].on, false);
clickNode(chkNode);
eq('再点一次又勾回来', ops[0].on, true);
clickNode(rowNode);
eq('点整行的其它地方还是打开笔记', opened, 1);
App.Link.open = open0;

// ---- 5c. 一条删除里带两条：勾选各管各的 ----
App.Manage._preview([{ op: 'del', ids: ['n3', 'n4'] }], '删这两条');
const dIdx = App.Manage._msgs().length - 1;
const dOp = App.Manage._msgs()[dIdx].plan.ops[0];
const dPlan = node({ 'data-i': dIdx }, null, 'mgplan');
const dRow3 = node({ 'data-np': 'n3' }, dPlan);
const dChk3 = node({ 'data-tg': 0, 'data-gid': 'n3' }, dRow3);
const dRow4 = node({ 'data-np': 'n4' }, dPlan);
const dChk4 = node({ 'data-tg': 0, 'data-gid': 'n4' }, dRow4);
clickNode(dChk3);
eq('只把点的那一条取消', JSON.stringify(dOp.off), '{"n3":1}');
eq('另一条没被连坐', App.Manage._count([dOp]).del, 1);
eq('计划里仍算 1 条要删', App.Manage._count(App.Manage._pick([dOp])).del, 1);
has('渲染出来那行变成未勾', App.Manage._planHtml(App.Manage._msgs()[dIdx], dIdx).indexOf('data-gid="n3"') > 0, true);
clickNode(dChk4);
eq('两条都取消后这项就不执行', App.Manage._pick([dOp]).length, 0);
clickNode(node({ 'data-act': 'all', 'data-i': dIdx, 'data-gid': '' }, dPlan));
eq('全选把逐条取消的清掉', JSON.stringify(dOp.off), '{}');
eq('全选后又是 2 条', App.Manage._count([dOp]).del, 2);

// ---- 6. 模块边界：65 不该再自己实现纯函数 ----
const src65 = fs.readFileSync(BASE + '65-manage.js', 'utf8');
eq('65 不再自带 parseTime', src65.indexOf('function parseTime') < 0, true);
eq('65 的 check 只是转接（没原实现）', src65.indexOf('function check(plan, map)') < 0, true);
eq('65 的 applyOps 只是转接（没原实现）', src65.indexOf('function applyOps(ops){') < 0, true);
eq('65 只留界面层，行数少了', src65.split('\n').length < 800, true);
eq('拆出来的三块都在', ['62-manage-scope','63-manage-plan','64-manage-apply']
  .every(f => fs.existsSync(BASE + f + '.js')), true);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
