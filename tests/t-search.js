/* 搜索索引（09-index 的 hay/bigram 表 + Store.searchCand）
   覆盖：候选集必须是真命中的超集 / 复核后与全量结果完全一致 / 增删改同步 /
        单字与 #标签退回全量 / 多词交集 / 空格不跨 / 绕过 Store 的自愈 */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';

/* ---------- 假环境 ---------- */
const FILES = {};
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
  rewrite(s) { FILES['memo.jsonl'] = s; },
  writeIndex(s) { FILES['index.md'] = s; },
  readText(n) { return FILES[n] || ''; },
  writeText(n, t) { FILES[n] = t; },
  dirPath() { return '/fake/dir'; }
};

['09-index', '10-core', '12-tags', '14-types', '15-store']
  .forEach(f => eval(fs.readFileSync(BASE + f + '.js', 'utf8')));

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) { pass++; console.log('ok  ', name); }
  else {
    fail++;
    console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want));
  }
}
function ok(name, cond) { eq(name, !!cond, true); }

const S = App.Store;
App.Types.init();
S.init();

/* ---------- 造数据 ---------- */
const CH = '的一是在不了有和人这中大为上个国我以要他时来用们生到作地于出就分对成会可主发年动同工也能下过子说产种面而方后多定行学法所民得经十三之进着等部度家电力里如水化高自二理起小物现实加量都两体制机当使点从业本去把性好应开它合还因由其些然前外天政四日那社义事平形相全表间样与关各重新线内数正心反你明看原又么利比或但质气第向道命此变条只没结解问意建月公无系军很情者最立代想已通并提直题党程展五果料象员革位入常文总次品式活设及管特件长求老头基资边流路级少图山统接知较将组见计别她手角期根论运农指几九区强放决西被干做必战先回则任取据处队南给色光门即保治北造百规热领七海口东导器压志世金增争济阶油思术极交受联什认六共权收证改清己美再采转更单风切打白教速花带安场身车例真务具万每目至达走积示议声报斗完类八离华名确才科张信马节话米整空元况今集温传土许步群广石记需段研界拉林律叫且究观越织装影算低持音众书布复容儿须际商非验连断深难近矿千周委素技备半办青省列习响约支般史感劳便团往酸历市克何除消构府称太准精值号率族维划选标写存候毛亲快效斯院查江型眼王按格养易置派层片始却专状育厂京识适属圆包火住调满县局照参红细引听该铁价严龙飞';
function rnd(n) { return Math.floor(Math.random() * n); }
function word() { const n = 1 + rnd(3); let s = ''; for (let i = 0; i < n; i++) s += CH[rnd(CH.length)]; return s; }
function textOf() { const n = 3 + rnd(12); const a = []; for (let i = 0; i < n; i++) a.push(word()); return a.join(rnd(2) ? '' : ' '); }

const now = Date.now();
const items = [];
for (let i = 0; i < 400; i++) {
  items.push({
    id: 'n' + i, ts: now - i * 1000, mt: now,
    type: ['想法', '灵感', '摘录'][rnd(3)],
    text: textOf(),
    tags: rnd(3) ? ['标签' + rnd(20)] : [],
    imgs: [], audios: [], links: rnd(5) ? [] : ['https://example.com/' + word()]
  });
}
FILES['memo.jsonl'] = items.map(o => JSON.stringify(o)).join('\n') + '\n';
S.init();

/* ---------- 对拍工具 ---------- */
function hayOf(it) {
  return (it.text + ' ' + it.tags.join(' ') + ' ' + it.links.join(' ')).toLowerCase();
}
function fullHit(list, q) {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return list.map(x => x.id);
  return list.filter(it => {
    const hay = hayOf(it);
    return words.every(w => w.charAt(0) === '#'
      ? it.tags.join(' ').toLowerCase().indexOf(w.slice(1)) >= 0
      : hay.indexOf(w) >= 0);
  }).map(x => x.id);
}
function sortIds(a) { return a.slice().sort(); }

/* 1. 空 / 特殊查询退回全量 */
eq('空查询 → null', S.searchCand(''), null);
eq('全空格 → null', S.searchCand('   '), null);
eq('单字 → null（不值得建单字索引）', S.searchCand('的'), null);
eq('#标签 → null（标签规则另走）', S.searchCand('#标签3'), null);
ok('全是单字 → null', S.searchCand('我们 的') === null || S.searchCand('的 了') === null);

/* 2. 不存在的字对直接空 */
eq('没出现过的词 → 空数组', S.searchCand('zzzz'), []);

