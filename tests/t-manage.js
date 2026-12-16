/* 65-manage 测试：笔记清单 / JSON 解析 / 计划校验 / 执行 / 撤销快照 */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';
const els = {};
function mkEl(id) {
  return { id, style: {}, className: '', value: '', textContent: '', innerHTML: '', children: [],
    _attrs: {}, setAttribute(k, v) { this._attrs[k] = String(v); }, getAttribute(k) { return this._attrs[k] || ''; },
    addEventListener() {}, appendChild() {}, querySelector() { return this._q || (this._q = mkEl('q')); }, querySelectorAll() { return []; },
    set onclick(v) { this._click = v; }, get onclick() { return this._click || null; },
    set oninput(v) { this._input = v; }, get oninput() { return this._input || null; },
    set onblur(v) { this._blur = v; }, get onblur() { return this._blur || null; },
    set onchange(v) {}, get onchange() { return null; } };
}
global.window = global;
global.document = { readyState: 'loading', getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelectorAll() { return []; }, addEventListener() {}, createElement() { return mkEl('c'); } };
const FILES = {};
global.XB = { load() { return FILES['memo.jsonl'] || ''; }, save() {}, rewrite(s) { FILES['memo.jsonl'] = s; },
  writeIndex() {}, readText(n) { return FILES[n] || ''; },
  writeText(n, t) { FILES[n] = t; }, dirPath() { return '/fake'; }, copy() {}, shared() { return null; }, ver() { return 'x'; },
  pickZip() {}, pickExport() {}, readRel() { return ''; }, listFiles() { return '[]'; }, moveFiles() { return 0; }, clearDir() {} };
['09-index', '10-core','12-tags','14-types','15-store','16-profile','17-typesui','18-settings','19-port','25-draw','27-link','27-link','28-md','30-list','32-note-actions','34-draft','35-composer',
 '40-audio','45-share','50-ai','60-insight','62-chat','64-diff','62-manage-scope','63-manage-plan','64-manage-apply','65-manage','70-drawer','80-init'].forEach(f => eval(fs.readFileSync(BASE + f + '.js', 'utf8')));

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
  return { id: 'n' + i, ts: now - i * 86400000, mt: now, type: type || '想法', text,
    tags: tags || [], imgs: [], audios: [], links: [], pin: false };
}
S.items = [
  note(1, '想做一个笔记 App', ['想法']),
  note(2, '重复的想法：笔记 App', ['想法']),
  note(3, 'x'.repeat(260), ['技术/前端']),
  note(4, '见 https://example.com/a 这个链接', []),
  note(5, '', [], '摘录'),
  note(6, '读完《原则》第一章', ['书摘', '阅读'], '摘录')
];

// ---- 1. noteLines ----
let nl = App.Manage._noteLines();
eq('lines count (空正文无图的不列)', nl.lines.length, 5);
eq('map 和 lines 等长', nl.map.length, nl.lines.length);
has('首行是最近一条', nl.lines[0], '[1]');
has('日期在行里', nl.lines[0], new Date(now - 86400000).getFullYear() + '-');
has('标签在行里', nl.lines.join('\n'), '#技术/前端');
eq('候选少时摘要放宽到 200 字', nl.lines.join('\n').indexOf('x'.repeat(201)) < 0, true);
eq('空笔记的 id 没进 map', nl.map.indexOf('n5') < 0, true);

// ---- 2. parseJson ----
const p1 = App.Manage._parse('```json\n{"summary":"删重复","ops":[{"op":"del","n":[2]}]}\n```');
eq('围栏 JSON summary', p1 && p1.summary, '删重复');
const p2 = App.Manage._parse('好的，我来看看：\n{"summary":"x","ops":[]}\n就这些');
eq('杂字前后夹 JSON', p2 && p2.summary, 'x');
const p3 = App.Manage._parse('{"summary":"x","ops":[],}');
eq('尾逗号能救回来', p3 && p3.summary, 'x');
eq('完全不是 JSON', App.Manage._parse('我觉得不用删'), null);

