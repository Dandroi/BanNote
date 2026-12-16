/* 21-dialog：通用对话会话的数据层
   覆盖：增删查、标题自动取、上限裁剪、get 给副本、上下文标签与注入块、
        导入合并（本地优先）、脏数据不进门 */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';

const FILES = {};
global.window = global;
global.document = { readyState: 'complete', getElementById() { return null; },
  querySelectorAll() { return []; }, querySelector() { return null; },
  addEventListener() {}, createElement() { return { style: {}, setAttribute() {}, appendChild() {} }; } };
global.App = {
  Store: {
    readJson(n, d) { return FILES[n] ? JSON.parse(FILES[n]) : d; },
    writeJson(n, o) { FILES[n] = JSON.stringify(o); }
  }
};
eval(fs.readFileSync(BASE + '21-dialog.js', 'utf8'));
const D = App.Dialog;

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}
function ok(name, cond) { eq(name, !!cond, true); }
function reset() { delete FILES['dialogs.json']; }

/* 1. 空库 */
reset();
eq('空库没有会话', D.list(), []);
eq('取不存在的会话给 null', D.get('nope'), null);

/* 2. 建会话 */
reset();
const d1 = D.create({});
ok('建出来有 id', !!d1.id);
eq('默认标题', d1.t, '新对话');
eq('默认场景 ask', d1.sc, 'ask');
eq('默认没上下文', d1.ctx, null);
eq('列表里有一条', D.list().length, 1);

/* 3. 标题自动取第一条用户消息 */
D.add(d1.id, 'u', '这个想法要怎么落地？我想先想清楚边界');
eq('标题取用户第一句（正好 18 字不加省略号）', D.get(d1.id).t, '这个想法要怎么落地？我想先想清楚边界');
eq('超过 18 字才加省略号', D.titleOf('一二三四五六七八九十一二三四五六七八九十'), '一二三四五六七八九十一二三四五六七八…');
D.add(d1.id, 'u', '第二句不改标题');
eq('后来的用户消息不改标题', D.get(d1.id).t.indexOf('第二句') < 0, true);

/* 4. 空消息不收 */
eq('空消息返回 null', D.add(d1.id, 'u', '   '), null);
eq('消息条数没变', D.get(d1.id).ms.length, 2);

/* 5. get 给的是副本 */
const copy = D.get(d1.id);
copy.t = '被外面改了';
copy.ms.push({ r: 'u', t: '外挂的', ts: Date.now() });
eq('改副本不影响存储（标题）', D.get(d1.id).t !== '被外面改了', true);
eq('改副本不影响存储（消息）', D.get(d1.id).ms.length, 2);

/* 6. 手动改标题 */
D.setTitle(d1.id, '边界这件事');
eq('手动标题生效', D.get(d1.id).t, '边界这件事');
eq('空标题回到默认', (D.setTitle(d1.id, '  '), D.get(d1.id).t), '新对话');

/* 7. 消息上限 200 */
reset();
const d2 = D.create({});
for (let i = 0; i < 210; i++) D.add(d2.id, i % 2 ? 'a' : 'u', '消息' + i);
eq('单会话只留 200 条', D.get(d2.id).ms.length, 200);
eq('留下的是最新的', D.get(d2.id).ms[199].t, '消息209');
eq('最旧的被挤掉', D.get(d2.id).ms[0].t, '消息10');

/* 8. 会话上限 40 */
reset();
for (let i = 0; i < 45; i++) {
  const d = D.create({ t: '会话' + i });
  D.add(d.id, 'u', 'x' + i);
}
eq('最多留 40 个会话', D.list().length, 40);

/* 9. 按最近说话时间倒序 */
reset();
function tick(){ const t = Date.now(); while (Date.now() === t) {} }
const a = D.create({ t: 'A' });
const b = D.create({ t: 'B' });
tick();
D.add(a.id, 'u', '刚说的');
eq('最近说话的在最前面', D.list()[0].t, 'A');

/* 10. 删除 / 清空 */
eq('删掉存在返回 true', D.del(a.id), true);
eq('删掉不存在返回 false', D.del('zzz'), false);
eq('删完少一个', D.list().length, 1);
D.clear();
eq('清空后没有会话', D.list(), []);

/* 11. 上下文标签 */
eq('笔记上下文标签', D.ctxLabel({ k: 'note', t: '边界' }), '📄 边界');
eq('资讯上下文标签', D.ctxLabel({ k: 'feed', t: '某篇文章' }), '📰 某篇文章');
eq('选中文字标签', D.ctxLabel({ k: 'text', t: '' }), '✏️ 选中的文字');
eq('没上下文给空串', D.ctxLabel(null), '');
eq('上下文缺标题有兜底', D.ctxLabel({ k: 'note', t: '' }), '📄 这条笔记');

/* 12. 上下文注入块 */
const blk = D.ctxBlock({ k: 'note', t: '边界' }, '正文内容');
ok('注入块带【正在看的笔记】', blk.indexOf('【正在看的笔记】') >= 0);
ok('注入块带标题', blk.indexOf('「边界」') >= 0);
ok('注入块带正文', blk.indexOf('正文内容') >= 0);
const longBlk = D.ctxBlock({ k: 'feed', t: 'x' }, 'z'.repeat(13000));
ok('超长正文截断并说明', longBlk.indexOf('只给了前 12000 字') >= 0);
ok('不会把 13000 字全塞进去', longBlk.indexOf('z'.repeat(12100)) < 0);
eq('没有正文就不注入', D.ctxBlock({ k: 'note', t: 'x' }, ''), '');
eq('没有上下文就不注入', D.ctxBlock(null, '正文'), '');

/* 13. 导入合并 */
reset();
const local = D.create({ t: '本地的' });
D.add(local.id, 'u', '本地一句');
const before = D.list().length;
const addN = D.mergeFrom({
  v: 1,
  list: [
    { id: 'imp1', t: '导入的', sc: 'ask', ms: [{ r: 'u', t: '外来内容', ts: 1 }], ts: 1, mt: 1 },
    { id: local.id, t: '想覆盖我', ms: [{ r: 'u', t: '不该进来', ts: 2 }], ts: 2, mt: 2 },
    { id: '', t: '没 id 的脏东西' },
    { id: 'imp2', ms: '不是数组' }
  ]
});
eq('只合并了一条干净的', addN, 1);
eq('总数 = 原来 + 1', D.list().length, before + 1);
ok('导入的能查到', !!D.get('imp1'));
eq('同 id 不覆盖本地', D.get(local.id).t, '本地的');
eq('同 id 的消息也没被塞进来', D.get(local.id).ms.length, 1);
eq('重复合并是幂等的', D.mergeFrom({ list: [{ id: 'imp1', t: '再来一次', ms: [{ r: 'u', t: 'x', ts: 1 }] }] }), 0);

/* 14. 脏数据在读取时被挡掉 */
FILES['dialogs.json'] = JSON.stringify({ v: 1, list: [
  { id: 'g1', t: '', ms: [{ r: 'u', t: '正常', ts: 5 }], ts: 5, mt: 5 },
  { t: '没有 id' },
  { id: 'g2', ms: [{ r: 'u', t: '', ts: 1 }] },
  null
]});
eq('读取时丢掉没有 id / null 的', D.list().length, 2);
eq('脏消息被过滤后会话还在', D.get('g2').ms.length, 0);
eq('没 id 的进不来', D.get('') , null);
eq('没标题的给默认标题', D.list()[0].t, '新对话');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
