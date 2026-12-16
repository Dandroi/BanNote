/* 46-noteai 先问后答：问句 JSON 的解析、流式误判、可记住块的剥离、第二轮拼装
   还有 16-profile 的 facts（AI 记住的事）：上限、去重、进提示词 */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';
const els = {};
function mkEl(id) {
  return { id, style: {}, className: '', value: '', textContent: '', innerHTML: '', children: [], _attrs: {},
    setAttribute(k, v) { this._attrs[k] = String(v); }, getAttribute(k) { return this._attrs[k] || ''; },
    addEventListener() {}, appendChild() {}, querySelector() { return null; },
    querySelectorAll() { return []; }, focus() {}, blur() {},
    set onclick(v) { this._click = v; }, get onclick() { return this._click || null; },
    set oninput(v) { this._input = v; }, get oninput() { return this._input || null; } };
}
global.window = global;
global.document = { readyState: 'loading', getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelectorAll() { return []; }, querySelector() { return null; }, addEventListener() {},
  createElement() { return mkEl('c'); } };
const FILES = {};
global.XB = { load() { return ''; }, save() {}, rewrite() {}, writeIndex() {}, readText(n) { return FILES[n] || ''; },
  writeText(n, t) { FILES[n] = t; }, dirPath() { return '/fake'; }, shared() { return null; }, ver() { return 'x'; } };
['09-index', '10-core', '12-tags', '14-types', '15-store', '16-profile', '19-port', '25-draw',
 '27-link', '28-md', '43-prompts', '46-noteai'].forEach(f => eval(fs.readFileSync(BASE + f + '.js', 'utf8')));

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}
function has(name, s, sub) { eq(name, String(s).indexOf(sub) >= 0, true); }
function hasnt(name, s, sub) { eq(name, String(s).indexOf(sub) < 0, true); }

App.Types.init();
App.Store.init();
App.Prompts.init();
const N = App.NoteAI;

/* 1. parseAsk：认得干净 JSON */
const a1 = N._ask('{"ask":[{"q":"梦里那个人是谁？","opt":["我妈","弟弟","说不上来"]}]}');
eq('认出 1 个问题', a1.length, 1);
eq('问题文字', a1[0].q, '梦里那个人是谁？');
eq('选项原样', a1[0].opt, ['我妈', '弟弟', '说不上来']);

/* 2. 套了代码块也认 */
const a2 = N._ask('```json\n{"ask":[{"q":"最近在忙什么？","opt":["工作","家里"]}]}\n```');
eq('代码块里的 JSON 也认', a2 && a2[0].q, '最近在忙什么？');

/* 3. 前后有废话就抠出来 */
has('前后带话也能抠', JSON.stringify(N._ask('好的\n{"ask":[{"q":"谁的梦？","opt":["我"]}]}\n就这样')), '谁的梦？');

/* 4. 不是问句形状：null */
eq('普通正文返回 null', N._ask('这个梦说明你想帮忙。'), null);
eq('坏 JSON 返回 null', N._ask('{"ask": [oops}'), null);
eq('ask 不是数组返回 null', N._ask('{"ask":"x"}'), null);
eq('空 ask 返回 null', N._ask('{"ask":[]}'), null);
eq('null 返回 null', N._ask(null), null);

/* 5. 清洗：最多 3 题、每题最多 4 个选项、问题 60 字、选项 10 字 */
const many = { ask: [
  { q: 'q1', opt: ['1','2','3','4','5'] }, { q: 'q2', opt: ['a'] },
  { q: 'q3', opt: ['b'] }, { q: 'q4', opt: ['c'] }] };
const a5 = N._ask(JSON.stringify(many));
eq('最多 3 题', a5.length, 3);
eq('每题最多 4 个选项', a5[0].opt.length, 4);
const longQ = N._ask(JSON.stringify({ ask: [{ q: '问'.repeat(100), opt: ['选'.repeat(30)] }] }));
eq('问题截到 60 字', longQ[0].q.length, 60);
eq('选项截到 10 字', longQ[0].opt[0].length, 10);
eq('没有 q 的题丢掉', N._ask(JSON.stringify({ ask: [{ opt: ['x'] }] })), null);

/* 6. looksLikeAsk：流式时别把 JSON 闪出来 */
eq('开头是 { 且短 → 先不画', N._looks('{"ask":[{"q":"a"'), true);
eq('前导空白也算', N._looks('  \n{"a'), true);
eq('正常正文 → 照画', N._looks('这个梦'), false);
eq('代码块正文不会一直被藏', N._looks('{'.repeat(700)), false);

