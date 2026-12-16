/* t-export —— 导出包的清单守门
   导出清单写在 MainActivity.exportZip 里，node 跑不到，所以这里做静态检查。
   要守的是三件事：
   1. 该带的数据文件都在包里（v3.25.0 之前漏了 prompts / settle / chats / feed / draft / article）；
   2. ai.json 绝不能进包（里面有 API Key）；
   3. 以后新增数据文件时，必须有人明确决定「进不进包」——没决定就红。
   第 3 条是重点：漏文件是静默的，只有换设备那天才发现。 */
const fs = require('fs');
const path = require('path');

// MEMO_ROOT 只给「拿副本做反向验证」用，平时不设
const ROOT = process.env.MEMO_ROOT || path.resolve(__dirname, '..', 'memo-android');
const R = p => path.join(ROOT, p);
let pass = 0, fail = 0;
function ok(c, m) { if (c) { pass++; } else { fail++; console.log('  ✗ ' + m); } }
function read(p) { return fs.readFileSync(R(p), 'utf8'); }

/* ---------- 清单事实：直接从源码里读，不在这里写死一份 ---------- */
/* v3.44.0 起 exportZip 搬到了 ZipPort；老版本在 MainActivity，两个都认 */
const ZIP = read('src/com/xiaoban/memo/ZipPort.java');
const MAIN = read('src/com/xiaoban/memo/MainActivity.java');
const seg = ZIP.match(/public void exportZip[\s\S]*?\n    }/) || MAIN.match(/private void exportZip[\s\S]*?\n    }/);
ok(!!seg, 'ZipPort / MainActivity 里都找不到 exportZip');
const EXPORT = seg ? seg[0] : '';

// 只认真正落进包的那几行，注释里的字不算
const ones = (EXPORT.match(/addOne\(zos, "([^"]+)"\)/g) || []).map(s => s.match(/"([^"]+)"/)[1]);
const dirs = (EXPORT.match(/addDir\(zos, "([^"]+)"\)/g) || []).map(s => s.match(/"([^"]+)"/)[1]);
ok(ones.length > 0 && dirs.length > 0, 'exportZip 里没解析出 addOne / addDir，导出清单可能改写法了');

/* ---------- 1. 必须进包 ---------- */
const MUST_FILE = ['memo.jsonl', 'index.md', 'meta.json', 'profile.json', 'insights.json', 'dialogs.json',
  'types.json', 'prompts.json', 'settle.json', 'chats.json', 'feed.json', 'draft.json', 'ui.json', 'gloss.json'];
const MUST_DIR = ['img', 'audio', 'bg', 'article'];
MUST_FILE.forEach(f => ok(ones.indexOf(f) >= 0, '导出包漏了文件 ' + f));
MUST_DIR.forEach(d => ok(dirs.indexOf(d) >= 0, '导出包漏了目录 ' + d + '/'));

/* ---------- 2. 绝不能进包 ---------- */
const NEVER = ['ai.json', 'undo.json', 'feed-job.json', 'memo.before-import.jsonl'];
NEVER.forEach(f => {
  ok(ones.indexOf(f) < 0, f + ' 不该进导出包（' + (f === 'ai.json' ? '里面有 API Key' : '临时现场') + '）');
});
// 整段里连提都不许出现 ai.json 字面量，防一手别处夹带
ok(EXPORT.indexOf('"ai.json"') < 0, 'exportZip 里出现了 "ai.json" 字面量，删掉');

/* ---------- 3. 代码里在用的数据文件，必须有明确归属 ---------- */
// 扫 JS：Store.readJson / writeJson / XB.readText / writeText 的字面量文件名 + `var FILE = 'xxx'`
const jsDir = R('assets/js');
const used = {};
fs.readdirSync(jsDir).filter(f => f.endsWith('.js')).forEach(f => {
  const t = fs.readFileSync(path.join(jsDir, f), 'utf8');
  (t.match(/(?:readJson|writeJson|readText|writeText)\(\s*'([^']+)'/g) || []).forEach(s => {
    const n = s.match(/'([^']+)'/)[1];
    if (n.indexOf('/') < 0) used[n] = f;   // 带目录的相对路径（如 article/xx.txt）单独管
  });
  (t.match(/(?:var|const)\s+FILE\s*=\s*'([^']+)'/g) || []).forEach(s => {
    used[s.match(/'([^']+)'/)[1]] = f;
  });
});
ok(Object.keys(used).length >= 10, '扫出来的数据文件太少（' + Object.keys(used).length + '），扫描写法可能失效了');

