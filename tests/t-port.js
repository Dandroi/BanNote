/* 19-port 解析与合并的测试：最小 DOM stub 下加载前端脚本，只测纯逻辑 */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';

const els = {};
function mkEl(id) {
  return {
    id, style: {}, className: '', value: '', textContent: '', innerHTML: '',
    children: [], scrollTop: 0, scrollHeight: 0, _attrs: {},
    setAttribute(k, v) { this._attrs[k] = String(v); },
    getAttribute(k) { return (k in this._attrs) ? this._attrs[k] : ''; },
    addEventListener() {}, appendChild() {},
    querySelector() { return null; }, querySelectorAll() { return []; },
    set onclick(v) { this._click = v; }, get onclick() { return this._click || null; },
    set oninput(v) { this._input = v; }, get oninput() { return this._input || null; },
    set onchange(v) { this._change = v; }, get onchange() { return this._change || null; }
  };
}
const FILES = {};
global.window = global;
global.document = {
  readyState: 'loading',
  getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelectorAll() { return []; },
  addEventListener() {},
  createElement() { return mkEl('c'); }
};
const MOVED = [];
global.XB = {
  load() { return global.__MEMO || ''; }, save() {}, rewrite(a) { global.__MEMO = a; }, writeIndex() {},
  readText(n) { return FILES[n] || ''; }, writeText(n, t) { FILES[n] = t; },
  dirPath() { return '/fake'; }, copy() {}, shared() { return null; }, ver() { return '2.9.9'; },
  pickZip() {}, pickExport() {}, readRel(n) { return FILES[n] || ''; },
  listFiles(r) { return FILES['__LS__' + r] || '[]'; },
  moveFiles(json) { const a = JSON.parse(json); a.forEach(x => MOVED.push(x)); return a.length; },
  clearDir() {}
};

['09-index', '10-core','12-tags','14-types','15-store','16-profile','17-typesui','18-settings','19-port','25-draw','27-link','27-link','28-md','30-list','32-note-actions','34-draft','35-composer','40-audio','45-share','50-ai','60-insight','62-chat','70-drawer','80-init']
  .forEach(f => eval(fs.readFileSync(BASE + f + '.js', 'utf8')));

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}
function has(name, s, sub) {
  if (String(s).indexOf(sub) >= 0) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got:', JSON.stringify(s), '\n   want contains:', sub); }
}

App.Types.init();
App.Store.init();

const HTML = `
<div class="memo">
  <div class="time">2025-11-01 03:03:26</div>
  <div class="content"><p>今天想明白了：<strong>写作</strong>是整理思路的好办法<br>第二条思路</p>
  <p>#方法/写作 #灵感</p>
  <img src="file/a.jpg"></div>
</div>
<div class="memo">
  <div class="time">2025-11-02 10:00:00</div>
  <div class="content">看了《深度工作》<br>1. 专注比时长重要 &amp; 更累<br>#摘录</div>
  <audio src="file/b.m4a"></audio>
</div>
<div class="memo">
  <div class="time">坏时间</div>
  <div class="content">这条时间坏了</div>
</div>`;

// 1. 基础函数
eq('htmlText br', App.Port.htmlText('a<br>b'), 'a\nb');
eq('htmlText tag', App.Port.htmlText('a<strong>b</strong>c'), 'abc');
eq('htmlText ent', App.Port.htmlText('a &amp; b &lt;c&gt;'), 'a & b <c>');
eq('htmlText list', App.Port.htmlText('<ul><li>一</li><li>二</li></ul>'), '- 一\n- 二');
eq('parseTs', App.Port.parseTs('2025-11-01 03:03:26'), new Date(2025, 10, 1, 3, 3, 26).getTime());
eq('parseTs bad', App.Port.parseTs('坏时间'), 0);
eq('tags', JSON.stringify(App.Port.pullTags('a #方法/写作 b #灵感')), JSON.stringify(['方法/写作', '灵感']));
eq('tags no url', JSON.stringify(App.Port.pullTags('看 https://a.com/x 吧')), '[]');
eq('stripTags', App.Port.stripTags('正文 #标签 尾巴'), '正文 尾巴');