/* 7. splitMemo：剥【可记住】 */
const m1 = N._memo('解读正文。\n\n【可记住】\n- 梦里的女孩 → 弟弟\n- 最近在操心弟弟找工作');
eq('正文只剩解读', m1.text, '解读正文。');
eq('抽出两条事实', m1.facts, ['梦里的女孩 → 弟弟', '最近在操心弟弟找工作']);
const m2 = N._memo('只有正文');
eq('没有那段就原样', m2.text, '只有正文');
eq('没有事实时是空数组', m2.facts, []);
const m3 = N._memo('正文\n【可记住】\n* 星号也认\n· 圆点也认');
eq('星号前缀剥掉', m3.facts[0], '星号也认');
eq('圆点前缀剥掉', m3.facts[1], '圆点也认');
eq('事实最多 3 条', N._memo('x\n【可记住】\n- a\n- b\n- c\n- d').facts.length, 3);
eq('超过 60 字的事实丢掉', N._memo('x\n【可记住】\n- ' + '长'.repeat(80)).facts, []);

/* 8. askBlock：答案拼成第二轮的话 */
const ask = [{ q: '梦里那个人是谁？', opt: [] }, { q: '最近在忙什么？', opt: [] }];
has('答了的第一条进来', N._ab(ask, ['弟弟', ''], ''), '梦里那个人是谁？ → 弟弟');
hasnt('没答的那题不出现', N._ab(ask, ['弟弟', ''], ''), '最近在忙什么');
has('只答了一题也算', N._ab(ask, [], '就是累'), '就是累');
has('补充的话进去', N._ab(ask, [], '就是他找工作的事'), '就是他找工作的事');
has('啥都没答有兜底', N._ab(ask, [], ''), '他没补充');
has('兜底里让它别再问', N._ab(ask, [], ''), '别再问了');

/* 9. 系统提示词：带追问协议，也带「关于用户」 */
const sys = N._sys();
has('系统提示词有追问协议', sys, '{"ask"');
has('说了信息够就别问', sys, '信息够就直接给结果');
has('说了最多 3 个问题', sys, '最多 3 个问题');
has('提到【我补充的信息】优先', sys, '【我补充的信息】');
has('资料为空时不带【关于用户】', sys.indexOf('【关于用户】'), -1);

/* 10. profile facts：加、去重、上限、进提示词 */
const P = App.Profile;
P.reload();
eq('一开始没有事实', P.facts(), []);
eq('加一条', P.addFacts('斑马体验课班主任，在西安'), 1);
eq('重复的不再加', P.addFacts('斑马体验课班主任，在西安'), 0);
eq('一次加多条', P.addFacts(['弟弟在找工作', '住在临潼']), 2);
eq('加完 3 条', P.facts().length, 3);
eq('删掉第 2 条', P.delFact(1), true);
eq('删完剩 2 条', P.facts().length, 2);
has('brief 里带上事实', P.brief(), '斑马体验课班主任，在西安');
has('brief 里带标题', P.brief(), '【关于用户】');
has('forPrompt 也带事实', P.forPrompt(), '住在临潼');
has('单条处理的系统提示词也带上', N._sys(), '住在临潼');
has('事实里说别编', P.brief(), '没写的别编');
P.addFacts(Array.from({ length: 60 }, (_, i) => '事实' + i));
eq('最多 40 条', P.facts().length, 40);
eq('空白的不算事实', P.addFacts('   '), 0);

/* 11. 方法级「先问两句」：on / off / auto 三套系统提示词 */
const sysOn = N._sys('on');
has('一定先问：只说做一件事', sysOn, '只做一件事');
has('一定先问：不许复述要求', sysOn, '不要复述要求');
hasnt('一定先问：不再给「信息够直接答」的出口', sysOn, '信息够就直接给结果');
has('一定先问：给空 ask 当唯一出口', sysOn, '{"ask":[]}');
const sysOff = N._sys('off');
hasnt('不问：软规则也不带', sysOff, '{"ask"');
has('不问：基础规则还在', sysOff, '只输出处理结果本身');
has('不传默认走自动', N._sys(), '信息够就直接给结果');

/* 12. prompts 的 ask 字段：存得住、乱值归一、默认 auto */
const PR = App.Prompts;
PR.add({ n: '测试先问', prompt: '做点事', ask: 'on' });
const pg = PR.list('note').filter(x => x.n === '测试先问')[0];
eq('ask=on 存得住', pg.ask, 'on');
PR.update(pg.id, { ask: '乱写' });
eq('非法值归一成 auto', PR.get(pg.id).ask, 'auto');
PR.update(pg.id, { ask: 'off' });
eq('ask=off 存得住', PR.get(pg.id).ask, 'off');
PR.add({ n: '没写 ask', prompt: 'x' });
eq('没写就是 auto', PR.list('note').filter(x => x.n === '没写 ask')[0].ask, 'auto');
eq('内置方法都是 auto', PR.builtins().every(x => x.ask === 'auto'), true);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
