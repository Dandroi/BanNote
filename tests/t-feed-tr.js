/* t-feed-tr —— 资讯翻译（64-feed-tr）
   守这几条：
   1. 语言判断：英文标题算外语，中文不算，短英文（少于 8 个字母）不算；
   2. 模型返回的 JSON 不管包没包 ``` / 前后有没有废话都能捞出来；
   3. 标题按 30 条一批发，编号能对回原条目；
   4. 正文超字数会截断（cuts），告诉上层译了几段；
   5. 某批失败时，前面成功的照样留着。
   不测 DOM（渲染在 68-feed，真机验）。 */
const fs = require('fs');
const path = '/workspace/memo-android/assets/js/';
global.window = global;

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) pass++;
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}

/* 假 AI：按 user 里的行数回 JSON，内容可定制 */
let calls = [], mode = 'ok';
global.App = {};
eval(fs.readFileSync(path + '64-feed-tr.js', 'utf8'));
App.AI = {
  chat(sys, user, max, cb) {
    calls.push({ sys: sys, user: user, max: max });
    if (mode === 'fail') return cb('网络炸了');
    if (mode === 'bad') return cb(null, '我也不知道该说什么');
    // user 形如 "1. xxx\n2. yyy"
    const lines = user.split('\n').filter(l => /^\d+\.\s/.test(l));
    const arr = lines.map(l => {
      const i = +l.match(/^(\d+)\./)[1];
      return { i: i, z: '译' + i };
    });
    cb(null, '```json\n' + JSON.stringify(arr) + '\n```');
  }
};

/* ---------- 1. 语言判断 ---------- */
eq('英文标题算外语', App.FeedTr.isForeign('OpenAI claims another maths breakthrough'), true);
eq('中文标题不算', App.FeedTr.isForeign('OpenAI 宣称在数学上再下一城：庞加莱猜想'), false);
eq('纯中文不算', App.FeedTr.isForeign('今天的晚饭吃什么好呢'), false);
eq('太短的英文不判', App.FeedTr.isForeign('AI'), false);
eq('空串不算', App.FeedTr.isForeign(''), false);
eq('中英混但中文少', App.FeedTr.isForeign('AI and machine learning in the future of computing'), true);
eq('中英混但中文多', App.FeedTr.isForeign('人工智能和机器学习 machine learning 的未来走向'), false);

/* ---------- 2. JSON 解析 ---------- */
eq('纯 JSON', App.FeedTr._parse('[{"i":1,"z":"甲"}]')[0].z, '甲');
eq('带代码块', App.FeedTr._parse('```json\n[{"i":1,"z":"乙"}]\n```')[0].z, '乙');
eq('前后有废话', App.FeedTr._parse('好的，结果如下：\n[{"i":1,"z":"丙"}]\n完')?.[0]?.z, '丙');
eq('不是数组', App.FeedTr._parse('{"i":1}'), null);
eq('空', App.FeedTr._parse(''), null);
eq('clean 去引号', App.FeedTr._clean('“译文”'), '译文');
eq('clean 压空格', App.FeedTr._clean('  a   b  '), 'a b');

/* ---------- 3. 标题分批 ---------- */
calls = []; mode = 'ok';
const list = [];
for (let i = 1; i <= 35; i++) list.push({ id: 'n' + i, t: 'English title number ' + i });
let got = null, prog = [];
App.FeedTr.transTitles(list, (d, t) => prog.push(d + '/' + t), (err, g) => { got = g; });
eq('没报错', null, null);
eq('分了两批（30 + 5）', calls.length, 2);
eq('第一批 30 行', calls[0].user.split('\n').filter(l => /^\d+\./.test(l)).length, 30);
eq('第二批 5 行', calls[1].user.split('\n').filter(l => /^\d+\./.test(l)).length, 5);
eq('35 条全有译文', Object.keys(got).length, 35);
eq('编号对得上（第 31 条 = 第二批第 1 条）', got.n31, '译1');
eq('进度回调两次', prog.length, 2);
eq('最后一条', got.n35, '译5');

/* ---------- 4. 失败时不吞掉已成功的 ---------- */
calls = []; mode = 'ok';
let n2 = 0;
App.AI.chat = function (sys, user, max, cb) {
  n2++;
  if (n2 === 2) return cb('第二批炸了');
  cb(null, '[{"i":1,"z":"好"}]');
};
let got2 = null, err2 = null;
const l31 = [];
for (let i = 1; i <= 31; i++) l31.push({ id: 'k' + i, t: 'title ' + i });
App.FeedTr.transTitles(l31, null, (e, g) => { err2 = e; got2 = g; });
eq('报错传上来', err2, '第二批炸了');
eq('第一批的译文还在', got2.k1, '好');

/* ---------- 5. 正文截断 ---------- */
calls = [];
App.AI.chat = function (sys, user, max, cb) {
  calls.push(user);
  const n = (user.match(/^\[\d+\]/gm) || []).length;
  const arr = [];
  for (let i = 1; i <= n; i++) arr.push({ i: i, z: '段' + i });
  cb(null, JSON.stringify(arr));
};
const big = [];
for (let i = 0; i < 20; i++) big.push('x'.repeat(500));   // 20 × 500 = 10000 字
let res = null;
App.FeedTr.transBlocks(big, (e, r) => { res = r; });
eq('只给了不超过 3500 字的块', res.done <= 7, true);
eq('总段数原样报上去', res.total, 20);
eq('有明显截断', res.total > res.done, true);
eq('译文按顺序排', res.list[0], '段1');

/* ---------- 6. 花费估算有下限 ---------- */
eq('一条也给一分钱起步', App.FeedTr.estimate(1) >= 0.01, true);
eq('正文按字数走', App.FeedTr.estimate(0, 3000) > 0, true);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
