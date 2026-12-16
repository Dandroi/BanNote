/* Store.batch 性能基准（v3.53.3）：改造前（只 slice 数组）vs 改造后（cloneForBatch 隔离副本）
   跑法：node tests/bench-batch.js
   223 / 1000 / 10000 条：batch 整体 / 副本创建 / 索引重建 / JSONL 序列化 */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';
const FILES = {};
global.window = global;
global.document = {
  readyState: 'complete', getElementById() { return null; }, querySelectorAll() { return []; },
  querySelector() { return null; }, addEventListener() {}, createElement() { return { style: {}, setAttribute() {}, appendChild() {} }; }
};
global.XB = {
  load() { return FILES['memo.jsonl'] || ''; }, rewrite(s) { FILES['memo.jsonl'] = s; },
  writeIndex() {}, readText(n) { return FILES[n] || ''; }, writeText(n, t) { FILES[n] = t; }, dirPath() { return '/fake/dir'; }
};

eval(fs.readFileSync(BASE + '09-index.js', 'utf8'));
let theIX = null;
const _create = App.Index.create;
App.Index.create = function(){ theIX = _create(); return theIX; };
['10-core', '12-tags', '14-types', '15-store'].forEach(f => eval(fs.readFileSync(BASE + f + '.js', 'utf8')));
const S = App.Store, ST = App.State;

const CH = '的一是在不了有和人这中大为上个国我以要他时来用们生到作地于出就分对成会可主发年动同工也能下过子说产种面而方后多定行学法所民得经十三之进着等部度家电力里如水化高自二理起小物现实加量都两体制机当使点从业本去把性好应开它合还因由其些然前外天政四日那社义事平形相全表间样与关各重新线内数正心反你明看原又么利比或但质气第向道命此变条只没结解问意建月公无系军很情者最立代想已通并提直题党程展五果料象员革位入常文总次品式活设及管特件长求老头基资边流路级少图山统接知较将组见计别她手角期根论运农指几九区强放决西被干做必战先回则任取据处队南给色光门即保治北造百规热领七海口东导器压志世金增争济阶油思术极交受联什认六共权收证改清己美再采转更单风切打白教速花带安场身车例真务具万每目至达走积示议声报斗完类八离华名确才科张信马节话米整空元况今集温传土许步群广石记需段研界拉林律叫且究观越织装影算低持音众书布复容儿须际商非验连断深难近矿千周委素技备半办青省列习响约支般史感劳便团往酸历市克何除消构府称太准精值号率族维划选标写存候毛亲快效斯院查江型眼王按格养易置派层片始却专状育厂京识适属圆包火住调满县局照参红细引听该铁价严龙飞';
function rnd(n){ return Math.floor(Math.random() * n); }
function word(){ const n = 1 + rnd(3); let s = ''; for (let i = 0; i < n; i++) s += CH[rnd(CH.length)]; return s; }
function textOf(){ const n = 6 + rnd(20); const a = []; for (let i = 0; i < n; i++) a.push(word()); return a.join(rnd(2) ? '' : ' '); }

function cloneIt(it){
  var copy = Object.assign({}, it);
  ['tags', 'imgs', 'audios', 'links'].forEach(function(k){
    if (Array.isArray(it[k])) copy[k] = it[k].slice();
  });
  return copy;
}

function msOf(fn, warm, times){
  for (let i = 0; i < (warm || 1); i++) fn();
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < times; i++) fn();
  return Number(process.hrtime.bigint() - t0) / 1e6 / times;
}

const now = Date.now();
const rows = [];
for (const N of [223, 1000, 10000]) {
  const items = [];
  for (let i = 0; i < N; i++) {
    items.push({ id: 'n' + i, ts: now - i * 1000, mt: now, type: '想法', text: textOf(),
      tags: ['标签' + rnd(30), '另一' + rnd(10)], imgs: [], audios: [], links: [] });
  }
  FILES['memo.jsonl'] = items.map(o => JSON.stringify(o)).join('\n') + '\n';
  App.Types.init();
  S.init();
  App.toast = function(){};

  const times = N > 5000 ? 3 : 5;
  const totalNew = msOf(() => S.batch(function(list){ return list; }), 1, times);
  const cloneMs = msOf(() => ST.items.map(cloneIt), 1, times);
  const sliceMs = msOf(() => ST.items.slice(), 1, times);
  const indexMs = msOf(() => theIX.reset(ST.items), 1, times);
  const jsonMs = msOf(() => S.allJson(), 1, times);
  rows.push({
    N,
    totalNew: +totalNew.toFixed(2),
    totalOld: +(totalNew - cloneMs + sliceMs).toFixed(2),
    clone: +cloneMs.toFixed(2),
    slice: +sliceMs.toFixed(2),
    index: +indexMs.toFixed(2),
    json: +jsonMs.toFixed(2),
    extra: +(cloneMs - sliceMs).toFixed(2)
  });
}

console.log('条数    batch新(ms)  batch旧(ms)  副本创建   纯slice   索引重建   JSONL序列化   新增成本');
for (const r of rows) {
  console.log(
    String(r.N).padEnd(7) + String(r.totalNew).padEnd(12) + String(r.totalOld).padEnd(13) +
    String(r.clone).padEnd(11) + String(r.slice).padEnd(10) + String(r.index).padEnd(10) +
    String(r.json).padEnd(14) + String(r.extra)
  );
}
console.log('\n注：batch旧 = 新总耗时 - 副本创建 + 纯 slice（近似）；索引重建/序列化两张表是其中分项，供看占比。');
