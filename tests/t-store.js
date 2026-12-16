/* 15-store：唯一数据层
   覆盖：加载容错 / 字段补默认 / 标签归一 / 读写往返 / 写操作与事件 /
        批量事务 / 索引文本 / readJson·writeJson / 边界（空库、脏数据） */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';

/* ---------- 假环境 ---------- */
const FILES = {};
const LOG = { rewrite: 0, index: 0 };
let writeTextBoom = false;

global.window = global;
global.document = {
  readyState: 'complete',
  getElementById() { return null; },
  querySelectorAll() { return []; },
  querySelector() { return null; },
  addEventListener() {},
  createElement() { return { style: {}, setAttribute() {}, appendChild() {} }; }
};
global.XB = {
  load() { return FILES['memo.jsonl'] || ''; },
  rewrite(s) { LOG.rewrite++; FILES['memo.jsonl'] = s; },
  writeIndex(s) { LOG.index++; FILES['index.md'] = s; },
  readText(n) { return FILES[n] || ''; },
  writeText(n, t) { if (writeTextBoom) throw new Error('boom'); FILES[n] = t; },
  dirPath() { return '/fake/dir'; }
};

['09-index', '10-core', '12-tags', '14-types', '15-store']
  .forEach(f => eval(fs.readFileSync(BASE + f + '.js', 'utf8')));

const S = App.Store;
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) { pass++; console.log('ok  ', name); }
  else {
    fail++;
    console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want));
  }
}
function ok(name, cond) { eq(name, !!cond, true); }
function reset(log) { if (log) { LOG.rewrite = 0; LOG.index = 0; } }
/* 拿一份干净内存：先写 raw 到假盘，再 init */
function load(raw) {
  FILES['memo.jsonl'] = raw || '';
  App.Types.init();
  S.init();
}
/* 一份「什么都有」的正常记录 */
const T1 = 1764600000000, T2 = 1764700000000, T3 = 1764800000000;

/* 全局监听，测 emit 用 */
let hits = 0;
S.onChange(function () { hits++; });

/* ========== 1. 加载容错 ========== */
load('');
eq('空库：items 为空', S.all(), []);

load('\n\n   \n');
eq('只有空白行：items 为空', S.all(), []);

load([
  '{"id":"a1","ts":' + T1 + ',"text":"好的一条"}',
  '这不是 JSON',
  '{"ts":' + T2 + ',"text":"没有 id"}',
  'null',
  '[1,2,3]',
  '42',
  '{"id":"a2","ts":' + T2 + ',"text":"另一条"}'
].join('\n'));
eq('坏行/空值/缺 id 全部跳过，好的留下', S.all().map(x => x.id), ['a1', 'a2']);

load('{"id":"b1","ts":' + T1 + '}');
const b1 = S.get('b1');
eq('缺 type 补默认分类', b1.type, App.Types.def());
eq('缺 text 补空串', b1.text, '');
eq('缺 tags 补空数组', b1.tags, []);
eq('缺 imgs 补空数组', b1.imgs, []);
eq('缺 audios 补空数组', b1.audios, []);
eq('缺 links 补空数组', b1.links, []);
eq('缺 mt 回退到 ts', b1.mt, T1);

/* 旧记录只有 ts、没有 mt（v3.9 之前的格式） */
load('{"id":"b2","ts":' + T2 + ',"mt":' + T3 + ',"text":"有新 mt"}');
eq('有 mt 就保留', S.get('b2').mt, T3);

/* ts 也没有：补成现在（不早于今天零点） */
load('{"id":"b3","text":"啥都没带"}');
const b3 = S.get('b3');
ok('ts 缺失补成当前时间', Math.abs(b3.ts - Date.now()) < 10000);
eq('mt 跟着 ts 走', b3.mt, b3.ts);

/* 标签归一 */
load('{"id":"t1","ts":' + T1 + ',"tags":["#概念","a / b","c/","#x/ y ","概念"]}');
eq('标签：去 #、规整斜杠、去尾斜杠、去重',
  S.get('t1').tags, ['概念', 'a/b', 'c', 'x/y']);

/* 非字符串标签直接丢，不生成 "[object Object]" 这种垃圾标签 */
load('{"id":"t0","ts":' + T1 + ',"tags":[null,1,{"a":1},"正常"]}');
eq('标签数组里混了非字符串：只留字符串', S.get('t0').tags, ['正常']);

/* 脏 tags（不是数组）不许把整条笔记吞掉 */
load('{"id":"t2","ts":' + T1 + ',"text":"tags 写坏了","tags":"概念"}');
ok('tags 不是数组时笔记仍保留', !!S.get('t2'));
eq('  tags 被清成空数组', S.get('t2') && S.get('t2').tags, []);

/* 脏 text（不是字符串）不许让索引崩 */
load('{"id":"t3","ts":' + T1 + ',"text":123456,"tags":[]}');
ok('text 是数字时笔记仍保留', !!S.get('t3'));
eq('  text 被规整成字符串', S.get('t3') && S.get('t3').text, '123456');
let idxBoom = null;
try { S.indexMd(); } catch (e) { idxBoom = e; }
eq('  脏 text 下生成索引不抛异常', idxBoom, null);

