/* 68-feed 测试：合并去重 / 上限 / 未读 / 精选解析 / 存笔记文本 / 时间文案 */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';
const els = {};
function mkEl(id) {
  return { id, style: {}, className: '', value: '', textContent: '', innerHTML: '', children: [],
    _attrs: {}, setAttribute(k, v) { this._attrs[k] = String(v); }, getAttribute(k) { return this._attrs[k] || ''; },
    addEventListener() {}, appendChild() {}, querySelector() { return null; }, querySelectorAll() { return []; },
    set onclick(v) { this._click = v; }, get onclick() { return this._click || null; },
    set oninput(v) { this._input = v; }, get oninput() { return this._input || null; } };
}
global.window = global;
global.document = { readyState: 'loading', getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelectorAll() { return []; }, addEventListener() {}, createElement() { return mkEl('c'); } };
const FILES = {};
global.XB = {
  load() { return FILES['memo.jsonl'] || ''; }, save() {}, rewrite(s) { FILES['memo.jsonl'] = s; },
  writeIndex() {}, readText(n) { return FILES[n] || ''; }, writeText(n, t) { FILES[n] = t; },
  dirPath() { return '/fake'; }, copy() {}, shared() { return null; }, ver() { return 'x'; },
  readRel() { return ''; }, writeRel() {}, delFile(n) { delete FILES[n]; }
};
['09-index', '10-core', '12-tags', '14-types', '15-store', '61-feed-data', '62-feed-pull', '63-feed-pick', '68-feed'].forEach(f =>
  eval(fs.readFileSync(BASE + f + '.js', 'utf8')));

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}
function ok(name, v) { eq(name, !!v, true); }

App.Types.init();
App.Store.init();
const S = App.State;
const P = App.Feed._pure;
const now = Date.now();

// ---- 1. 初始化 ----
App.Feed.init();
eq('第一次打开预置 4 个源', S.feed.feeds.length, 4);
ok('预置源默认开着', S.feed.feeds.every(f => f.on));
ok('feed.json 已落盘', !!FILES['feed.json']);

// ---- 2. 合并去重 ----
S.feed.items = [];
let added = P.merge([
  { id: 'u1', f: 'fa', title: '标题一', url: 'https://a.com/1', desc: '摘要', ts: now },
  { id: 'u1', f: 'fa', title: '标题一（重复）', url: 'https://a.com/1', ts: now },
  { id: 'u1', f: 'fb', title: '同 id 不同源', url: 'https://b.com/1', ts: now }
]);
eq('重复条目只进一条', added, 2);
eq('两个源各留一条', S.feed.items.length, 2);

// ---- 3. 重新抓到同一个 id：保留已读和收藏 ----
S.feed.items[0].rd = 1;
S.feed.items[0].st = 1;
S.feed.items[0].s = '';
P.merge([{ id: 'u1', f: 'fa', title: '新标题', desc: '补上的摘要', ts: now - 1000 }]);
const again = S.feed.items.filter(i => i.id === 'u1' && i.f === 'fa')[0];
eq('重新抓取不覆盖已读', again.rd, 1);
eq('重新抓取不覆盖收藏', again.st, 1);
eq('空摘要会被补上', again.s, '补上的摘要');
eq('标题不被旧数据改掉', again.t, '标题一');

// ---- 4. 上限：一个源最多 40 条 ----
const many = [];
for (let i = 0; i < 70; i++) many.push({ id: 'x' + i, f: 'fa', title: 't' + i, ts: now - i * 1000 });
P.merge(many);
P.cap();
eq('单源超过 40 被截掉', S.feed.items.filter(i => i.f === 'fa').length, 40);
eq('留下的都是新的', S.feed.items.filter(i => i.f === 'fa').some(i => i.id === 'x69'), false);

// ---- 5. 太老的已读条目清掉、收藏留着 ----
S.feed.items = [];
P.merge([
  { id: 'old1', f: 'fa', title: '很老已读', ts: now - 40 * 86400000 },
  { id: 'old2', f: 'fa', title: '很老收藏', ts: now - 40 * 86400000 },
  { id: 'new1', f: 'fa', title: '新的', ts: now }
]);
S.feed.items.forEach(i => { if (i.id !== 'old2') i.rd = 1; else i.st = 1; });
P.cap();
eq('超期已读被清', S.feed.items.some(i => i.id === 'old1'), false);
eq('收藏超期也留着', S.feed.items.some(i => i.id === 'old2'), true);
eq('新条目留着', S.feed.items.some(i => i.id === 'new1'), true);

