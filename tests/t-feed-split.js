/* 68-feed 拆成 61/62/63/68 之后，分层不许串味
   61 只碰数据、62 只碰网络、63 只碰 AI；界面全在 68。
   这个测试是静态检查（读源码），不跑业务逻辑。 */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';
const read = f => fs.readFileSync(BASE + f, 'utf8');

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}
function ok(name, cond) { eq(name, !!cond, true); }

const DATA = read('61-feed-data.js');
const PULL = read('62-feed-pull.js');
const PICK = read('63-feed-pick.js');
const UI = read('68-feed.js');
const HTML = fs.readFileSync('/workspace/memo-android/assets/index.html', 'utf8');

/* 去掉注释再查，免得注释里的字误报 */
function code(s) {
  return s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}
const DATA_C = code(DATA), PULL_C = code(PULL), PICK_C = code(PICK), UI_C = code(UI);

/* ---------- 1. 数据层不碰界面、不发请求 ---------- */
ok('61 不碰 DOM（$(' , DATA_C.indexOf('$(') < 0);
ok('61 不写 innerHTML', DATA_C.indexOf('innerHTML') < 0);
ok('61 不调 showPanel/hidePanel', DATA_C.indexOf('showPanel') < 0 && DATA_C.indexOf('hidePanel') < 0);
ok('61 不发请求（没有 XB.rss）', DATA_C.indexOf('XB.rssFetch') < 0 && DATA_C.indexOf('XB.rssArticle') < 0);
ok('61 不碰 AI', DATA_C.indexOf('App.AI') < 0);

/* ---------- 2. 抓取层不碰界面、不直接读写数据文件 ---------- */
ok('62 不碰 DOM', PULL_C.indexOf('$(') < 0);
ok('62 不写 innerHTML', PULL_C.indexOf('innerHTML') < 0);
ok('62 不直接读写 feed.json（要走 61）', PULL_C.indexOf('readJson') < 0 && PULL_C.indexOf('writeJson') < 0);
ok('62 发了通知（emit）', PULL_C.indexOf('D.emit()') >= 0);

/* ---------- 3. 精选层不碰界面 ---------- */
ok('63 不碰 DOM', PICK_C.indexOf('$(') < 0);
ok('63 不写 innerHTML', PICK_C.indexOf('innerHTML') < 0);
ok('63 不直接 save()，走 D.save()', PICK_C.indexOf('D.save()') >= 0 && !/[^.]\bsave\(\);/.test(PICK_C.replace(/D\.save\(\)/g, '')));

/* ---------- 4. 界面层只管界面 ---------- */
ok('68 不再直接读盘 load()', !/\bload\(\)/.test(UI_C));
ok('68 的 save 是 61 的转接', /var save = D\.save/.test(UI_C));
ok('68 不再自己实现 fetchOne', UI_C.indexOf('function fetchOne(') < 0);
ok('68 不再自己实现 fetchAll', UI_C.indexOf('function fetchAll(') < 0);
ok('68 不再自己实现精选', UI_C.indexOf('function runPicks(') < 0);

/* ---------- 5. 三个新模块的出口 ---------- */
const dfns = n => new RegExp('App\\.' + n + '\\s*=').test(DATA + PULL + PICK);
ok('App.FeedData 挂出来了', dfns('FeedData'));
ok('App.FeedPull 挂出来了', dfns('FeedPull'));
ok('App.FeedPick 挂出来了', dfns('FeedPick'));
['ensure', 'save', 'merge', 'cap', 'absorbJob', 'mergeStored', 'mergeFrom', 'todayItems', 'hasPicks', 'takeHtml', 'onChange']
  .forEach(k => ok('FeedData.' + k + ' 存在', DATA.indexOf(k + ':') >= 0));
['fetchAll', 'fetchOne', 'track', 'untrack', 'isFetching']
  .forEach(k => ok('FeedPull.' + k + ' 存在', PULL.indexOf(k + ':') >= 0));
['maybePick', 'runPicks', 'isPicking', 'aiReady']
  .forEach(k => ok('FeedPick.' + k + ' 存在', PICK.indexOf(k + ':') >= 0));

/* ---------- 6. App.Feed 对外出口一个不少（跟拆之前对齐） ---------- */
['init', 'open', 'closeAll', 'badge', 'fetchAll', 'runPicks', 'addFeed', 'mergeFrom']
  .forEach(k => ok('App.Feed.' + k + ' 还在', new RegExp('\\b' + k + ':').test(UI)));
['merge', 'mergeStored', 'cap', 'hash', 'pickParse', 'fixImg', 'noteText', 'timeLabel', 'unreadCount',
 'hostOf', 'itemHtml', 'parseBili', 'biliName', 'errHuman', 'pickBalance', 'pickPrompt', 'migrate',
 'makeFeed', 'catOf', 'preset']
  .forEach(k => ok('_pure.' + k + ' 还在', new RegExp('\\b' + k + ':').test(UI)));

/* ---------- 7. index.html 加载顺序 ---------- */
const i67 = HTML.indexOf('js/67-settle.js');
const i61 = HTML.indexOf('js/61-feed-data.js');
const i62 = HTML.indexOf('js/62-feed-pull.js');
const i63 = HTML.indexOf('js/63-feed-pick.js');
const i68 = HTML.indexOf('js/68-feed.js');
ok('四个文件都引入了', i61 > 0 && i62 > 0 && i63 > 0 && i68 > 0);
ok('61 在 68 前面', i61 > 0 && i61 < i68);
ok('62 在 68 前面', i62 > 0 && i62 < i68);
ok('63 在 68 前面', i63 > 0 && i63 < i68);
ok('61 在 62 前面（62 要用 FeedData）', i61 < i62);

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
