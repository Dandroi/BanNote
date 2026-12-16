/* 64-diff 测试：改前改后对照（切块 / LCS / 渲染折叠） */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';
global.window = global;
global.document = { readyState: 'loading', getElementById() { return null; },
  querySelectorAll() { return []; }, addEventListener() {} };
['09-index', '10-core'].forEach(f => eval(fs.readFileSync(BASE + f + '.js', 'utf8')));
eval(fs.readFileSync(BASE + '64-diff.js', 'utf8'));

const D = App.Diff;
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}
function has(name, s, sub) { eq(name, String(s).indexOf(sub) >= 0, true); }
function nos(name, s, sub) { eq(name, String(s).indexOf(sub) < 0, true); }

// ---- 1. 一样 ----
let r = D.ops('同一句话', '同一句话');
eq('完全一样 lv=same', r.lv, 'same');

// ---- 2. 短文本按字对比 ----
r = D.ops('今天很累', '今天非常累');
eq('短文本用字对比', r.lv, 'char');
eq('改动只有一处新增', r.list.filter(o => o.t === '+').map(o => o.s).join(''), '非常');
eq('只删了被换掉的那个字', r.list.filter(o => o.t === '-').map(o => o.s).join(''), '很');
eq('删字能认出来', D.ops('今天非常累', '今天很累').list.filter(o => o.t === '-').map(o => o.s).join(''), '非常');

// ---- 3. 空 ↔ 有 ----
r = D.ops('', '全新的内容');
eq('空文本全是新增', r.list.filter(o => o.t === '+').length, 1);
eq('空文本没有删除', r.list.filter(o => o.t === '-').length, 0);

// ---- 4. 长文本按句对比（>700 字不逐字算） ----
const longA = '第一句讲的是笔记体系。第二句讲的是标签。第三句讲的是双链。' + '补充说明一下这里的情况。'.repeat(60);
const longB = longA.replace('第二句讲的是标签。', '第二句讲的是分类和标签的关系。');
r = D.ops(longA, longB);
eq('长文本换成句/行对比', r.lv === '句' || r.lv === '行', true);
eq('长文本改动落在那一句', r.list.filter(o => o.t === '+').map(o => o.s).join(''), '第二句讲的是分类和标签的关系。');

// ---- 5. stats ----
let st = D.stats(D.ops('abcde', 'abXYcde').list);
eq('stats 加了 2 字', st.add, 2);
eq('stats 插入时不算删', st.del, 0);
st = D.stats(D.ops('abcde', 'abXde').list);
eq('stats 删掉 1 字', st.del, 1);

// ---- 6. 渲染 ----
let h = D.html('今天', '今天好累');
has('渲染带新增高亮', h, 'class="dfa"');
nos('纯追加没有删除高亮', h, 'class="dfd"');
has('渲染带字数变化', h, '原文 2 字 → 新文 4 字');
has('变化带符号', h, '+2');
has('按字对比有标注', h, '按字对比');
eq('一样时直接说明', D.html('x', 'x'), '<div class="dfhead">和原来一样，没有变化</div>');

// ---- 7. 转义 ----
h = D.html('a<b', 'a<c');
has('尖括号被转义', h, '&lt;');
nos('不会漏出裸标签', h, '<b');

// ---- 8. 相同片段折叠 ----
const common = '这是一段完全没变的文字。'.repeat(8);
h = D.html(common + '旧尾巴', common + '新尾巴');
has('没变的部分被折叠', h, '没变');
has('改动部分还在', h, 'class="dfa">新');
nos('折叠里不铺开重复内容', h, common + common);

// ---- 9. 差异太长会截断 ----
const hugeA = Array.from({ length: 400 }, (_, i) => '甲' + i).join('');
const hugeB = Array.from({ length: 400 }, (_, i) => '乙' + i).join('');
h = D.html(hugeA, hugeB, { max: 100 });
has('超长差异有截断提示', h, '没展开');

// ---- 10. 一行几万字的极端输入不炸 ----
const giant = '字'.repeat(20000);
h = D.html(giant, giant + '尾巴');
has('超长单行也能给出结果', typeof h, 'string');
eq('超长单行不抛异常', h.length > 0, true);

// ---- 11. 换行保留 ----
h = D.html('第一行\n第二行', '第一行\n第二行改了');
has('新行留在输出里', h, '\n');

console.log(`\n${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