// ---- 3. check ----
const map = nl.map;   // 顺序：n1,n2,n3,n4,n6
let r = App.Manage._check({
  ops: [
    { op: 'del', n: [2] },
    { op: 'edit', n: 3, tags: ['#技术/前端', '重要', '重要'] },
    { op: 'add', text: '新的想法', type: '灵感', tags: ['a / b'] }
  ]
}, map);
eq('合法操作全收', r.ops.length, 3);
eq('坏操作 0', r.bad, 0);
eq('del 映射到 id', r.ops[0].ids[0], 'n2');
eq('edit 只给 tags 也有效', r.ops[1].tags.join(','), '技术/前端,重要');
eq('add 标签去 # 和空格', r.ops[2].tags[0], 'a/b');

r = App.Manage._check({
  ops: [
    { op: 'del', n: [99] },
    { op: 'del', n: [0] },
    { op: 'add', text: '   ' },
    { op: 'wat', n: 1 },
    { op: 'edit', n: 2 },
    { op: 'del', n: [1, 1, '1'] }
  ]
}, map);
eq('越界/空/未知/无改动的全丢', r.ops.length, 1);
eq('丢弃计数', r.bad, 5);
eq('重复编号去重', r.ops[0].ids.length, 1);

r = App.Manage._check({ ops: [{ op: 'add', text: 'x', type: '外星' }] }, map);
eq('未知 type 保留（执行时自动建分类）', r.ops[0].type, '外星');

const many = { ops: [] };
for (let i = 0; i < 60; i++) many.ops.push({ op: 'del', n: [1] });
r = App.Manage._check(many, map);
eq('单次上限 50 项', r.ops.length, 50);

// ---- 4. count ----
const cnt = App.Manage._count([
  { op: 'add' }, { op: 'edit', ids: ['a'] }, { op: 'del', ids: ['b', 'c'] }
]);
eq('count add/edit/del', cnt.add + '/' + cnt.edit + '/' + cnt.del, '1/1/2');
eq('count 总数', cnt.total, 4);
const cnt2 = App.Manage._count([{ op: 'merge', ids: ['a', 'b'] }, { op: 'split', ids: ['c'], parts: [{}, {}] },
  { op: 'tagadd', ids: ['d'], tags: ['x'] }, { op: 'tagdel', ids: ['e'], tags: ['y'] }]);
eq('count 认得合并 / 拆分 / 标签', cnt2.merge + '/' + cnt2.split + '/' + cnt2.tag, '1/1/2');
eq('新动作也算进总数', cnt2.total, 4);

// ---- 5. apply ----
App.Manage._snapshot();
has('快照有 6 条', FILES['undo.json'], '"n":6');
App.Manage._apply([
  { op: 'del', ids: ['n2'] },
  { op: 'edit', ids: ['n6'], tags: ['书摘', '阅读', '已读'] },
  { op: 'add', text: '新想法见 https://a.com/x', type: '灵感', tags: ['灵感'] }
]);
eq('删 1 加 1 还是 6 条', S.items.length, 6);
eq('n2 没了', S.items.some(x => x.id === 'n2'), false);
const n6 = S.items.find(x => x.id === 'n6');
eq('edit 改标签', n6.tags.join(','), '书摘,阅读,已读');
const added = S.items[S.items.length - 1];
eq('add 的 src=ai', added.src, 'ai');
eq('add 自动抽链接', added.links[0], 'https://a.com/x');
eq('add 有 id', !!added.id, true);

// ---- 6. 撤销 ----
const undo = JSON.parse(FILES['undo.json']);
XB.rewrite(undo.lines);
App.Store.init();
eq('撤销回到 6 条', App.State.items.length, 6);
eq('撤销后 n2 回来', App.State.items.some(x => x.id === 'n2'), true);

// ---- 7. store 新接口 ----
App.Store.update('n1', { text: '改过的正文' });
eq('Store.update 改正文', App.Store.get('n1').text, '改过的正文');
App.Store.removeMany(['n3', 'n4']);
eq('Store.removeMany', App.State.items.length, 4);
App.Store.batch(items => items.concat([note(9, '批量加的')]));
eq('Store.batch 只落一次', App.State.items.length, 5);

