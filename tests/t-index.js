/* 09-index + Store 的索引（v3.39.0）
   覆盖：id 表 / 标签计数 / 反向链接跟全量重算一致（随机 500 次操作对照）/
        就地改再 changed(id) / 重复标签只算一次 / 删笔记去掉它的出链 /
        改正文换出链 / 有人绕过 Store 直接改 S.items 能自愈 / emit 带变更集 */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';

const FILES = {};
global.window = global;
const TOAST_EL = { textContent: '', className: '', _h: 0, innerHTML: '', querySelector() { return null; } };
global.document = {
  readyState: 'complete', visibilityState: 'visible',
  getElementById(id) { return id === 'toast' ? TOAST_EL : null; },
  querySelectorAll() { return []; }, querySelector() { return null; },
  addEventListener() {}, createElement() { return { style: {}, setAttribute() {}, appendChild() {} }; }
};
global.XB = {
  load() { return FILES['memo.jsonl'] || ''; },
  rewrite(s) { FILES['memo.jsonl'] = s; return true; },
  writeIndex(s) { FILES['index.md'] = s; },
  readText(n) { return FILES[n] || ''; },
  writeText(n, t) { FILES[n] = t; return true; },
  appendText(n, t) { FILES[n] = (FILES[n] || '') + t; return true; },
  flush() {},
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

/* ---------- 参照实现：全量重算，跟索引对拍 ---------- */
function refTags(items) {
  const c = {};
  items.forEach(it => {
    const seen = {};
    (it.tags || []).forEach(t => { if (seen[t]) return; seen[t] = 1; c[t] = (c[t] || 0) + 1; });
  });
  return c;
}
function refBack(items) {
  const RE = /\[\[([^\]|\n]{1,40})\|([a-z0-9]{2,24})\]\]/g;
  const out = {};
  items.forEach(src => {
    const seen = {};
    String(src.text || '').replace(RE, (m, t, id) => {
      if (!seen[id]) { seen[id] = 1; (out[id] = out[id] || []).push(src.id); }
    });
  });
  Object.keys(out).forEach(k => out[k].sort());
  return out;
}
function sortObj(o) {
  const r = {};
  Object.keys(o).sort().forEach(k => { r[k] = o[k]; });
  return r;
}
function sortedTags() { return sortObj(S.tagCounts()); }
function sortedBack() {
  const got = {};
  S.all().forEach(it => {
    S.backlinks(it.id).forEach(x => { (got[it.id] = got[it.id] || []).push(x.id); });
  });
  Object.keys(got).forEach(k => got[k].sort());
  return got;
}

function note(i, text, tags) {
  return { id: 'n' + i, ts: 1764000000000 + i * 1000, mt: 1764000000000 + i * 1000,
    type: '想法', text: text || ('笔记 ' + i), tags: tags || [], imgs: [], audios: [], links: [] };
}

/* ========== 1. 基本：byId / 标签计数 ========== */
FILES['memo.jsonl'] = [
  note(1, '第一条', ['技术']),
  note(2, '第二条', ['技术', '读书']),
  note(3, '第三条', ['读书'])
].map(x => JSON.stringify(x)).join('\n') + '\n';
App.Types.init();
S.init();

eq('get 拿得到', S.get('n2').text, '第二条');
eq('get 拿不到就是 null', S.get('没有这个'), null);
eq('标签计数', S.tagCounts(), { 技术: 2, 读书: 2 });
eq('标签计数跟全量重算一致', sortedTags(), sortObj(refTags(S.all())));
eq('按标签取 id', S.idsOfTag('技术').sort(), ['n1', 'n2']);

/* ========== 2. 反向链接 ========== */
S.update('n1', { text: '引用了 [[第二条|n2]]' });
eq('出链进了反向链接', S.backlinks('n2').map(x => x.id), ['n1']);
S.update('n3', { text: '也引用 [[第二条|n2]]' });
eq('两条都引用', S.backlinks('n2').map(x => x.id).sort(), ['n1', 'n3']);
eq('反向链接跟全量重算一致', sortedBack(), refBack(S.all()));

S.update('n1', { text: '不引用了' });
eq('改正文：旧出链摘掉', S.backlinks('n2').map(x => x.id), ['n3']);
eq('改正文：旧正文的出链也没了', S.backlinks('n3').map(x => x.id), []);

S.remove('n3');
eq('删掉引用者：反向链接跟着少', S.backlinks('n2').map(x => x.id), []);
eq('删掉之后 get 也没了', S.get('n3'), null);

