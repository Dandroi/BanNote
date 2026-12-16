/* 28-md：markdown → HTML / blocks */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';
global.window = global;
global.document = { getElementById() { return null; }, querySelectorAll() { return []; } };
['09-index', '10-core', '28-md'].forEach(f => eval(fs.readFileSync(BASE + f + '.js', 'utf8')));
const MD = App.MD;

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}
function has(name, s, sub) { eq(name, String(s).indexOf(sub) >= 0, true); }
function hasnt(name, s, sub) { eq(name, String(s).indexOf(sub) < 0, true); }

const src = [
  '# 大标题',
  '## 第二节',
  '### 小节',
  '',
  '这是**重点**和*斜体*，还有 `code()`。',
  '',
  '- 第一条',
  '- 第二条',
  '',
  '1. 有序一',
  '2. 有序二',
  '',
  '> 引用的句子',
  '',
  '---',
  '',
  '看 [链接](https://a.com/x) 和 ![图](https://a.com/p.png)',
  '',
  '依据 [37] 和 **3**，还有 [99] 这种越界的。',
  '',
  '```',
  'var a = 1;',
  '```'
].join('\n');

const h = MD.html(src, function(m, n) {
  const k = parseInt(n, 10);
  return k <= 37 ? '<span class="cite" data-n="' + k + '">' + k + '</span>' : m;
});

// 1. 块级
has('h1', h, 'class="mdh md1"');
has('h2', h, 'class="mdh md2"');
has('h3', h, 'class="mdh md3"');
has('标题内容', h, '大标题');
hasnt('没漏出 #', h, '# 大标题');
has('列表', h, '<ul><li>第一条</li><li>第二条</li></ul>');
has('有序列表用原编号', h, '<li>有序一</li>');
has('引用块', h, 'class="mdq"');
has('分隔线', h, 'class="mdhr"');
has('代码块', h, 'class="mdcode"');
has('代码内容', h, 'var a = 1;');

// 2. 行内
has('粗体', h, '<b>重点</b>');
has('斜体', h, '<i>斜体</i>');
has('行内代码', h, '<code>code()</code>');
has('链接', h, 'data-u="https://a.com/x"');
has('图片', h, '<img class="mdimg" src="https://a.com/p.png"');

// 3. 引用编号
has('[37] 变角标', h, 'class="cite" data-n="37"');
has('**3** 也变角标', h, 'class="cite" data-n="3"');
has('越界 [99] 原样留着', h, '[99]');

// 4. 转义（不吃注入）
const evil = '<script>alert(1)</script>\n\n**x**';
const eh = MD.html(evil);
hasnt('script 被转义', eh, '<script>');
has('尖括号变成实体', eh, '&lt;script&gt;');
has('粗体照常渲染', eh, '<b>x</b>');

// 5. 空行不算内容
eq('空输入', MD.html(''), '');
eq('纯空行', MD.html('\n\n\n'), '');

// 6. blocks 结构（给 canvas 用）
const bs = MD.blocks(src);
const types = bs.map(b => b.t).join(',');
has('blocks 有 h', types, 'h');
has('blocks 有 li', types, 'li');
has('blocks 有 q', types, 'q');
has('blocks 有 hr', types, 'hr');
has('blocks 有 code', types, 'code');
eq('h1 级别', bs[0].n, 1);
eq('h2 级别', bs[1].n, 2);
eq('列表带点', bs.filter(b => b.t === 'li')[0].bullet, '•');
eq('有序列表带编号', bs.filter(b => b.t === 'li')[2].bullet, '1.');
eq('代码块合成一块', bs.filter(b => b.t === 'code')[0].text, 'var a = 1;');

// 7. plain 只留文字
const p = MD.plain(src);
hasnt('plain 没星号', p, '**');
hasnt('plain 没井号标题', p, '# 大标题');
has('plain 保留文字', p, '这是重点和斜体');
has('plain 列表带点', p, '• 第一条');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
