/* 30-list 的增量渲染（v3.40.0）
   覆盖：planPatch 的四种情况（改一条 / 新增 / 删除 / 被筛选掉）/
        cardHtml 拼得对（标签、折叠、展开、反向链接）/ 假 DOM 下 patch 安全退回整表 */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';

const els = {};
function mkEl(id) {
  return { id, style: {}, className: '', value: '', textContent: '', innerHTML: '', children: [],
    _attrs: {}, setAttribute(k, v) { this._attrs[k] = String(v); }, getAttribute(k) { return this._attrs[k] || ''; },
    addEventListener() {}, appendChild() {}, insertBefore() {},
    querySelector() { return null; }, querySelectorAll() { return []; },
    set onclick(v) { this._click = v; }, get onclick() { return this._click || null; },
    set oninput(v) { this._input = v; }, get oninput() { return this._input || null; } };
}
global.window = global;
global.document = {
  readyState: 'complete',
  getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelectorAll() { return []; }, querySelector() { return null; },
  addEventListener() {}, createElement() { return mkEl('c'); }
};
const FILES = {};
global.XB = {
  load() { return ''; }, save() {}, rewrite() { return true; }, writeIndex() {},
  readText(n) { return FILES[n] || ''; }, writeText(n, t) { FILES[n] = t; }, appendText() { return true; },
  dirPath() { return '/fake'; }, flush() {}
};

['09-index', '10-core', '12-tags', '14-types', '15-store', '27-link', '28-md', '29-rel', '30-list']
  .forEach(f => eval(fs.readFileSync(BASE + f + '.js', 'utf8')));

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}
function ok(name, cond) { eq(name, !!cond, true); }
function has(name, s, sub) { eq(name, String(s).indexOf(sub) >= 0, true); }
function hasnt(name, s, sub) { eq(name, String(s).indexOf(sub) < 0, true); }

App.Types.init();
App.Store.init();
const S = App.State;
const now = Date.now();
function note(id, text, ts, tags) {
  return { id: id, ts: ts || now, mt: ts || now, type: '想法', text: text || '',
    tags: tags || [], imgs: [], audios: [], links: [] };
}

const P = () => App.List._pure;

/* ========== 1. planPatch ========== */
const prev = ['c', 'b', 'a'];

eq('改一条（顺序没变）：只重建那一张',
  P().planPatch(prev, ['c', 'b', 'a'], ['b']), { removed: [], rebuild: ['b'], orderChanged: false });

eq('改一条但顺序变了（置顶）：重建 + 顺序变了',
  P().planPatch(prev, ['b', 'c', 'a'], ['b']), { removed: [], rebuild: ['b'], orderChanged: true });

eq('新增一条在顶部：顺序变了，新那条要重建',
  P().planPatch(prev, ['d', 'c', 'b', 'a'], ['d']), { removed: [], rebuild: ['d'], orderChanged: true });

eq('删掉一条：要摘掉它',
  P().planPatch(prev, ['c', 'a'], []), { removed: ['b'], rebuild: [], orderChanged: true });

eq('改完之后不再符合筛选：相当于被摘掉',
  P().planPatch(prev, ['c', 'a'], ['b']), { removed: ['b'], rebuild: [], orderChanged: true });

eq('改的都是看不见的条目：什么都不用动',
  P().planPatch(prev, prev, ['zzz']), { removed: [], rebuild: [], orderChanged: false });

eq('变更集里重复的 id 只重建一次',
  P().planPatch(prev, prev, ['b', 'b', 'b']), { removed: [], rebuild: ['b'], orderChanged: false });

/* ========== 2. cardHtml ========== */
S.items = [
  note('a1', '引用一下 [[第二条|b1]] 看看', now, ['读书']),
  note('b1', '第二条', now - 1000, [])
];
const backOf = id => (id === 'b1' ? [S.items[0]] : []);
const html = P().cardHtml(S.items[1], backOf);
has('卡片带 data-id', html, 'data-id="b1"');
has('正文用 fold（折叠态）', html, 'class="text note-md fold"');
has('展开按钮默认藏着', html, 'class="expand" style="display:none"');
has('反向链接条出现', html, '被 1 条引用');
has('反向链接可点', html, 'data-lk="a1"');

const html2 = P().cardHtml(S.items[0], backOf);
has('标签渲染出来', html2, 'data-tag="读书"');
has('双链渲染成 chip', html2, 'class="nlink"');
has('双链指向对的 id', html2, 'data-lk="b1"');

const html3 = P().cardHtml(note('p', '钉住的', now, []), backOf);
S.items.push(note('p', '钉住的', now, []));
App.Store.pin('p', true);
const html4 = P().cardHtml(App.Store.get('p'), backOf);
has('钉住的卡片带 pin 类', html4, 'class="card pin"');
has('钉住的卡片有「已钉」', html4, '已钉');

/* ========== 3. 假 DOM 下 patch 不能炸（会退回整表） ========== */
let threw = null;
try { App.List.patch(['a1']); } catch (e) { threw = e; }
eq('没有真 DOM 时 patch 退回整表、不抛异常', threw, null);

threw = null;
try { App.List.onStoreChange({ ids: ['a1'], full: false }); } catch (e) { threw = e; }
eq('onStoreChange 在假 DOM 下也不炸', threw, null);

/* ========== 4. Store 的变更集正好是列表要的 ========== */
let got = null;
App.Store.onChange(ch => { got = ch; });
S.items = [note('x', '一'), note('y', '二')];
App.Store.changed();                       // 整表重建
eq('changed() 不带 id：要求整表重画', got, { ids: null, full: true });
App.Store.update('x', { text: '改过' });
eq('update：只给了这一条', got, { ids: ['x'], full: false });


/* ========== 5. 展开状态要记住（v3.41.1：点别处/滚动重画不许自己收起） ========== */
const oid = S.items[1].id;
P().setOpen(oid, true);
const opened = P().cardHtml(S.items[1], backOf);
has('展开的卡片渲染成 open', opened, 'class="text note-md open"');
has('展开的卡片按钮写「收起」', opened, '>收起</div>');
hasnt('展开的卡片不再带 fold 类', opened, 'text note-md fold');

/* 模拟一次「滚动/别处点击引起的重画」：再拼一次 HTML，展开态必须还在 */
const again = P().cardHtml(S.items[1], backOf);
has('重画之后仍然是展开的', again, 'class="text note-md open"');

/* 点「收起」按钮：状态跟着变 */
const tx = { className: 'text note-md open', closest: () => card };
const ex = { textContent: '收起', style: {} };
const card = { getAttribute: () => oid };
P().expander(tx, ex)({ stopPropagation() {} });
eq('点收起之后 openSet 里没了', P().openOf(oid), false);
eq('点收起之后 class 回到 fold', tx.className, 'text note-md fold');
eq('点收起之后按钮写「展开」', ex.textContent, '展开');
const closed = P().cardHtml(S.items[1], backOf);
has('收起之后渲染成 fold', closed, 'class="text note-md fold"');
hasnt('收起之后按钮藏起来', closed, '>收起</div>');

console.log('\n' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