// ---- 6.5 双链：清单标注 / link op ----
App.Store.init();
S.items = [
  note(1, '第一条正文'),
  note(2, '第二条正文'),
  note(3, '第三条正文')
];
// 在第一条里放一条指向第三条的链
S.items[0].text = '第一条正文 ' + App.Link.token(S.items[2]);
App.Store.changed();

nl = App.Manage._noteLines();
const joined = nl.lines.join('\n');
eq('清单里标出指向', joined.indexOf('↗《第三条正文》') >= 0, true);
eq('清单里标出被引用', joined.indexOf('↩被1引用') >= 0, true);

r = App.Manage._check({ ops: [
  { op: 'link', n: 2, to: 3 },
  { op: 'link', n: 2, to: 2 },
  { op: 'link', n: 2, to: 99 }
] }, nl.map);
eq('link 收一条', r.ops.length, 1);
eq('自连和越界丢掉', r.bad, 2);
eq('link 存 id', r.ops[0].op + ':' + r.ops[0].from + '>' + r.ops[0].to, 'link:' + nl.map[1] + '>' + nl.map[2]);
eq('count 数 link', App.Manage._count(r.ops).link, 1);

App.Manage._apply(r.ops);
const n2 = App.Store.get(nl.map[1]);
eq('link 追加到正文末尾', (n2.text || '').indexOf('[[') >= 0, true);
eq('link 不覆盖原正文', n2.text.indexOf('第二条正文'), 0);
eq('反向链接能看到（原有 + 新加）', App.Link.backlinks(nl.map[2]).length, 2);

// ---- 9. 两阶段：长笔记按全文重写 ----
App.Store.init();
S.items = [
  note(1, '短笔记'),
  note(2, 'y'.repeat(800))
];
App.Store.changed();

let sentMsgs = null;
App.AI.streamMsgs = function(msgs, maxTok, h) {
  sentMsgs = msgs;
  h.done(null, JSON.stringify({ ops: [{ op: 'edit', n: 1, text: '重写后的完整正文（含全部信息）' }] }));
};

const longOp = { op: 'edit', ids: ['n2'], text: '短版新正文' };
const cur = {};
App.Manage._stage2(cur, { ops: [longOp] }, ['n1', 'n2'], '把这条润色一下', [longOp], 0, null, '润色');
eq('长笔记的新正文被替换', longOp.text, '重写后的完整正文（含全部信息）');
eq('标记成已按全文改', longOp._full, true);
has('第二轮把全文发过去了', sentMsgs[1].content, 'y'.repeat(700));
has('第二轮带上原始要求', sentMsgs[1].content, '把这条润色一下');
eq('没有留下警告', cur.warn, undefined);
has('第二轮有过程记录', JSON.stringify(cur.steps || []), '按全文重写好了 1 条');

// 第二轮返回坏 JSON → 保留第一轮结果并警告
App.AI.streamMsgs = function(msgs, maxTok, h) { h.done(null, '我觉得不用改'); };
const op2 = { op: 'edit', ids: ['n2'], text: '第一轮的短版' };
const cur2 = {};
App.Manage._stage2(cur2, { ops: [op2] }, ['n1', 'n2'], '润色', [op2], 0, null, '润色');
eq('坏 JSON 时保留第一轮结果', op2.text, '第一轮的短版');
has('坏 JSON 时给警告', cur2.warn, '补全文失败');

// ---- 10. 计划卡里的笔记能点开 ----
App.Store.init();
S.items = [note(1, '一条要删的笔记'), note(2, '一条要改的笔记')];
App.Store.changed();
const planCur = {};
App.Manage._msgs().push(planCur);
App.Manage._finish(planCur, { ops: [
  { op: 'del', ids: ['n1'] },
  { op: 'edit', ids: ['n2'], tags: ['x'] }
] }, ['n1', 'n2'], '整理一下', 0, null);
App.Manage.open();
const cardHtml = els.mgMsgs.innerHTML;
has('删除项带可点 id', cardHtml, 'data-np="n1"');
has('修改项带可点 id', cardHtml, 'data-np="n2"');
has('有「点开看全文」提示', cardHtml, '点开看全文');

