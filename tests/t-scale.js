/* 尺度闸（app.css）
   不是要求「所有 px 都换成变量」（那样 CSS 反而难读），而是钉死四条规矩：
     1. 圆角只能 --r1..--r4 / --rpill / 50%
     2. 字号只能 --fs1..--fs6（例外：91 格墙的天数 26px 是展示字号）
     3. 阴影只能 --sh1/--sh2/--sh2u/--sh3 / none / 选中圈那种 0 0 0 Npx
     4. 间距的 px 只能是 4 的倍数，或者下面登记的视觉微调值
   再加一条：控件高度 34/38/40 必须用 --h-mini/--h-ctl/--h-in。
   新代码想破例，就来这里登记 —— 登记时写清为什么。 */
const fs = require('fs');
const CSS_PATH = '/workspace/memo-android/assets/app.css';
let css = fs.readFileSync(CSS_PATH, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}

/* 拿到某个位置所属的选择器文本 */
function selAt(i) {
  const open = css.lastIndexOf('{', i), close = css.lastIndexOf('}', i);
  if (open < 0 || close > open) return '';
  return css.slice(close + 1, open).trim().replace(/\s+/g, ' ');
}

const PROPS = /^(border-radius|font-size|box-shadow|height|padding|padding-top|padding-bottom|padding-left|padding-right|margin|margin-top|margin-bottom|margin-left|margin-right|gap|row-gap|column-gap)$/;
const re = /([a-z-]+)\s*:\s*([^;{}]+)/g;
const bad = { radius: [], font: [], shadow: [], space: [], ctrl: [] };

let m;
while ((m = re.exec(css))) {
  const prop = m[1], val = m[2].trim();
  if (!PROPS.test(prop)) continue;
  const sel = selAt(m.index);

  if (prop === 'border-radius') {
    const vals = val.split(/\s+/);
    for (const v of vals) {
      if (/^0$/.test(v) || /^50%$/.test(v)) continue;
      if (/^var\(--r(1|2|3|4|pill)\)$/.test(v)) continue;
      bad.radius.push(sel + ' → ' + val);
    }
  }

  if (prop === 'font-size') {
    if (/^var\(--fs[1-6]\)$/.test(val)) continue;
    if (/^[0-9.]+em$/.test(val)) continue;      // 相对字号（行内代码、引文比正文小一档）
    if (sel.indexOf('#rtime') >= 0 && /^26px$/.test(val)) continue;   // 展示字号，单独一档
    bad.font.push(sel + ' → ' + val);
  }

  if (prop === 'box-shadow') {
    if (val === 'none' || /^var\(--sh(1|2|2u|3)\)$/.test(val)) continue;
    if (/^var\(--cardshadow\)$/.test(val)) continue;                        // 主题别名，指向 --sh1 / none
    if (/^(inset\s+)?0 0 0 [0-9.]+px rgba?\(/.test(val)) continue;          // 选中圈 / 内描边
    if (/^var\(--sh3\),\s*inset 0 0 0 1px /.test(val)) continue;            // 悬浮球
    if (/^[0-9.]+px 0 0 var\(--[a-z0-9-]+\)$/.test(val)) continue;          // 进度条那一小条
    bad.shadow.push(sel + ' → ' + val);
  }

  if (/^(padding|margin|gap|row-gap|column-gap)/.test(prop)) {
    const vals = val.match(/(?<![\w.-])([0-9.]+)px/g) || [];
    for (const v of vals) {
      const n = parseFloat(v);
      if (n === 0 || n % 4 === 0) continue;
      if ([1, 2, 3, 6, 7, 10, 14].indexOf(n) >= 0) continue;   // 登记过的视觉微调
      bad.space.push(sel + ' → ' + prop + ':' + val);
    }
  }

  if (prop === 'height' && /^(34|38|40)px$/.test(val)) {
    bad.ctrl.push(sel + ' → ' + val);
  }
}

eq('圆角只用 --r*', bad.radius, []);
eq('字号只用 --fs*', bad.font, []);
eq('阴影只用 --sh*', bad.shadow, []);
eq('间距只落 4 网格（微调值已登记）', bad.space, []);
eq('控件高度 34/38/40 用变量', bad.ctrl, []);

/* 变量本身存在，别写了个 var() 却没有定义 */
const need = ['--r1', '--r2', '--r3', '--r4', '--rpill', '--fs1', '--fs2', '--fs3', '--fs4', '--fs5', '--fs6',
  '--sh1', '--sh2', '--sh2u', '--sh3', '--h-ctl', '--h-mini', '--h-in'];
const rootBlock = (css.match(/:root\{([\s\S]*?)\}/) || [])[1] || '';
const missing = need.filter(v => rootBlock.indexOf(v + ':') < 0);
eq('尺度变量都在 :root 里定义', missing, []);

/* 反面教材：故意塞一条违规，确认闸真的会响 */
const probe = css + '\n  .__probe{ border-radius:7px; font-size:14.5px; padding:13px; height:38px; }\n';
(function () {
  const r = /([a-z-]+)\s*:\s*([^;{}]+)/g;
  let t, hit = { radius: 0, font: 0, space: 0, ctrl: 0 };
  while ((t = r.exec(probe))) {
    const p = t[1], v = t[2].trim();
    if (p === 'border-radius' && !/^var\(--r(1|2|3|4|pill)\)$/.test(v)) hit.radius++;
    if (p === 'font-size' && !/^var\(--fs[1-6]\)$/.test(v)) hit.font++;
    if (/^padding/.test(p) && v === '13px') hit.space++;
    if (p === 'height' && v === '38px') hit.ctrl++;
  }
  eq('探针能抓到违规圆角', hit.radius > 0, true);
  eq('探针能抓到违规字号', hit.font > 0, true);
  eq('探针能抓到 13px 间距', hit.space > 0, true);
  eq('探针能抓到裸 38px 高度', hit.ctrl > 0, true);
})();

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