/* ========== 3. 重复标签只算一次 ========== */
S.add(note(9, '重复标签', ['技术', '技术', '读书/子']));
eq('重复标签只算一次', S.tagCounts()['技术'], 3);
eq('重复标签不影响别的标签', S.tagCounts()['读书/子'], 1);

/* ========== 4. 就地改 + changed(id)（35-composer 那种写法） ========== */
S.add(note(5, '原样', ['旧']));
const n5 = S.get('n5');
n5.text = '改过了 [[第一条|n1]]';
n5.tags = ['新', '旧'];
S.changed('n5');
eq('就地改：标签计数跟上', S.tagCounts()['新'], 1);
eq('就地改：旧标签还在（因为还留着）', S.tagCounts()['旧'], 1);
eq('就地改：新出链进反向链接', S.backlinks('n1').map(x => x.id), ['n5']);

/* ========== 5. pin ========== */
S.pin('n5', true);
eq('pin 之后条目还在', S.get('n5').pin, true);

/* ========== 6. 有人绕过 Store 直接改 S.items → 自愈 ========== */
App.State.items = [note(7, '外面塞的', ['野生'])];
eq('自愈：get 拿得到外面的条目', S.get('n7').text, '外面塞的');
eq('自愈：标签计数也是外面的', S.tagCounts(), { 野生: 1 });

App.State.items.push(note(8, '外面推的', ['野生']));
eq('自愈：push 之后条数对得上', S.tagCounts()['野生'], 2);

/* ========== 7. emit 带变更集 ========== */
FILES['memo.jsonl'] = [note(1), note(2)].map(x => JSON.stringify(x)).join('\n') + '\n';
S.init();
let seen = null;
S.onChange(function (ch) { seen = ch; });
S.update('n1', { text: '改了' });
eq('单条改动：emit 带 ids', seen, { ids: ['n1'], full: false });
S.add(note(3));
eq('新增：emit 带 ids', seen, { ids: ['n3'], full: false });
S.batch(function (list) { list.push(note(4)); return list; });
eq('批量：emit 要求整表重画', seen, { ids: null, full: true });

/* ========== 8. 随机操作对拍（500 步） ========== */
FILES['memo.jsonl'] = '';
App.State.items = [];
S.init();
let seed = 12345;
function rnd(n) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; }
const TAGS = ['技术', '读书', '技术/前端', '生活', '读书/小说'];
let bad = 0;
for (let k = 0; k < 500; k++) {
  const ops = rnd(10);
  const ids = S.all().map(x => x.id);
  if (ops < 4 || !ids.length) {
    const target = ids.length ? ids[rnd(ids.length)] : 'nope';
    const body = '正文 ' + k + (rnd(2) ? ' 引用 [[x|' + target + ']]' : '');
    const tags = rnd(3) ? [TAGS[rnd(TAGS.length)]] : [];
    S.add({ id: 'r' + k, ts: 1764000000000 + k, mt: 1764000000000 + k,
      type: '想法', text: body, tags: tags, imgs: [], audios: [], links: [] });
  } else if (ops < 7) {
    const id = ids[rnd(ids.length)], it = S.get(id);
    if (it) {
      const target = ids[rnd(ids.length)];
      S.update(id, {
        text: it.text + (rnd(2) ? ' 引用 [[y|' + target + ']]' : ''),
        tags: rnd(2) ? it.tags.concat([TAGS[rnd(TAGS.length)]]) : it.tags
      });
    }
  } else if (ops < 9) {
    S.remove(ids[rnd(ids.length)]);
  } else {
    S.pin(ids[rnd(ids.length)], !!rnd(2));
  }
  if (k % 17 === 0) {
    if (JSON.stringify(sortedTags()) !== JSON.stringify(sortObj(refTags(S.all()))) ||
        JSON.stringify(sortedBack()) !== JSON.stringify(refBack(S.all()))) bad++;
  }
}
ok('随机库里确实有反向链接（不然上面的对拍是空的）', Object.keys(sortedBack()).length > 0);
eq('500 步随机操作：标签计数和反向链接始终跟全量重算一致', bad, 0);

/* ========== 9. 索引懒写盘 ========== */
const before = FILES['index.md'];
S.update(S.all()[0].id, { text: '再改一次' });
ok('改动不会立刻重写 index.md', FILES['index.md'] === before);
S.flushIndex(true);
ok('flushIndex(true) 之后 index.md 更新了',
  FILES['index.md'] !== before && FILES['index.md'].indexOf('再改一次') >= 0);

console.log('\n' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
