/* 46-noteai：单条 AI 处理的纯函数（系统提示词 / 用户消息 / 结果落地 / 生成提示词）
   覆盖：笔记头信息怎么拼、正文和链接正文的截断、处理方法拼在最后、
        替换/追加/存新笔记的落地规则、模型爱套的代码块和「提示词：」要剥掉 */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';
const els = {};
function mkEl(id) {
  return { id, style: {}, className: '', value: '', textContent: '', innerHTML: '', children: [], _attrs: {},
    setAttribute(k, v) { this._attrs[k] = String(v); }, getAttribute(k) { return this._attrs[k] || ''; },
    addEventListener() {}, appendChild() {}, querySelector() { return this._q || (this._q = mkEl('q')); },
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
 '27-link', '28-md', '46-noteai'].forEach(f => eval(fs.readFileSync(BASE + f + '.js', 'utf8')));

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}
function has(name, s, sub) { eq(name, String(s).indexOf(sub) >= 0, true); }
function hasnt(name, s, sub) { eq(name, String(s).indexOf(sub) < 0, true); }

App.Types.init();
App.Store.init();

const N = App.NoteAI;
const now = new Date('2026-12-07T01:30:00+08:00').getTime();
const it = { id: 'a1', ts: now, mt: now, type: '想法', text: '今天想明白一件事：先把边界划清楚。',
  tags: ['方法', '概念/边界'], imgs: [], audios: [], links: [] };
const method = { id: 'm1', n: '想法转方案', prompt: '把这条笔记拆成能动手的方案。' };

/* 1. 系统提示词 */
const sys = N._sys();
has('系统提示词说清只输出结果', sys, '只输出处理结果本身');
has('系统提示词禁止编原文没有的', sys, '原文没写的信息不要编');
has('系统提示词提到【链接正文】可以用', sys, '【链接正文】');
eq('系统提示词里没有链接正文时也不会瞎说', sys.indexOf('如果给了【链接正文】') >= 0, true);

/* 2. 用户消息：头 + 正文 + 处理方法 */
const u = N._user(method, it, '');
has('头部有【这条笔记】', u, '【这条笔记】');
has('头部有分类', u, '· 想法');
has('头部有标签', u, '#方法');
has('头部有字数', u, '字');
has('正文原样进去', u, '先把边界划清楚');
has('处理方法拼在最后', u, '【处理方法：想法转方案】');
has('提示词正文在最后', u, '把这条笔记拆成能动手的方案。');

/* 3. 有图会提示「你看不到」 */
const uImg = N._user(method, Object.assign({}, it, { imgs: ['img/a.jpg', 'img/b.jpg'] }), '');
has('有图会提醒 AI 看不到', uImg, '有 2 张图，你看不到');
hasnt('没图时不出现这句', N._user(method, it, ''), '你看不到');

/* 4. 空正文 */
const uEmpty = N._user(method, Object.assign({}, it, { text: '' }), '');
has('空正文写成「这条没有文字」', uEmpty, '（这条没有文字）');

/* 5. 链接正文：带进来 + 超长截断 */
const uArt = N._user(Object.assign({}, method, {}), Object.assign({}, it, { art: { h: 'mp.weixin.qq.com' } }), 'x'.repeat(20) + '结尾');
has('带链接正文时标出来源域名', uArt, 'mp.weixin.qq.com');
has('链接正文跟在正文后面', uArt, '【链接正文】');
const longArt = 'a'.repeat(9000);
const uArt2 = N._user(method, it, longArt);
has('链接正文超过 8000 字会说只给了前面', uArt2, '只给了前 8000 字');
hasnt('链接正文超长时不会把 9000 字全塞进去', uArt2, 'a'.repeat(8100));

/* 6. 正文超长截断 */
const uLong = N._user(method, Object.assign({}, it, { text: 'b'.repeat(25000) }), '');
has('正文超过 20000 字会说截断了', uLong, '只给了前 20000 字');
hasnt('超长正文不会整段塞进去', uLong, 'b'.repeat(21000));

/* 7. 结果落地 */
eq('replace 只换正文', N._apply(it, '新正文', 'replace'), { text: '新正文' });
eq('append 保留原文并空一行', N._apply(it, '追加的', 'append'), { text: '今天想明白一件事：先把边界划清楚。\n\n追加的' });
eq('append 会去掉原文末尾空白', N._apply(Object.assign({}, it, { text: '原文   \n' }), 'x', 'append'), { text: '原文\n\nx' });
const nw = N._apply(it, '成品', 'new');
eq('new 生成一条新笔记', !!nw.newNote, true);
eq('新笔记继承分类', nw.newNote.type, '想法');
has('新笔记正文带成品', nw.newNote.text, '成品');
has('新笔记带指回原文的双链', nw.newNote.text, '↗');
hasnt('replace 不会生成新笔记', JSON.stringify(N._apply(it, 'x', 'replace')), 'newNote');
eq('未知 how 返回 null', N._apply(it, 'x', '???'), null);

/* 8. 剥模型爱套的东西 */
eq('剥掉代码块', N._clean('```markdown\n提示词正文\n```'), '提示词正文');
eq('剥掉「提示词：」前缀', N._clean('提示词：请把这条拆成方案'), '请把这条拆成方案');
eq('剥掉英文 prompt: 前缀', N._clean('prompt: do it'), 'do it');
eq('不用剥的原样保留', N._clean('  普通的提示词  '), '普通的提示词');
eq('null 变空串', N._clean(null), '');

/* 9. 生成提示词的三个 scope */
has('sel 的生成说明用在选中解释', N._genSys('sel'), '选中解释');
has('write 的生成说明用在编辑器帮写', N._genSys('write'), '编辑器帮写');
has('默认 scope 是整条笔记处理', N._genSys('note'), '笔记处理');
has('三个 scope 都要求 200 字以上', [N._genSys('sel'), N._genSys('write'), N._genSys('note')].every(s => /200-\d00 字/.test(s)), true);

const gu = N._genUser('拆方案', '拆成能动手的', '要具体', 'note');
has('生成器带上方法名', gu, '方法名字：拆方案');
has('生成器带上说明', gu, '一句话说明：拆成能动手的');
has('生成器带想法', gu, '我的想法 / 想要的效果：要具体');
has('note scope 的用在哪是长按处理', gu, '长按处理一条笔记');
has('write scope 的用在哪是帮写', N._genUser('x', '', '', 'write'), '编辑器帮写');
has('sel scope 的用在哪是选中解释', N._genUser('x', '', '', 'sel'), '选中解释');
has('没写名字有兜底', N._genUser('', '', '', 'note'), '没写，你按想法起个合适的');
has('没写想法有兜底', N._genUser('x', '', '', 'note'), '没写，你按名字理解');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
