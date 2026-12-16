/* t-import-merge —— 导入备份时各模块的合并入口
   v3.25.0 之前导出包里有 prompts / settle / chats / feed / draft / article，导入却不搬。
   这里守各模块 mergeFrom 的规矩：本地已有的不盖、脏数据跳过、封顶和过期照旧生效。
   「19-port 到底有没有去调它们」由 t-export.js 的守卫看着。 */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';

/* ---------- 最小环境 ---------- */
const els = {};
function mkEl(id) {
  return {
    id, style: {}, className: '', value: '', textContent: '', innerHTML: '',
    children: [], scrollTop: 0, scrollHeight: 0, _attrs: {},
    setAttribute(k, v) { this._attrs[k] = String(v); },
    getAttribute(k) { return (k in this._attrs) ? this._attrs[k] : ''; },
    addEventListener() {}, appendChild() {},
    querySelector() { return null; }, querySelectorAll() { return []; },
    set onclick(v) { this._click = v; }, get onclick() { return this._click || null; },
    set oninput(v) { this._input = v; }, get oninput() { return this._input || null; },
    set onchange(v) { this._change = v; }, get onchange() { return this._change || null; }
  };
}
const FILES = {};
global.window = global;
global.document = {
  readyState: 'loading',
  getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelectorAll() { return []; }, addEventListener() {}, createElement() { return mkEl('c'); }
};
global.XB = {
  load() { return global.__MEMO || ''; }, save() {}, rewrite(a) { global.__MEMO = a; }, writeIndex() {},
  readText(n) { return FILES[n] || ''; }, writeText(n, t) { FILES[n] = t; },
  dirPath() { return '/fake'; }, copy() {}, shared() { return null; }, ver() { return '3.25.0'; },
  readRel(n) { return FILES[n] || ''; }, listFiles() { return '[]'; },
  moveFiles() { return 0; }, clearDir() {}, delFile() {}
};

['09-index', '10-core', '12-tags', '15-store', '34-draft', '43-prompts', '62-chat', '67-settle', '61-feed-data', '62-feed-pull', '63-feed-pick', '68-feed']
  .forEach(f => eval(fs.readFileSync(BASE + f + '.js', 'utf8')));

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) { pass++; }
  else { fail++; console.log('FAIL ' + name + '\n   got : ' + JSON.stringify(got) + '\n   want: ' + JSON.stringify(want)); }
}
function ok(name, c) { if (c) { pass++; } else { fail++; console.log('FAIL ' + name); } }

/* ================= 提示词库 ================= */
App.Prompts.init();
eq('prompts 首次启动写 14 条内置', App.Prompts.list().length, 14);

const PSRC = { v: 2, list: [
  { id: 'p-mine', n: '我的方法', desc: '自用', prompt: '照这个来', scope: 'note', idea: '' },
  { id: 'b-sum', n: '被改过的摘要', desc: 'x', prompt: '备份里的版本', scope: 'note' },
  { id: 'bad-1', n: '没 prompt', desc: '', prompt: '' },
  { id: '', n: '没 id', prompt: 'x' }
] };
eq('prompts 补 1 条（撞 id 不盖、脏的跳过）', App.Prompts.mergeFrom(PSRC), 1);
eq('prompts 总数 15', App.Prompts.list().length, 15);
eq('prompts 撞 id 的以本地为准', App.Prompts.get('b-sum').n, '提炼摘要');
eq('prompts 新条目落盘', JSON.parse(FILES['prompts.json']).list.filter(x => x.id === 'p-mine').length, 1);
eq('prompts 脏 src 不动', App.Prompts.mergeFrom(null), 0);
eq('prompts 重复合并是幂等的', App.Prompts.mergeFrom(PSRC), 0);

/* ================= 草稿 ================= */
const now = Date.now();
FILES['draft.json'] = JSON.stringify({ v: 1, d: { n1: { t: '本地正在写', mt: now } } });
eq('draft 同 key 不盖', App.Draft.mergeFrom({ v: 1, d: { n1: { t: '备份里的', mt: now } } }), 0);
eq('draft 本地那份没被动', App.Draft.get('n1').t, '本地正在写');
eq('draft 补进新目标', App.Draft.mergeFrom({ v: 1, d: { n2: { t: '备份草稿', mt: now } } }), 1);
eq('draft 空草稿不补', App.Draft.mergeFrom({ v: 1, d: { n3: { t: '   ', mt: now } } }), 0);
eq('draft 过期的补了也白补', App.Draft.mergeFrom({ v: 1, d: { n4: { t: '一周前的', mt: now - 8 * 86400000 } } }), 0);
eq('draft 脏 src 不动', App.Draft.mergeFrom({ v: 2, d: {} }), 0);

/* ================= 继续聊的会话 ================= */
FILES['chats.json'] = JSON.stringify({ r1: { msgs: [{ role: 'user', text: '本地' }], ts: 100 } });
eq('chat 同 reportId 不盖', App.Chat.mergeFrom({ r1: { msgs: [{ role: 'user', text: '备份' }], ts: 200 } }), 0);
eq('chat 补新会话', App.Chat.mergeFrom({ r2: { msgs: [{ role: 'user', text: '备份会话' }], ts: 300 } }), 1);
eq('chat 落盘两份', Object.keys(JSON.parse(FILES['chats.json'])).length, 2);
eq('chat 脏条目跳过', App.Chat.mergeFrom({ r9: { msgs: '不是数组' }, r8: null }), 0);