// ---- 11. 范围推断：别每次全量 ----
App.Store.init();
S.items = [
  note(1, '睡眠质量很差，晚上老是醒', ['生活']),
  note(2, '睡前别玩手机，影响睡眠', ['生活']),
  note(3, '睡眠习惯得改', ['技术']),
  note(4, '技术架构的一个想法', ['技术']),
  note(5, '随便记一句', [])
];
App.Store.changed();

let sc = App.Manage._scope('#技术 那些笔记整理一下');
eq('认得出标签', sc.tags.join(','), '技术');
eq('范围标签写成 #技术', sc.label, '#技术');
eq('按标签筛到 2 条', App.Manage._applyScope(sc).length, 2);

sc = App.Manage._scope('上个月记的都太碎了');
eq('认得时间', sc.days, 30);
eq('时间范围标签', sc.label, '最近一个月');

sc = App.Manage._scope('最近 7 天');
eq('认得最近 7 天', sc.days, 7);

sc = App.Manage._scope('把讲睡眠的串一下');
has('猜出关键词睡眠', sc.kws.join(','), '睡眠');
eq('按关键词筛到 3 条', App.Manage._applyScope(sc).length, 3);

sc = App.Manage._scope('整理一下');
eq('没指向就是全部', sc.label, '全部');
eq('全部范围条数', App.Manage._applyScope(sc).length, 5);

sc = App.Manage._scope('看下最近俩月笔记有啥重复能合并的');
eq('「俩月」认成 60 天', sc.days, 60);
eq('有时间就不猜关键词', sc.kws.length, 0);
eq('时间标签用月', sc.label, '最近 2 个月');

sc = App.Manage._scope('最近三个月');
eq('「三个月」= 90 天', sc.days, 90);
sc = App.Manage._scope('半年的笔记');
eq('「半年」= 180 天', sc.days, 180);
sc = App.Manage._scope('前阵子记得太乱');
eq('有时间字样但认不出，就全量', sc.label, '全部');
eq('也不按关键词筛', sc.kws.length, 0);

sc = App.Manage._scope('#技术 最近 7 天');
eq('标签+时间能叠', sc.tags.join(',') + '/' + sc.days, '技术/7');

// 候选数决定摘要长度
let nl2 = App.Manage._noteLines(App.Manage._scope('整理一下'));
eq('5 条候选给 200 字', nl2.brief, 200);
eq('清单里带总数', nl2.total, 5);

// ---- 8. 批量改分类（v3.11.5：AI 管理原来拿不到分类列表）----
r = App.Manage._check({ ops: [{ op: 'settype', n: [1, 2, 3], type: '梦境' }] }, map);
eq('settype 展开成 3 条 edit', r.ops.length, 3);
eq('每条都带 type', r.ops.every(o => o.op === 'edit' && o.type === '梦境'), true);
eq('count 里算 3 条改', App.Manage._count(r.ops).edit, 3);
r = App.Manage._check({ ops: [{ op: 'settype', n: [1], type: '  #梦境笔记本 ' }] }, map);
eq('分类名洗干净', r.ops[0].type, '梦境笔记本');
r = App.Manage._check({ ops: [{ op: 'settype', n: [1], type: '' }] }, map);
eq('空分类名丢掉', r.ops.length, 0);
App.Manage._apply([{ op: 'edit', ids: ['n1'], type: '梦境' }]);
eq('分类自动建出来', App.Types.has('梦境'), true);
eq('笔记真的换了分类', App.Store.get('n1').type, '梦境');