/* 3. 候选必须是真命中的超集（随机 300 次） */
let supersetBad = 0, exactBad = 0, hitSeen = 0;
for (let t = 0; t < 300; t++) {
  const src = items[rnd(items.length)];
  const hay = hayOf(src);
  let q;
  if (t % 5 === 0) {
    q = word() + ' ' + word();                 // 多词
  } else if (t % 7 === 0) {
    q = src.text.slice(0, 1 + rnd(4)) || '的'; // 从正文截一段
  } else {
    const st = rnd(Math.max(1, hay.length - 2));
    q = hay.substr(st, 2 + rnd(5));            // 从 hay 截一段
  }
  const truth = fullHit(items, q);
  if (!truth.length) continue;
  hitSeen++;
  const cand = S.searchCand(q);
  if (cand === null) continue;                 // 走全量，天然正确
  const set = {};
  cand.forEach(id => { set[id] = 1; });
  if (!truth.every(id => set[id])) supersetBad++;
  const viaCand = truth.filter(id => set[id]);
  if (sortIds(viaCand).join() !== sortIds(truth).join()) exactBad++;
}
eq('候选集漏掉真命中 = 0', supersetBad, 0);
eq('候选复核后与全量一致 = 0 处不符', exactBad, 0);
ok('随机查询里确实有走索引的（>100 次）', hitSeen > 100);

/* 4. 增量：改一条 / 加一条 / 删一条 之后仍与全量一致 */
function checkAll(name) {
  let bad = 0, checked = 0;
  for (let t = 0; t < 120; t++) {
    const src = items[rnd(items.length)];
    const q = hayOf(src).substr(rnd(20), 2 + rnd(4));
    if (q.length < 2) continue;
    const truth = fullHit(items, q);
    const cand = S.searchCand(q);
    if (cand === null) continue;
    checked++;
    const set = {};
    cand.forEach(id => { set[id] = 1; });
    if (!truth.every(id => set[id])) bad++;
  }
  eq(name + '：' + checked + ' 次查询无漏', bad, 0);
}
S.update('n0', { text: '改成了完全不同的一段话呀哈哈' });
items.find(x => x.id === 'n0').text = '改成了完全不同的一段话呀哈哈';
checkAll('update 之后');

S.add({ id: 'nnew', ts: now, mt: now, type: '想法', text: '新加的笔记含独特词组甲乙', tags: ['新标签'], imgs: [], audios: [], links: [] });
items.push({ id: 'nnew', ts: now, mt: now, type: '想法', text: '新加的笔记含独特词组甲乙', tags: ['新标签'], imgs: [], audios: [], links: [] });
ok('新增的笔记能被搜到', (S.searchCand('独特词组') || []).indexOf('nnew') >= 0);
checkAll('add 之后');

S.remove('nnew');
ok('删掉后搜不到了', (S.searchCand('独特词组') || []).indexOf('nnew') < 0);
const back = items.filter(x => x.id !== 'nnew');
items.length = 0; back.forEach(x => items.push(x));
checkAll('remove 之后');

/* 5. 改回去（changed 带 id 的兜底路径） */
const old = S.get('n1');
old.text = '就地改的文本 甲甲乙乙';
S.changed('n1');
items.find(x => x.id === 'n1').text = '就地改的文本 甲甲乙乙';
ok('就地改 + changed 之后能搜到', (S.searchCand('甲甲乙乙') || []).indexOf('n1') >= 0);

/* 6. batch 之后 */
S.batch(arr => arr.filter(x => x.id !== 'n2'));
const bi = items.findIndex(x => x.id === 'n2');
items.splice(bi, 1);
checkAll('batch 之后');

/* 7. 绕过 Store 直接换 S.items：靠 ensureIndex 自愈 */
App.State.items = [{ id: 'zz1', ts: now, mt: now, type: '想法', text: '自愈测试专用词 丙丁戊', tags: [], imgs: [], audios: [], links: [] }];
eq('自愈后能搜到新数组里的词', S.searchCand('丙丁戊'), ['zz1']);
eq('自愈后旧数据搜不到', S.searchCand('甲乙'), []);

/* 8. 多词是 AND（跟原来的 match 一致）：同一条要同时含所有词 */
App.State.items = [
  { id: 's1', ts: now, mt: now, type: '想法', text: '苹果 香蕉', tags: [], imgs: [], audios: [], links: [] },
  { id: 's2', ts: now, mt: now, type: '想法', text: '苹果', tags: [], imgs: [], audios: [], links: [] },
  { id: 's3', ts: now, mt: now, type: '想法', text: '香蕉', tags: [], imgs: [], audios: [], links: [] }
];
eq('两个词都命中才算（AND）', sortIds(S.searchCand('苹果 香蕉') || []), ['s1']);
eq('单个词各命中自己的笔记', sortIds(S.searchCand('香Q蕉'.replace('Q', '')) || []), ['s1', 's3']);

/* 9. 标签和链接也算进 hay */
App.State.items = [
  { id: 'h1', ts: now, mt: now, type: '想法', text: '正文', tags: ['概念/对账'], imgs: [], audios: [], links: ['https://abc.def/ghi'] }
];
ok('能搜到标签里的词', (S.searchCand('对账') || []).indexOf('h1') >= 0);
ok('能搜到链接里的词', (S.searchCand('ghi') || []).indexOf('h1') >= 0);

/* 10. 大小写不敏感 */
App.State.items = [{ id: 'c1', ts: now, mt: now, type: '想法', text: 'Hello World', tags: [], imgs: [], audios: [], links: [] }];
ok('英文大小写不敏感', (S.searchCand('hello') || []).indexOf('c1') >= 0);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