// 2. 解析
const raw = App.Port.parseFlomo(HTML);
eq('memo count', raw.length, 3);
eq('memo1 imgs', JSON.stringify(raw[0].imgs), JSON.stringify(['file/a.jpg']));
eq('memo2 auds', JSON.stringify(raw[1].auds), JSON.stringify(['file/b.m4a']));

// 3. 转条目
const r1 = App.Port.toItems(raw);
eq('items (坏时间丢掉)', r1.items.length, 2);
eq('skipped', r1.skipped, 1);
has('text 去标签', r1.items[0].text, '今天想明白了');
eq('text 不含 #', r1.items[0].text.indexOf('#'), -1);
eq('tags 1', JSON.stringify(r1.items[0].tags), JSON.stringify(['方法/写作', '灵感']));
eq('tag 2', JSON.stringify(r1.items[1].tags), JSON.stringify(['摘录']));
eq('img 名', r1.items[0].imgs[0].indexOf('img/f' + r1.items[0].ts + '-0.jpg'), 0);
eq('moves', r1.moves.length, 2);
eq('audio ms', r1.items[1].audios[0].ms, 0);
has('实体解码', r1.items[1].text, '专注比时长重要 & 更累');

// 4. 合并进 Store 再去重
MOVED.length = 0;
App.Store.addMany(r1.items);
eq('store 条数', App.Store.all().length, 2);
eq('addMany 一次落盘', (global.__MEMO || '').trim().split('\n').length, 2);
const r2raw = App.Port.parseFlomo(HTML);
const r2 = App.Port.toItems(r2raw);
eq('重复导入不新增', r2.items.length, 0);
eq('重复都跳过', r2.skipped, 3);

// 5. 正文里带编号的 # 不该被当标签
eq('hash 数字', JSON.stringify(App.Port.pullTags('#1 号想法')), JSON.stringify(['1']));

/* ============ 6. BanNote 自家备份 ============ */

App.Store.batch(function(){ return []; });
global.__MEMO = '';

const BAN = [
  JSON.stringify({ id: 'a1', ts: 1000, mt: 1200, type: '想法', text: '第一条',
    tags: ['概念/待辨析', '概念/待辨析'],
    imgs: ['img/i1.jpg', '../../etc/passwd'],
    audios: [{ p: 'audio/r1.m4a', ms: 3000 }, { p: '../x', ms: 0 }],
    links: ['http://x'], pin: true }),
  JSON.stringify({ id: 'a2', ts: 2000, type: '瞎写', text: '第二条' }),
  '{坏行',
  JSON.stringify({ id: 'a2', ts: 2000, text: '同 id 重复' }),
  JSON.stringify({ ts: 1, text: '没 id' })
].join('\n');

const r6 = App.Port._banItems(BAN);
eq('ban 新增 2 条', r6.items.length, 2);
eq('ban 坏行 2', r6.bad, 2);
eq('ban 跳过重复 1', r6.skipped, 1);
eq('ban 标签去重', JSON.stringify(r6.items[0].tags), JSON.stringify(['概念/待辨析']));
eq('ban 图挡越界', JSON.stringify(r6.items[0].imgs), JSON.stringify(['img/i1.jpg']));
eq('ban 语音挡越界', JSON.stringify(r6.items[0].audios.map(a => a.p)), JSON.stringify(['audio/r1.m4a']));
eq('ban 保留自定义分类', r6.items[1].type, '瞎写');   // 备份里的分类原样留着，分类页能把旧分类收进列表
eq('ban mt 兜底', r6.items[1].mt, 2000);
eq('ban 保留 pin', r6.items[0].pin, true);

// 6.2 只搬引用到的附件
FILES['__LS__import/backup/img'] = JSON.stringify([
  { n: 'i1.jpg', s: 1, d: false }, { n: 'orphan.jpg', s: 1, d: false }]);
