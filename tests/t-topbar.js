/* 「问 / 改笔记」共用顶栏（v3.51.0）
   2026-12-07 出过事：一行塞标题 + chips + 历史 + ＋ + 关掉，中文被压成竖排、chip 截成「改…」。
   这条测试钉住三件事：①两个面板用同一套 .aitop.tktop ②顶栏里只有固定宽度的图标按钮
   ③没有会抢宽度的大标题文字 */
const fs = require('fs');
const HTML = '/workspace/memo-android/assets/index.html';
const CSS = '/workspace/memo-android/assets/app.css';
const html = fs.readFileSync(HTML, 'utf8');
const css = fs.readFileSync(CSS, 'utf8');

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}
const has = (name, s, sub) => eq(name, String(s).indexOf(sub) >= 0, true);
const nos = (name, s, sub) => eq(name, String(s).indexOf(sub) < 0, true);

function block(id) {
  const a = html.indexOf('id="' + id + '"');
  if (a < 0) return '';
  const s = html.lastIndexOf('<div class="aitop', a);
  const e = html.indexOf('</div>', html.indexOf('</button>', a));
  return html.slice(s, e + 6);
}

const tk = block('tkSeg');
const mg = block('mgSeg');

/* 1. 两个面板是同一套顶栏 */
has('对话面板用 tktop', tk, 'class="aitop tktop"');
has('AI 管理用 tktop', mg, 'class="aitop tktop"');
nos('对话面板不再有大标题', tk, 'id="tkTitle"');
nos('AI 管理不再有大标题', mg, '<b>AI 管理</b>');

/* 2. 顶栏里的按钮全是图标按钮 */
function btns(s) {
  return (s.match(/<button[^>]*>/g) || []);
}
for (const [name, s] of [['对话', tk], ['AI 管理', mg]]) {
  const bs = btns(s);
  eq(name + ' 顶栏有三个图标按钮', bs.length, 3);
  bs.forEach((b, i) => {
    has(name + ' 按钮 ' + (i + 1) + ' 是 icbtn', b, 'class="icbtn"');
    has(name + ' 按钮 ' + (i + 1) + ' 有 aria-label', b, 'aria-label=');
  });
  nos(name + ' 顶栏没有文字按钮', s.replace(/<button[^>]*>[\s\S]*?<\/button>/g, ''), '<button');
}

/* 3. tabs 不许被压扁 */
has('chip 文字不换行', css, '.aitop.tktop .tkseg b{white-space:nowrap');
has('图标按钮有固定宽度', css, '.aitop .icbtn{width:var(--h-ctl)');

/* 4. 底部两页都有一行说明（高度一致，切换不跳） */
has('对话页有底部说明', html.slice(html.indexOf('id="talkview"'), html.indexOf('id="citepop"')), 'mghint');
has('管理页有底部说明', html.slice(html.indexOf('id="mgview"'), html.indexOf('id="chatview"')), 'mghint');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