// ---- 9. 计划项可以勾掉（v3.11.6）----
eq('默认全都要', App.Manage._pick([{ op: 'del', ids: ['a'] }, { op: 'del', ids: ['b'] }]).length, 2);
eq('勾掉的不执行', App.Manage._pick([{ op: 'del', ids: ['a'] }, { op: 'del', ids: ['b'], on: false }]).length, 1);
eq('全勾掉就是 0', App.Manage._pick([{ op: 'del', ids: ['a'], on: false }]).length, 0);
const selOps = [{ op: 'edit', ids: ['a'] }, { op: 'edit', ids: ['b'], on: false }];
eq('计数只看选中的', App.Manage._count(App.Manage._pick(selOps)).edit, 1);


// ---- 10. 本地先定范围（v3.12.0：省掉一轮 AI 请求）----
eq('标签能本地定', App.Manage._localScope('#技术 整理一下').how, '标签');
eq('时间能本地定', App.Manage._localScope('上个月记的都太碎了').how, '时间');
eq('关键词能本地定', App.Manage._localScope('把讲睡眠的串一下').how, '关键词');
eq('没指向就不定范围', App.Manage._localScope('整理一下').how, '');
eq('本地范围还是原来那套', App.Manage._localScope('#技术 最近 7 天').label, '#技术 · 最近 7 天');
eq('本地认出的范围条数对', App.Manage._applyScope(App.Manage._localScope('#技术')).length, 2);

// ---- 11. 标签改动的加减写法（v3.12.0）----
let tg = App.Manage._tagDiff(['技术', '旧'], ['技术', '书摘']);
has('新增标签带 +', tg, '+#书摘');
has('去掉标签带 −', tg, '−#旧');
eq('没变的标签不重复列', tg.indexOf('+#技术') < 0, true);
has('标签没变时说没变', App.Manage._tagDiff(['a'], ['a']), '没变');
has('标签清空时说无', App.Manage._tagDiff(['a'], []), '−#a');

// ---- 12. 计划里能看见改前改后（v3.12.0）----
const longNote = '原来的第一段。原来的第二段，讲的是别的东西。'.repeat(3);
App.Store.batch(function(items){
  return items.concat([
    { id: 'zz1', ts: now, mt: now, type: '想法', text: longNote, tags: ['想法'], imgs: [], audios: [], links: [], pin: false },
    { id: 'zz2', ts: now - 1, mt: now, type: '想法', text: '引用了 [[被引用的那条|zz3]]', tags: [], imgs: [], audios: [], links: [], pin: false },
    { id: 'zz3', ts: now - 2, mt: now, type: '想法', text: '被引用的那条', tags: [], imgs: [], audios: [], links: [], pin: false }
  ]);
});
const msg = { r: 'a', plan: { summary: '改一条', ops: [
  { op: 'edit', ids: ['zz1'], text: longNote.replace('原来的第二段', '改过的第二段') },
  { op: 'edit', ids: ['zz1'], tags: ['想法', '技术'] },
  { op: 'del', ids: ['zz3'] }
], bad: 0 }, range: '全部', count: '5 / 5', brief: 200, state: 'planned' };
const ph = App.Manage._planHtml(msg, 0);
has('计划里有对照开关', ph, 'data-df="0"');
has('默认收起，不铺 diff', ph, '看改前改后');
eq('收起时不渲染 diff 框', ph.indexOf('class="dfbox"') < 0, true);
msg.plan.ops[0]._df = true;
const ph2 = App.Manage._planHtml(msg, 0);
has('点开后渲染 diff 框', ph2, 'class="dfbox"');
has('diff 里有增删高亮', ph2, 'class="dfd"');
has('diff 里有新增高亮', ph2, 'class="dfa"');
has('标签写加/减', ph2, '+#技术');
has('删除项列出谁在引用', ph2, '被 1 条引用');
has('范围行能让 AI 重挑', ph, 'data-act="rescope"');
eq('对照只出现在改了正文的项上', App.Manage._planHtml(msg, 0).indexOf('data-df="1"') < 0, true);