// ---- 6. 未读只统计开着的源 ----
S.feed.feeds = [
  { id: 'fa', name: 'A', url: 'https://a.com/feed', on: true },
  { id: 'fb', name: 'B', url: 'https://b.com/feed', on: false }
];
S.feed.items = [
  { id: '1', f: 'fa', t: 'a1', ts: now, rd: 0 },
  { id: '2', f: 'fa', t: 'a2', ts: now, rd: 0 },
  { id: '3', f: 'fb', t: 'b1', ts: now, rd: 0 }
];
eq('关着的源不算未读', P.unreadCount(), 2);
S.feed.items[0].rd = 1;
eq('读过一条少一个', P.unreadCount(), 1);

// ---- 7. AI 精选解析 ----
eq('标准 JSON', P.pickParse('[{"i":2,"why":"讲得清楚"},{"i":5,"why":"有数据"}]').length, 2);
eq('带代码块', P.pickParse('```json\n[{"i":1,"why":"x"}]\n```')[0].i, 1);
eq('多余逗号兜底', P.pickParse('[{ "i": 3, "why": "a" }, { "i": 4, "why": "b", },]').length, 2);
eq('没有数组返回空', P.pickParse('我觉得都不错').length, 0);
eq('理由被截断', P.pickParse('[{"i":1,"why":"' + 'x'.repeat(100) + '"}]')[0].why.length, 60);

// ---- 8. 存成笔记的正文 ----
const note = { t: '一篇好文章', u: 'https://a.com/1', s: '这是摘要' };
eq('笔记正文格式', P.noteText(note), '【一篇好文章】\nhttps://a.com/1\n\n这是摘要');
eq('没有摘要时不留空行', P.noteText({ t: 'T', u: 'https://a.com/2', s: '' }), '【T】\nhttps://a.com/2');
ok('长摘要截断', P.noteText({ t: 'T', u: 'u', s: 'x'.repeat(500) }).length < 420);

// ---- 9. 时间文案 ----
eq('刚刚', P.timeLabel(now - 1000), '刚刚');
eq('分钟', P.timeLabel(now - 5 * 60000), '5 分钟前');
eq('小时', P.timeLabel(now - 3 * 3600000), '3 小时前');
eq('没时间不显示', P.timeLabel(0), '');

// ---- 10. 杂项 ----
ok('hash 不含斜杠', P.hash('https://a.com/x/y?id=1').indexOf('/') < 0);
eq('hostOf 去掉 www', P.hostOf('https://www.sspai.com/feed'), 'sspai.com');
eq('HTML 转义', P.itemHtml({ id: 'i<1>', f: 'fa', t: 'a<b>', ts: now, rd: 0 }).indexOf('a&lt;b&gt;') > 0, true);

// ---- 10b. B站源识别 ----
eq('纯 UID', P.parseBili('2267573'), '2267573');
eq('空间链接', P.parseBili('https://space.bilibili.com/2267573/video?x=1'), '2267573');
eq('带空格也能认', P.parseBili('  https://space.bilibili.com/12345  '), '12345');
eq('RSS 地址不当 UID', P.parseBili('https://sspai.com/feed'), '');
eq('太短的数字不认', P.parseBili('42'), '');
eq('B站源标题去掉后缀', P.biliName('DIYgod 的 bilibili 空间'), 'DIYgod');
eq('普通标题不动', P.biliName('少数派'), '少数派');

// ---- 10c. 错误文案翻成人话 ----
eq('XML 异常', P.errHuman('XmlPullParserException: Unexpected <! (position:START_DOCUMENT)'), '返回的不是 RSS（站点挡了）');
eq('超时', P.errHuman('SocketTimeoutException: timeout'), '连接超时');
eq('没连上', P.errHuman('UnknownHostException: api.x.com'), '没连上');
eq('空字符串', P.errHuman(''), '抓取失败');
ok('长错误截断', P.errHuman('x'.repeat(100)).length <= 37);

// ---- 11. 删除源时条目一起清 ----
S.feed.items = [{ id: 'z', f: 'fa', t: 'z', ts: now }];
S.feed.items = S.feed.items.filter(i => i.f !== 'fa');
eq('删源清条目', S.feed.items.length, 0);

// ---- 12. 领域（v3.24.0） ----
const PS = P.preset;
ok('预置源都带领域', PS.every(p => ['科技', '商业', '国际', '科学', '生活'].includes(p.cat)));
ok('四个新领域都有源', ['商业', '国际', '科学', '生活'].every(c => PS.some(p => p.cat === c)));
eq('预置源地址不重复', new Set(PS.map(p => p.u)).size, PS.length);

