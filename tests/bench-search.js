/* 搜索性能基准：老做法（每条现拼 hay + toLowerCase + indexOf）vs 新做法（bigram 倒排缩候选 + 缓存 hay 复核）
   跑法：node tests/bench-search.js [条数] */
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
  writeIndex(s) { FILES['index.md'] = s; }, readText(n) { return FILES[n] || ''; },
  writeText(n, t) { FILES[n] = t; }, dirPath() { return '/fake/dir'; }
};
['09-index', '10-core', '12-tags', '14-types', '15-store'].forEach(f => eval(fs.readFileSync(BASE + f + '.js', 'utf8')));

const CH = '的一是在不了有和人这中大为上个国我以要他时来用们生到作地于出就分对成会可主发年动同工也能下过子说产种面而方后多定行学法所民得经十三之进着等部度家电力里如水化高自二理起小物现实加量都两体制机当使点从业本去把性好应开它合还因由其些然前外天政四日那社义事平形相全表间样与关各重新线内数正心反你明看原又么利比或但质气第向道命此变条只没结解问意建月公无系军很情者最立代想已通并提直题党程展五果料象员革位入常文总次品式活设及管特件长求老头基资边流路级少图山统接知较将组见计别她手角期根论运农指几九区强放决西被干做必战先回则任取据处队南给色光门即保治北造百规热领七海口东导器压志世金增争济阶油思术极交受联什认六共权收证改清己美再采转更单风切打白教速花带安场身车例真务具万每目至达走积示议声报斗完类八离华名确才科张信马节话米整空元况今集温传土许步群广石记需段研界拉林律叫且究观越织装影算低持音众书布复容儿须际商非验连断深难近矿千周委素技备半办青省列习响约支般史感劳便团往酸历市克何除消构府称太准精值号率族维划选标写存候毛亲快效斯院查江型眼王按格养易置派层片始却专状育厂京识适属圆包火住调满县局照参红细引听该铁价严龙飞';
function rnd(n) { return Math.floor(Math.random() * n); }
function word() { const n = 1 + rnd(3); let s = ''; for (let i = 0; i < n; i++) s += CH[rnd(CH.length)]; return s; }
function textOf() { const n = 6 + rnd(20); const a = []; for (let i = 0; i < n; i++) a.push(word()); return a.join(rnd(2) ? '' : ' '); }

const N = Number(process.argv[2] || 3000);
const now = Date.now();
const items = [];
for (let i = 0; i < N; i++) {
  items.push({ id: 'n' + i, ts: now - i * 1000, mt: now, type: '想法', text: textOf(), tags: ['标签' + rnd(30)], imgs: [], audios: [], links: [] });
}
FILES['memo.jsonl'] = items.map(o => JSON.stringify(o)).join('\n') + '\n';

const t0 = Date.now();
App.Types.init();
App.Store.init();
const buildMs = Date.now() - t0;

function oldHay(it) { return (it.text + ' ' + it.tags.join(' ') + ' ' + it.links.join(' ')).toLowerCase(); }
function oldMatch(q) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return App.State.items.filter(it => {
    const hay = oldHay(it);
    return words.every(w => hay.indexOf(w) >= 0);
  }).map(x => x.id);
}
function newMatch(q) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const cand = App.Store.searchCand(q);
  const list = cand ? (() => { const s = {}; cand.forEach(id => { s[id] = 1; }); return App.State.items.filter(it => s[it.id]); })() : App.State.items;
  return list.filter(it => {
    const hay = App.Store.hay(it.id) || oldHay(it);
    return words.every(w => hay.indexOf(w) >= 0);
  }).map(x => x.id);
}

/* 查询集：从真实正文里截 2~6 字（模拟"搜记得的几个字"） */
const qs = [];
for (let i = 0; i < 60; i++) {
  const it = items[rnd(items.length)];
  const st = rnd(Math.max(1, it.text.length - 6));
  qs.push(it.text.substr(st, 2 + rnd(5)));
}

function bench(fn, rounds) {
  fn(qs[0]); // 预热
  const t = Date.now();
  for (let r = 0; r < rounds; r++) for (const q of qs) fn(q);
  return Date.now() - t;
}

const oldMs = bench(oldMatch, 3);
const newMs = bench(newMatch, 3);
let mismatch = 0;
for (const q of qs) if (oldMatch(q).sort().join() !== newMatch(q).sort().join()) mismatch++;

console.log('条数            :', N);
console.log('启动 + 建索引   :', buildMs, 'ms');
console.log('老做法 每键     :', (oldMs / (qs.length * 3)).toFixed(2), 'ms');
console.log('新做法 每键     :', (newMs / (qs.length * 3)).toFixed(2), 'ms');
console.log('提速            :', (oldMs / newMs).toFixed(1) + 'x');
console.log('结果不一致      :', mismatch);
const m = process.memoryUsage();
console.log('进程内存        :', (m.heapUsed / 1048576).toFixed(1), 'MB (heapUsed)');