/* XB.load 抛异常 */
global.XB.load = function () { throw new Error('load boom'); };
S.init();
eq('XB.load 抛异常：当成空库', S.all(), []);
global.XB.load = function () { return FILES['memo.jsonl'] || ''; };

/* baseDir */
eq('init 记下数据目录', App.State.baseDir, '/fake/dir');

/* ========== 2. 读写往返 ========== */
load('');
eq('空库 allJson 是空串', S.allJson(), '');
eq('空库索引只有标题（含 0 条）', /共 0 条/.test(S.indexMd()), true);

load('{"id":"r1","ts":' + T1 + ',"text":"中文 \\"引号\\" 和 emoji 😀","tags":["a/b"]}');
const dumped = S.allJson();
ok('allJson 末尾带换行', /\n$/.test(dumped));
const before = JSON.stringify(S.all());
load(dumped);
eq('落盘再读回来内容一致', JSON.stringify(S.all()), before);
eq('特殊字符往返不坏', S.get('r1').text, '中文 "引号" 和 emoji 😀');
eq('标签往返不坏', S.get('r1').tags, ['a/b']);

/* ========== 3. 写操作 + 事件 ========== */
load('{"id":"w1","ts":' + T1 + ',"text":"一"}');
reset(true);
const h0 = hits;
S.add({ id: 'w2', ts: T2, text: '二', type: '想法', tags: [], imgs: [], audios: [], links: [] });
eq('add 后内存多一条', S.all().length, 2);
eq('add 落盘一次', LOG.rewrite, 1);
eq('add 不立刻写索引（懒生成，停手 4 秒才写）', LOG.index, 0);
eq('add 触发一次 onChange', hits - h0, 1);
ok('add 写进了假盘', /"id":"w2"/.test(FILES['memo.jsonl']));
S.flushIndex(true);
ok('强制 flushIndex 之后索引里出现新笔记', /id=w2/.test(FILES['index.md']));

reset(true);
const h1 = hits;
S.addMany([
  { id: 'w3', ts: T3, text: '三', type: '想法', tags: [], imgs: [], audios: [], links: [] },
  { id: 'w4', ts: T3, text: '四', type: '想法', tags: [], imgs: [], audios: [], links: [] }
]);
eq('addMany 一次加两条', S.all().length, 4);
eq('addMany 只落盘一次', LOG.rewrite, 1);
eq('addMany 只发一次事件', hits - h1, 1);

reset(true);
S.addMany([]);
eq('addMany 空数组不落盘', LOG.rewrite, 0);
S.addMany(null);
eq('addMany null 不崩也不落盘', LOG.rewrite, 0);

reset(true);
S.remove('w2');
eq('remove 后没了', S.get('w2'), null);
eq('remove 落盘一次', LOG.rewrite, 1);
reset(true);
S.remove('不存在的 id');
eq('remove 不存在的 id：原样落盘一次、不崩', [S.all().length, LOG.rewrite], [3, 1]);

reset(true);
S.removeMany(['w3', 'w4', '也没有']);
eq('removeMany 按 id 批量删', S.all().map(x => x.id), ['w1']);
eq('removeMany 只落盘一次', LOG.rewrite, 1);
reset(true);
S.removeMany([]);
eq('removeMany 空数组：不崩', [S.all().length, LOG.rewrite], [1, 1]);

/* update */
load('{"id":"u1","ts":' + T1 + ',"mt":' + T1 + ',"text":"旧"}');
reset(true);
const t0 = Date.now();
const ret = S.update('u1', { text: '新', pin: 1 });
eq('update 返回 true', ret, true);
eq('update 改了字段', S.get('u1').text, '新');
ok('update 把 mt 刷成现在', S.get('u1').mt >= t0);
eq('update 落盘一次', LOG.rewrite, 1);
reset(true);
eq('update 不存在的 id 返回 false', S.update('没有', { text: 'x' }), false);
eq('  且不落盘', LOG.rewrite, 0);

/* pin */
load('{"id":"p1","ts":' + T1 + '}');
S.pin('p1');
eq('pin 无参 = 切换成 true', S.get('p1').pin, true);
S.pin('p1');
eq('再切回 false', S.get('p1').pin, false);
S.pin('p1', true);
eq('pin(id,true) 明确置 true', S.get('p1').pin, true);
S.pin('p1', false);
eq('pin(id,false) 明确置 false', S.get('p1').pin, false);

/* get */
eq('get 不存在的 id 返回 null', S.get('没有这个'), null);

/* ========== 4. 批量事务 batch ========== */
load([
  '{"id":"b1","ts":' + T1 + ',"text":"一","mt":' + T1 + '}',
  '{"id":"b2","ts":' + T2 + ',"text":"二","mt":' + T2 + '}',
  '{"id":"b3","ts":' + T3 + ',"text":"三","mt":' + T3 + '}'
].join('\n'));
reset(true);
let copySeen = null;
const rNull = S.batch(function (list) {
  copySeen = list;
  list[0].text = '原地改副本里的对象';
  return null;
});
ok('batch 拿到的是副本数组', copySeen !== S.all());
eq('batch 不返回数组：拒绝提交（v3.53.3）', S.get('b1').text, '一');
eq('  返回 ok:false', rNull.ok, false);