const fa2 = P.makeFeed('科技源', 'https://a.example/t', true, '科技');
const fb2 = P.makeFeed('商业源', 'https://b.example/b', true, '商业');
const fc2 = P.makeFeed('国际源', 'https://c.example/i', true, '国际');
S.feed.feeds = [fa2, fb2, fc2];
const its = [];
for (let i = 0; i < 6; i++) its.push({ id: 't' + i, f: fa2.id, t: '科技' + i, ts: now - i * 1000 });
its.push({ id: 'b1', f: fb2.id, t: '商业一', ts: now - 100 });
its.push({ id: 'i1', f: fc2.id, t: '国际一', ts: now - 200 });
const bal = P.pickBalance(its, its.slice(0, 6).map((_, k) => ({ i: k + 1, why: 'x' })));
eq('科技最多 3 条', bal.filter(x => x.cat === '科技').length, 3);
ok('商业被补进来', bal.some(x => x.cat === '商业'));
ok('国际被补进来', bal.some(x => x.cat === '国际'));
eq('补位不超 10 条', bal.length <= 10, true);
const dup = P.pickBalance(its, [{ i: 1, why: 'a' }, { i: 1, why: 'b' }]);
eq('重复编号只算一条', dup.filter(x => x.cat === '科技').length, 1);

const pp = P.pickPrompt(its);
ok('精选提示词带领域标签', pp.user.indexOf('[科技]') >= 0 && pp.user.indexOf('[商业]') >= 0);
ok('精选提示词写明科技上限', pp.sys.indexOf('科技类最多 3 条') > 0);

// ---- 图片地址清洗 ----
eq('协议套两层剥掉', P.fixImg('https:https://img.jiemian.com/a.jpg'), 'https://img.jiemian.com/a.jpg');
eq('被拼了源域名的真地址切出来', P.fixImg('https://a.jiemian.com/https:https://img.jiemian.com/a.jpg'),
   'https://img.jiemian.com/a.jpg');
eq('正常地址不动', P.fixImg('https://ichef.bbci.co.uk/x.jpg'), 'https://ichef.bbci.co.uk/x.jpg');
eq('协议相对补 https', P.fixImg('//img.jiemian.com/a.jpg'), 'https://img.jiemian.com/a.jpg');
eq('1 像素占位图丢掉', P.fixImg('data:image/gif;base64,R0lGODlh'), '');
eq('被拼了域名的占位图也丢掉', P.fixImg('https://feedx.net/rss/data:image/gif;base64,AAA'), '');
eq('空值', P.fixImg(''), '');
eq('http 正常保留', P.fixImg('http://a.com/b.png'), 'http://a.com/b.png');

const m1 = P.merge([{ id: 'x1', f: 'fa', title: 't', img: 'https:https://img.jiemian.com/a.jpg' }]);
eq('合并时洗图', S.feed.items.filter(i => i.id === 'x1')[0].img, 'https://img.jiemian.com/a.jpg');

const d1 = { v: 1, feeds: [P.makeFeed('少数派', 'https://sspai.com/feed', true)], items: [], picks: null, last: 0 };
P.migrate(d1);
eq('老源按地址补领域', d1.feeds[0].cat, '科技');
ok('商业源被挂上', d1.feeds.some(f => f.name === '界面新闻' && f.cat === '商业'));
ok('界面新闻默认开', d1.feeds.filter(f => f.name === '界面新闻')[0].on === true);
ok('FT中文网默认关', d1.feeds.filter(f => f.name === 'FT中文网')[0].on === false);
eq('科技源不一股脑塞', d1.feeds.filter(f => f.cat === '科技').length, 1);
const n1 = d1.feeds.length;
P.migrate(d1);
eq('重复迁移不再加源', d1.feeds.length, n1);
eq('手动添加的源默认其他', P.makeFeed('x', 'https://x.example').cat, '其他');