const DECIDED = MUST_FILE.concat(NEVER);
Object.keys(used).sort().forEach(n => {
  ok(DECIDED.indexOf(n) >= 0,
    '数据文件 ' + n + '（' + used[n] + ' 在用）还没决定进不进导出包：要么加进 exportZip，要么写进本测试的 NEVER');
});

/* ---------- 4. 抓正文走的是 writeRel('article/<id>.txt')，目录必须整包带走 ---------- */
const ARTICLE = read('assets/js/47-article.js');
ok(/writeRel\(\s*'article\/'/.test(ARTICLE), '47-article.js 的存储写法变了，article/ 这条检查要跟着改');
ok(dirs.indexOf('article') >= 0, 'article/ 目录没进导出包（抓下来的网页正文会丢）');

/* ---------- 5. 界面文案别再吹「只有三个 json」 ---------- */
const PORT = read('assets/js/19-port.js');
ok(PORT.indexOf('meta / profile / insights 三个 json') < 0, '19-port.js 的导出说明还是旧文案（只提三个 json）');
ok(PORT.indexOf('AI 的 Key 不在里面') >= 0, '导出说明里要写明 AI Key 不在包里');

/* ---------- 6. 导出包里的东西，导入侧必须认 ---------- */
// v3.25.0 的坑：包里有、导入不搬。已知还没恢复的列在这里，剩下的必须能在 19-port.js 里找到恢复代码。
// 现在剩下的两项是主题背景图和界面设置：导出了，导入不搬 —— 要不要恢复得航航定。
const NOT_RESTORED = ['bg', 'ui.json'];
ones.forEach(f => {
  if (f === 'index.md' || NOT_RESTORED.indexOf(f) >= 0) return;   // index.md 是给人看的，不参与恢复
  ok(PORT.indexOf("'" + f + "'") >= 0, '导出包里有 ' + f + '，19-port.js 里却找不到任何恢复它的代码');
});
dirs.forEach(d => {
  if (NOT_RESTORED.indexOf(d) >= 0) return;
  ok(PORT.indexOf("'" + d + "'") >= 0, '导出包里有 ' + d + '/ 目录，19-port.js 里却找不到搬它的代码');
});

/* ---------- 7. 五个模块的合并入口：19-port 得去调，模块得真的挂出来 ---------- */
// [App 名, 文件名, 挂载文件, 实现文件]；实现和挂载可以分家（feed 拆文件后就是一例）
const PAIRS = [['Prompts', 'prompts.json', '43-prompts.js', '43-prompts.js'], ['Draft', 'draft.json', '34-draft.js', '34-draft.js'],
  ['Chat', 'chats.json', '62-chat.js', '62-chat.js'], ['Settle', 'settle.json', '67-settle.js', '67-settle.js'],
  ['Feed', 'feed.json', '68-feed.js', '61-feed-data.js']];
PAIRS.forEach(p => {
  ok(PORT.indexOf("App." + p[0] + ", '" + p[1] + "'") >= 0,
    '19-port.js 没调 App.' + p[0] + '.mergeFrom(' + p[1] + ')');
  const mod = read('assets/js/' + p[2]);
  const impl = read('assets/js/' + p[3]);
  ok(mod.indexOf('mergeFrom: mergeFrom') >= 0 || mod.indexOf('mergeFrom: D.mergeFrom') >= 0,
    p[2] + ' 没把 mergeFrom 挂到 App.' + p[0] + ' 上');
  ok(/function mergeFrom\(/.test(impl), p[3] + ' 里找不到 mergeFrom 的实现');
});

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