const many = [];
for (let i = 0; i < 100; i++) many.push({ role: 'user', text: 'm' + i });
App.Chat.mergeFrom({ r3: { msgs: many, ts: 400 } });
eq('chat 单份封顶 80 条', JSON.parse(FILES['chats.json']).r3.msgs.length, 80);
eq('chat 留的是后 80 条', JSON.parse(FILES['chats.json']).r3.msgs[79].text, 'm99');

const big = {};
for (let k = 0; k < 25; k++) big['x' + k] = { msgs: [{ role: 'user', text: 'x' }], ts: 1000 + k };
App.Chat.mergeFrom(big);
const allChats = JSON.parse(FILES['chats.json']);
eq('chat 总数封顶 20 份', Object.keys(allChats).length, 20);
ok('chat 最旧的被淘汰', !allChats.r1);
ok('chat 最新的还在', !!allChats.x24);

/* ================= AI 沉淀 ================= */
FILES['settle.json'] = JSON.stringify({
  v: 1, budget: 30000,
  propose: { ts: 500, items: [{ name: '本地主题', why: 'x', ids: ['a'] }] },
  snaps: [{ id: 's1', ts: 100, title: '本地旧版', text: '本地正文', noteId: 'n1' }]
});
const r1 = App.Settle.mergeFrom({
  v: 1, budget: 999,
  propose: { ts: 900, items: [{ name: '备份主题', why: 'y', ids: ['b'] }] },
  snaps: [
    { id: 's1', ts: 100, title: '备份里同 id', text: '不该盖', noteId: 'n1' },
    { id: 's2', ts: 200, title: '备份旧版', text: '备份正文', noteId: 'n2' },
    { id: '', ts: 300, title: '脏的', text: 'x' }
  ]
});
eq('settle 快照补 1 份', r1.snaps, 1);
eq('settle 候选用备份里更新的', r1.propose, true);
const sdb = App.Settle._db();
eq('settle 同 id 快照不盖', sdb.snaps.filter(s => s.id === 's1')[0].title, '本地旧版');
eq('settle 新快照在', sdb.snaps.filter(s => s.id === 's2').length, 1);
eq('settle budget 不动（那是他调过的）', sdb.budget, 30000);
eq('settle 候选取新的', sdb.propose.items[0].name, '备份主题');
eq('settle 落盘', JSON.parse(FILES['settle.json']).snaps.length, 2);

const r2 = App.Settle.mergeFrom({ v: 1, propose: { ts: 100, items: [{ name: '更老的', why: '', ids: [] }] }, snaps: [] });
eq('settle 备份候选更旧就不用', r2.propose, false);
eq('settle 候选没被盖', App.Settle._db().propose.items[0].name, '备份主题');
eq('settle 脏 src 不动', App.Settle.mergeFrom(null).snaps, 0);

const snaps30 = [];
for (let i = 0; i < 30; i++) snaps30.push({ id: 'm' + i, ts: 2000 + i, title: 't' + i, text: 'x', noteId: '' });
App.Settle.mergeFrom({ v: 1, snaps: snaps30 });
eq('settle 快照封顶 20 份', App.Settle._db().snaps.length, 20);
ok('settle 留的是最新的', App.Settle._db().snaps[0].id === 'm29');

/* ================= 资讯 ================= */
FILES['feed.json'] = JSON.stringify({
  v: 3, last: 0, picks: null,
  feeds: [{ id: 'fA', name: '本地源', url: 'http://a/rss', cat: '科技', on: true, ok: 111, err: '' }],
  items: [{ id: 'i1', f: 'fA', t: '本地条目', u: 'http://a/1', s: '', ts: now, img: '', rd: 1, st: 0 }]
});
const fr = App.Feed.mergeFrom({
  v: 3,
  feeds: [
    { id: 'fA', name: '备份里同 id', url: 'http://a/rss', cat: '科技', on: false },
    { id: 'fB', name: '备份新源', url: 'http://b/rss', cat: '商业', on: true, err: '上次抓取出错' }
  ],
  items: [
    { id: 'i1', f: 'fA', t: '备份里同一条', u: 'http://a/1', ts: now },
    { id: 'i2', f: 'fB', t: '备份新条目', u: 'http://b/2', ts: now }
  ],
  picks: { d: '2026-12-04', ids: ['i2'], why: { i2: '值得读' }, ts: 900 }
});
eq('feed 源补 1 个', fr.feeds, 1);
eq('feed 条目补 1 条', fr.items, 1);
eq('feed 精选用备份的', fr.picks, true);
const fd = App.State.feed;
eq('feed 同 id 源不盖', fd.feeds.filter(f => f.id === 'fA')[0].name, '本地源');
eq('feed 本地已读状态保住', fd.items.filter(i => i.id === 'i1')[0].rd, 1);
eq('feed 同一条标题不盖', fd.items.filter(i => i.id === 'i1')[0].t, '本地条目');
eq('feed 新源 id 跟备份一致（条目靠它挂源）', fd.feeds.filter(f => f.name === '备份新源')[0].id, 'fB');
eq('feed 不把「上次出错」带到新设备', fd.feeds.filter(f => f.id === 'fB')[0].err, '');
eq('feed 本地精选更新时不用备份的', App.Feed.mergeFrom({ feeds: [], picks: { d: '2026-12-04', ids: ['i1'], ts: 100 } }).picks, false);
eq('feed 脏 src 不动', App.Feed.mergeFrom({ feeds: 'x' }).feeds, 0);

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