FILES['__LS__import/backup/audio'] = JSON.stringify([{ n: 'r1.m4a', s: 1, d: false }]);
const pf = App.Port._planFiles('backup/memo.jsonl', r6.items);
eq('plan 只搬引用的', pf.moves.length, 2);
eq('plan 无缺件', pf.miss, 0);
eq('plan 源路径带目录', pf.moves[0].f.indexOf('import/backup/'), 0);

const pf2 = App.Port._planFiles('backup/memo.jsonl',
  [{ imgs: ['img/nothere.jpg'], audios: [] }]);
eq('plan 缺件计数', pf2.miss, 1);

// 6.3 置顶标签并集
FILES['meta.json'] = JSON.stringify({ pinned: ['复盘'] });
FILES['import/backup/meta.json'] = JSON.stringify({ pinned: ['复盘', '标签A'] });
eq('meta 只加新的', App.Port._mergeMeta('backup/'), 1);
eq('meta 结果', JSON.stringify(JSON.parse(FILES['meta.json']).pinned), JSON.stringify(['复盘', '标签A']));

// 6.4 资料只在空时补
FILES['import/backup/profile.json'] = JSON.stringify({ name: '小明', gender: '男', birth: '2000-01-01', about: 'x' });
delete FILES['profile.json'];
eq('资料空时写入', App.Port._mergeProfile('backup/'), true);
eq('资料名字', JSON.parse(FILES['profile.json']).name, '小明');
FILES['profile.json'] = JSON.stringify({ name: '已有' });
eq('资料有值不覆盖', App.Port._mergeProfile('backup/'), false);
eq('资料保持原样', JSON.parse(FILES['profile.json']).name, '已有');

// 6.5 洞察视角 + 报告合并
FILES['insights.json'] = JSON.stringify({
  views: [{ id: 'v1', name: 'A' }],
  runs: [{ ts: 1, viewName: 'A', text: 'old' }]
});
FILES['import/backup/insights.json'] = JSON.stringify({
  views: [{ id: 'v1', name: 'A' }, { id: 'v2', name: 'B' }],
  runs: [{ ts: 1, viewName: 'A', text: 'old' }, { ts: 2, viewName: 'B', text: 'new' }]
});
const mi = App.Port._mergeInsights('backup/');
eq('洞察视角 +1', mi.v, 1);
eq('洞察报告 +1', mi.r, 1);
eq('洞察报告按时间倒序', JSON.parse(FILES['insights.json']).runs[0].ts, 2);

// 6.6 端到端：整包恢复 + 幂等
App.Store.batch(function(){ return []; });
global.__MEMO = '';
FILES['import/backup/memo.jsonl'] = BAN;
MOVED.length = 0;
App.Port._doImportBan('backup/memo.jsonl');
eq('端到端 2 条', App.Store.all().length, 2);
eq('端到端 搬 2 个文件', MOVED.length, 2);
eq('端到端 写了快照', typeof FILES['memo.before-import.jsonl'], 'string');
eq('端到端 快照是空库', FILES['memo.before-import.jsonl'], '');

MOVED.length = 0;
App.Port._doImportBan('backup/memo.jsonl');
eq('重复恢复不新增', App.Store.all().length, 2);
eq('重复恢复不搬文件', MOVED.length, 0);

// 6.7 目录前缀
eq('dirOf 有目录', App.Port._dirOf('a/b/memo.jsonl'), 'a/b/');
eq('dirOf 无目录', App.Port._dirOf('memo.jsonl'), '');
/* ============ 7. 分类并进本机 ============ */
FILES['import/backup/types.json'] = JSON.stringify({ list: [
  { n: '想法', c: '#ffb454' }, { n: '读书', c: '#9ad46b' }, { n: '读书', c: '#000000' }
] });
const tAdd = App.Port._mergeTypes('backup/');
eq('分类补了 1 个', tAdd, 1);
eq('新分类进来了', App.Types.has('读书'), true);
eq('颜色用包里的', App.Types.color('读书'), '#9ad46b');
eq('已有的想法不重复', App.Types.names().filter(x => x === '想法').length, 1);