// ---- 8. 一条删除里带好几条：勾选要能逐条取消 ----
const delOp = { op: 'del', ids: ['zz2', 'zz3'] };
eq('两条删除算 2', App.Manage._count([delOp]).del, 2);
delOp.off = { zz2: 1 };
eq('off 掉一条只算 1', App.Manage._count([delOp]).del, 1);
eq('还剩一条就仍然要执行', App.Manage._pick([delOp]).length, 1);
const phd = App.Manage._planHtml({ r: 'a', plan: { ops: [{ op: 'del', ids: ['zz2', 'zz3'] }], bad: 0 }, state: 'planned' }, 2);
has('每个删除行带自己的 data-gid', phd, 'data-gid="zz2"');
eq('两行都在、顺序跟 ids 一致', phd.indexOf('data-gid="zz2"') < phd.indexOf('data-gid="zz3"'), true);
has('已选按条数算', phd, '已选 2 / 2 项');
delOp.off = { zz2: 1, zz3: 1 };
eq('全 off 就不执行这一项', App.Manage._pick([delOp]).length, 0);
eq('全 off 计数为 0', App.Manage._count([delOp]).total, 0);

// ---- 9. 执行时真的跳过被取消的那条 ----
App.Store.batch(function(){
  return [
    { id: 'd1', ts: now, mt: now, type: '想法', text: '留着', tags: [], imgs: [], audios: [], links: [], pin: false },
    { id: 'd2', ts: now, mt: now, type: '想法', text: '删掉', tags: [], imgs: [], audios: [], links: [], pin: false }
  ];
});
App.Manage._apply([{ op: 'del', ids: ['d1', 'd2'], off: { d1: 1 } }]);
eq('没取消的那条被删了', !!App.Store.get('d2'), false);
eq('取消掉的那条还在', !!App.Store.get('d1'), true);

// ---- 12. merge 不带 tags 的回归（v3.53.2：MAX_TAGS 作用域 Bug）----
App.Store.batch(function(){
  return [
    { id: 'm1', ts: now, mt: now, type: '想法', text: '第一条', tags: ['甲', '乙', '丙', '丁'],
      imgs: ['p1.jpg'], audios: [], links: [], pin: false },
    { id: 'm2', ts: now, mt: now, type: '想法', text: '第二条', tags: ['乙', '戊', '己', '庚'],
      imgs: ['p2.jpg', 'p1.jpg'], audios: [{ p: 'a.m4a', ms: 1000 }], links: [], pin: false },
    { id: 'm3', ts: now, mt: now, type: '想法', text: '第三条', tags: ['辛', '壬', '癸', '子'],
      imgs: [], audios: [], links: [], pin: false },
    { id: 'm4', ts: now, mt: now, type: '想法', text: '留着不动', tags: ['甲'], imgs: [], audios: [], links: [], pin: false }
  ];
});
App.Manage._apply([{ op: 'merge', ids: ['m1', 'm2', 'm3'] }, { op: 'add', text: '同一批新加的', type: '想法' }]);
const mm = App.Store.get('m1');
eq('merge 没 give up：keep 还在', !!mm, true);
eq('没指定 tags 也自动合并原标签', mm.tags.join(','), '甲,乙,丙,丁,戊,己,庚,辛');
eq('标签按 CFG.tags 封顶 8 个', mm.tags.length, App.ManagePlan.CFG.tags);
eq('被合并的 m2/m3 删干净', S.items.some(x => x.id === 'm2' || x.id === 'm3'), false);
eq('别的笔记 m4 没被碰', !!App.Store.get('m4'), true);
eq('图片合并去重', mm.imgs.join(','), 'p1.jpg,p2.jpg');
eq('语音合并保留', mm.audios.length + ':' + mm.audios[0].p + ':' + mm.audios[0].ms, '1:a.m4a:1000');
eq('正文按顺序拼接', mm.text, '第一条\n\n第二条\n\n第三条');
eq('同批次后续 add 也执行了', S.items.filter(x => x.text === '同一批新加的').length, 1);
eq('merge 后总条数 = 原 4 - 被并 2 + 新加 1', S.items.length, 3);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
