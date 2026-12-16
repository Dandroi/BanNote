/* 静态检查：JS 里 $('id') 用到的元素，index.html 里必须存在（运行时拼的不算） */
const fs = require('fs');
const path = '/workspace/memo-android/assets/';
const html = fs.readFileSync(path + 'index.html', 'utf8');
const ids = new Set([...html.matchAll(/id="([A-Za-z0-9_]+)"/g)].map(m => m[1]));
const DYN = new Set(['tagin']);      // 由 renderTagArea 现拼出来的
// 重复 id：getElementById 只拿第一个，第二个等于白写（tyList 就这么让分类页空过）
const allIds = [...html.matchAll(/id="([A-Za-z0-9_]+)"/g)].map(m => m[1]);
const dup = [...new Set(allIds.filter((x, i) => allIds.indexOf(x) !== i))];
let bad = 0, files = 0;
if (dup.length) { bad++; console.log('FAIL index.html 里有重复 id:', dup.join(', ')); }
fs.readdirSync(path + 'js').filter(f => f.endsWith('.js')).sort().forEach(f => {
  files++;
  const js = fs.readFileSync(path + 'js/' + f, 'utf8');
  const used = new Set([...js.matchAll(/\$\('([A-Za-z0-9_]+)'\)/g)].map(m => m[1]));
  const miss = [...used].filter(x => !ids.has(x) && !DYN.has(x));
  if (miss.length) { bad++; console.log('FAIL', f, '引用了不存在的 id:', miss.join(', ')); }
});
// 反向：html 里有、但没在 JS 里出现的 id 不算错（可能是纯装饰）
console.log(bad ? `\n${bad} 个文件有问题` : `\n检查 ${files} 个 JS：全部 $('id') 都能在 index.html 里找到`);
process.exit(bad ? 1 : 0);