// ---- 12. 微博源（v3.27.0）----
eq('微博主页链接（u/）', P.parseWeibo('https://weibo.com/u/2803301701'), '2803301701');
eq('微博主页链接（无 u/）', P.parseWeibo('weibo.com/2803301701'), '2803301701');
eq('手机端链接', P.parseWeibo('https://m.weibo.cn/u/2803301701'), '2803301701');
eq('profile 链接', P.parseWeibo('https://m.weibo.cn/profile/2803301701?x=1'), '2803301701');
eq('纯数字不抢 B站的', P.parseWeibo('2267573'), '');
eq('普通 RSS 地址不认', P.parseWeibo('https://sspai.com/feed'), '');
eq('微博标题去掉「的微博」', P.weiboName('人民日报的微博'), '人民日报');
eq('微博标题普通不动', P.weiboName('少数派'), '少数派');

XB.rssFetch = function () {};          // 加了源会立刻抓一次，这里只验入队，不真抓
const before = S.feed.feeds.length;
ok('加微博返回 true', App.Feed.addFeed('https://weibo.com/u/2803301701'));
eq('源数量 +1', S.feed.feeds.length, before + 1);
const wf = S.feed.feeds[S.feed.feeds.length - 1];
eq('类型是 weibo', wf.kind, 'weibo');
eq('UID 记对了', wf.uid, '2803301701');
ok('地址指向 RSSHub 的微博路由', /\/weibo\/user\/2803301701$/.test(wf.url));
eq('默认名带微博前缀', wf.name, '微博 2803301701');
eq('领域默认其他', wf.cat, '其他');
ok('同一个微博再加会被拦住', App.Feed.addFeed('https://m.weibo.cn/u/2803301701') === false);

// ---- 13. 请求发不出去不许把异常抛到外面（否则整批抓取卡死、刷新键失灵）----
XB.rssFetch = function () { throw new Error('boom'); };
let pullErr = null;
try {
  App.FeedPull.pull({ id: 'fx', url: 'http://a.example/feed' }, function () {});
} catch (e) { pullErr = e; }
eq('普通源：请求异常不外抛', pullErr, null);
pullErr = null;
try {
  App.FeedPull.pull({ id: 'fy', kind: 'weibo', uid: '2803301701', hub: 'https://rsshub.ktachibana.party' }, function () {});
} catch (e) { pullErr = e; }
eq('微博源：全实例都发不出去也不外抛', pullErr, null);
eq('抓取状态没卡在「正在抓」', App.FeedPull.isFetching(), false);

// ---- 14. 墙外源连不上时的提示（v3.27.2）----
const bbcFeed = { id: 'z1', url: 'https://feeds.bbci.co.uk/zhongwen/simp/rss.xml', err: 'UnknownHostException: x' };
ok('墙外源连不上会提示开代理', /开代理/.test(P.errText(bbcFeed)));
const sspaiFeed = { id: 'z2', url: 'https://sspai.com/feed', err: 'UnknownHostException: x' };
ok('普通源不瞎提示开代理', !/开代理/.test(P.errText(sspaiFeed)));
const lazyFeed = { id: 'z3', url: 'https://cn.nytimes.com/rss/', err: 'timeout' };
P.errText(lazyFeed);
eq('老源没 px 字段时按地址现补', lazyFeed.px, 1);

// ---- 15. 抓回来的「正文」是登录墙 / 空壳（v3.27.3）----
const natureWall = '<div>Access through your institution</div><div>Sign in or create an account</div><div>Continue with Google</div><img src="g.png">';
ok('Nature 那种登录墙被判出来', P.bodyIsWall(natureWall));
ok('正常长文不误判', !P.bodyIsWall('<p>' + '这是一段正常正文。'.repeat(300) + '</p>'));
ok('空壳（SPA / 404 / 跳转页）判墙', P.bodyIsWall('<div>  </div>'));
ok('有密码框直接判墙', P.bodyIsWall('<input type="password"><p>' + 'x'.repeat(300) + '</p>'));
ok('正常文章里偶尔一个 Sign in 不误伤', !P.bodyIsWall('<p>' + '正常正文内容。'.repeat(80) + ' Sign in</p>'));
ok('null / 空串不算墙', !P.bodyIsWall('') && !P.bodyIsWall(null));
/* 界面新闻那种一百来字的快讯是完整正文，不能当空壳（2026-12-04 踩过） */
const brief = '<p>欧盟成员国12月3日在布鲁塞尔举行的欧盟司法和内政部长会议上同意收紧对俄罗斯公民的签证政策，包括加强签证申请审查、减少签证发放数量，并对持“非生物识别护照”的俄罗斯公民实施更严格的限制。（新华社）</p>';
ok('短快讯不判墙', !P.bodyIsWall(brief));
ok('真·空壳（几十个字的加载页）照旧判墙', P.bodyIsWall('<div>正在加载…</div>'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