/* ============ 8. v3.25.1：包里的新东西导入时也要恢复 ============ */
// 8.1 article/ 按笔记 id 搬；正文不是每条都有，缺了不算「缺附件」
FILES['__LS__import/backup/article'] = JSON.stringify([
  { n: 'a1.txt', s: 1, d: false }, { n: 'a2.txt', s: 1, d: false }, { n: 'zz.txt', s: 1, d: false }]);
const pf3 = App.Port._planFiles('backup/memo.jsonl', r6.items);
eq('article 只搬新条目对应的', pf3.art.length, 2);
eq('article 目标路径', pf3.art[0].t, 'article/a1.txt');
eq('article 缺失不计入缺附件', pf3.miss, 0);

// 8.2 整包恢复时真去调了五个模块的合并入口（打桩，不测模块内部——那是 t-import-merge 的活）
// 用一份全新 id 的包：banItems 的去重表跨调用累积，老包再恢复一次本来就不该重复搬东西
const called = {};
['Prompts', 'Draft', 'Chat', 'Settle', 'Feed'].forEach(m => {
  App[m] = {
    mergeFrom(src) {
      called[m] = src || true;
      if (m === 'Settle') return { snaps: 1, propose: true };
      if (m === 'Feed') return { feeds: 2, items: 3, picks: true };
      return 1;
    }
  };
});
FILES['import/bk2/memo.jsonl'] = [
  JSON.stringify({ id: 'b1', ts: 3000, text: '新包第一条', imgs: [], audios: [] }),
  JSON.stringify({ id: 'b2', ts: 4000, text: '新包第二条', imgs: [], audios: [] })
].join('\n');
FILES['__LS__import/bk2/article'] = JSON.stringify([
  { n: 'b1.txt', s: 1, d: false }, { n: 'b2.txt', s: 1, d: false }, { n: 'zz.txt', s: 1, d: false }]);
FILES['import/bk2/prompts.json'] = JSON.stringify({ v: 2, list: [{ id: 'p1', n: 'x', prompt: 'y' }] });
FILES['import/bk2/draft.json'] = JSON.stringify({ v: 1, d: { b1: { t: '草稿', mt: Date.now() } } });
FILES['import/bk2/chats.json'] = JSON.stringify({ r1: { msgs: [{ role: 'user', text: 'hi' }], ts: 1 } });
FILES['import/bk2/settle.json'] = JSON.stringify({ v: 1, snaps: [{ id: 's1', ts: 1, title: 't', text: 'x' }] });
FILES['import/bk2/feed.json'] = JSON.stringify({ v: 3, feeds: [{ id: 'f1', url: 'http://x', name: 'n' }], items: [] });
MOVED.length = 0;
App.Port._doImportBan('bk2/memo.jsonl');
['Prompts', 'Draft', 'Chat', 'Settle', 'Feed'].forEach(m => {
  eq('整包恢复调了 ' + m + '.mergeFrom', typeof called[m], 'object');
});
eq('包里的 prompts.json 传进去了', called.Prompts.list.length, 1);
eq('包里的 feed.json 传进去了', called.Feed.feeds.length, 1);
eq('新包的两条笔记进来了', App.Store.all().length, 4);
eq('整包恢复搬了 article（只搬新条目的）', MOVED.filter(x => x.t.indexOf('article/') === 0).length, 2);
eq('article 搬的是 b1 b2', MOVED.filter(x => x.t.indexOf('article/') === 0).map(x => x.t).sort().join(','), 'article/b1.txt,article/b2.txt');

// 8.3 同一个包再恢复一次：不新增、不重复搬
MOVED.length = 0;
App.Port._doImportBan('bk2/memo.jsonl');
eq('重复恢复不新增笔记', App.Store.all().length, 4);
eq('重复恢复不重复搬 article', MOVED.filter(x => x.t.indexOf('article/') === 0).length, 0);

// 8.4 模块没加载 / 备份里没这个文件，都不该把整次恢复搞崩
App.Prompts = {};
delete FILES['import/bk2/feed.json'];
App.Port._doImportBan('bk2/memo.jsonl');
eq('缺模块缺文件照样不崩', App.Store.all().length, 4);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
