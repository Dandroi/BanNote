/* 30-list 虚拟列表（v3.41.0）
   覆盖：前缀和（估高兜底）/ 二分定位 / 窗口范围（顶部、中间、末尾、空库、越界）/
        窗口不会画满全库 / 切模式不炸 / 虚拟模式下 render 出的是「占位块 + 一小段卡」 */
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

App.Types.init();
App.Store.init();
const S = App.State;
const L = () => App.List._pure;
const now = Date.now();

/* ========== 1. 前缀和 ========== */
const ids = ['a', 'b', 'c', 'd'];
const sizes = { b: 300, d: 100 };
const p = L().prefixOf(ids, sizes, 176);
eq('前缀和长度 = 条数 + 1', p.length, 5);
eq('没量过的按估高算', p[1], 176);
eq('量到过的用真高', p[2], 176 + 300);
eq('累计到最后 = 总高', p[4], 176 + 300 + 176 + 100);
ok('前缀和单调不减', p.every((v, i) => i === 0 || v >= p[i - 1]));
eq('空库前缀和是 [0]', L().prefixOf([], {}, 176), [0]);

/* ========== 2. 二分 ========== */
eq('lowerBound 0 → 0', L().lowerBound(p, 0), 0);
eq('lowerBound 刚好在边界上 → 下一个', L().lowerBound(p, 176), 1);
eq('lowerBound 中间 → 落在那个块里', L().lowerBound(p, 200), 1);
eq('lowerBound 超总高 → 返回越界下标（调用方会夹住）', L().lowerBound(p, 99999), 4);

/* ========== 3. 窗口范围 ========== */
const VH = 800, OV = 700;
let r = L().rangeCalc(p, 0, VH, OV, 4);
eq('顶部：从第 0 条开始', r.from, 0);
eq('条数少于窗口时：全画', r.to, 4);

const big = [];
for (let i = 0; i < 3000; i++) big.push('n' + i);
const pb = L().prefixOf(big, {}, 176);
r = L().rangeCalc(pb, 0, VH, OV, 3000);
ok('3000 条时只画一小段（不是全库）', r.to - r.from < 40);
eq('3000 条顶部：从 0 开始', r.from, 0);
ok('顶部画得够高（视口 + 余量）', pb[r.to] >= VH + OV);

const mid = 176 * 1500;
r = L().rangeCalc(pb, mid, VH, OV, 3000);
ok('中间：窗口盖住了当前视口', pb[r.from] <= mid && pb[r.to] >= mid + VH);
ok('中间：上沿留了余量', pb[r.from] <= mid - OV + 176);
ok('中间：不会从 0 开始画', r.from > 1000);

r = L().rangeCalc(pb, pb[3000] - VH, VH, OV, 3000);
eq('到底：画到最后一��', r.to, 3000);
ok('到底：起点在合理范围', r.from > 2900);

r = L().rangeCalc(pb, 99999999, VH, OV, 3000);
ok('滚过头：夹回最后一屏', r.to === 3000 && r.from > 2900);

r = L().rangeCalc(pb, -50, VH, OV, 3000);
eq('负数滚动位置：当 0 处理', r.from, 0);

r = L().rangeCalc([0], 0, VH, OV, 0);
eq('空库：窗口是空的', r, { from: 0, to: 0 });

/* 高度全一样的理想情况：窗口条数应该 ≈ (视口 + 上下余量) / 单卡高 */
r = L().rangeCalc(pb, 176 * 1000, VH, OV, 3000);
const span = (VH + 2 * OV) / 176;
ok('窗口条数接近理论值（±2）', Math.abs((r.to - r.from) - span) <= 2);

/* 有超高卡片时：窗口不能算法算出负数或者越界 */
const tall = { n100: 4000 };
const pt = L().prefixOf(big, tall, 176);
r = L().rangeCalc(pt, pt[99], VH, OV, 3000);
ok('超高卡片：from/to 都不越界', r.from >= 0 && r.to <= 3000 && r.to > r.from);

/* ========== 4. 虚拟模式下 render 出的是「占位块 + 一小段卡」 ========== */
S.items = [];
for (let i = 0; i < 300; i++) {
  S.items.push({ id: 'v' + i, ts: now - i * 1000, mt: now, type: '想法',
    text: '虚拟列表里的第 ' + i + ' 条', tags: [], imgs: [], audios: [], links: [] });
}
App.List.init();
App.List.render();
let html = els.list.innerHTML;
has('有上占位块', html, 'class="vspace"');
has('有下占位块', html, 'class="vspace"');
has('画了卡片', html, 'class="card"');
ok('没把 300 条全画出来', (html.match(/class="card/g) || []).length < 60);
ok('卡片数至少一张', (html.match(/class="card/g) || []).length >= 1);

/* ========== 5. 切模式不炸，full 模式画全量 ========== */
let threw = null;
try { App.List.mode('full'); } catch (e) { threw = e; }
eq('切到 full 不抛异常', threw, null);
ok('full 模式把 300 条都画了', (els.list.innerHTML.match(/class="card/g) || []).length === 300);

threw = null;
try { App.List.mode('virtual'); } catch (e) { threw = e; }
eq('切回 virtual 不抛异常', threw, null);
ok('切回后只画一小段', (els.list.innerHTML.match(/class="card/g) || []).length < 60);

/* ========== 6. 虚拟模式下 patch / reflow 也不炸 ========== */
threw = null;
try { App.List.patch(['v1']); App.List.reflow(); } catch (e) { threw = e; }
eq('patch / reflow 在虚拟模式下不抛异常', threw, null);

console.log('\n' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