reset(true);
S.batch(function (list) {
  return list.filter(function (x) { return x.id !== 'b2'; });
});
eq('batch 返回新数组就采用', S.all().map(x => x.id), ['b1', 'b3']);
eq('batch 只落盘一次', LOG.rewrite, 1);

reset(true);
const h2 = hits;
const rBoomBatch = S.batch(function () { throw new Error('事务里炸了'); });
eq('batch 里抛异常：数据不动', S.all().map(x => x.id), ['b1', 'b3']);
eq('  不落盘、不通知界面（v3.53.3 起）', [LOG.rewrite, hits - h2], [0, 0]);
eq('  返回 ok:false 且带错误信息', [rBoomBatch.ok, /事务里炸了/.test(rBoomBatch.error)], [false, true]);

/* ========== 5. 索引文本 ========== */
load([
  '{"id":"i1","ts":' + T1 + ',"text":"早","type":"想法","tags":[]}',
  '{"id":"i2","ts":' + T3 + ',"text":"晚","type":"灵感","tags":["甲/乙"],"imgs":["a.jpg","b.jpg"],"links":["http://x"]}'
].join('\n'));
const md = S.indexMd();
ok('索引头写共几条', /共 2 条/.test(md));
ok('索引头带「最后更新」', /最后更新 \d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(md));
ok('索引按时间倒序（新的在前）', md.indexOf('id=i2') < md.indexOf('id=i1'));
ok('索引里标签带 #', /#甲\/乙/.test(md));
ok('索引里标图数', /\[2图\]/.test(md));
ok('索引里标链接', /\[链接\]/.test(md));
ok('每行以 id= 结尾', /id=i2\n/.test(md));

const long = 'x'.repeat(80);
load('{"id":"i3","ts":' + T1 + ',"text":"' + long + '"}');
ok('正文超 60 字被截断并加省略号', /x{60}…/.test(S.indexMd()));

load('{"id":"i4","ts":' + T1 + ',"text":"第一行\\n第二行\\t第三行"}');
ok('正文里的换行/制表压成空格', /第一行 第二行 第三行/.test(S.indexMd()));

/* ========== 6. readJson / writeJson ========== */
load('');
eq('writeJson 再 readJson 拿得回', (S.writeJson('t.json', { a: 1 }), S.readJson('t.json', null)), { a: 1 });
eq('文件不存在返回默认值', S.readJson('没有这个文件.json', { d: 1 }), { d: 1 });
FILES['bad.json'] = '不是 JSON{';
eq('坏 JSON 返回默认值不崩', S.readJson('bad.json', '默认'), '默认');
FILES['empty.json'] = '';
eq('空文件返回默认值', S.readJson('empty.json', 5), 5);
eq('没给默认值时返回 undefined', S.readJson('empty.json'), undefined);

writeTextBoom = true;
let wBoom = null;
try { S.writeJson('boom.json', { a: 1 }); } catch (e) { wBoom = e; }
eq('writeJson 落盘失败不往外抛', wBoom, null);
writeTextBoom = false;

/* ========== 7. 边界：事件与落盘失败 ========== */
load('{"id":"e1","ts":' + T1 + ',"text":"一"}');
global.XB.rewrite = function () { throw new Error('rewrite boom'); };
let rBoom = null;
const h3 = hits;
try { S.add({ id: 'e2', ts: T2, text: '二', type: '想法', tags: [], imgs: [], audios: [], links: [] }); }
catch (e) { rBoom = e; }
eq('落盘失败不往外抛', rBoom, null);
eq('  内存照样加上了', S.all().length, 2);
eq('  界面照样收到通知', hits - h3, 1);
global.XB.rewrite = function (s) { LOG.rewrite++; FILES['memo.jsonl'] = s; };

/* 监听器抛异常不能影响别的监听器，也不能影响主流程 */
load('{"id":"e3","ts":' + T1 + ',"text":"一"}');
let goodHits = 0;
S.onChange(function () { throw new Error('监听器炸了'); });
S.onChange(function () { goodHits++; });
let lBoom = null;
try { S.add({ id: 'e4', ts: T2, text: '二', type: '想法', tags: [], imgs: [], audios: [], links: [] }); }
catch (e) { lBoom = e; }
eq('监听器抛异常不影响主流程', lBoom, null);
eq('  后面的监听器照样收到', goodHits, 1);
eq('  数据照样写进去了', S.all().length, 2);

/* days：按自然日去重 */
load([
  '{"id":"d1","ts":' + T1 + '}',
  '{"id":"d2","ts":' + (T1 + 60000) + '}',
  '{"id":"d3","ts":' + (T1 + 86400000) + '}'
].join('\n'));
eq('days 按自然日去重', S.days(), 2);
load('');
eq('空库 days = 0', S.days(), 0);

console.log('\n' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
