/* t-widget —— 桌面小组件的静态一致性检查
   小组件这层跑不进 node（RemoteViews、AppWidgetManager 都是系统类），
   所以这里只守「最容易手滑又最难发现」的那几处：
   资源 id 两边对不上、布局文件没登记、manifest 少一个 receiver、
   receiver 名和 Java 内部类名错开一个字。这些错了都是装机后加组件才炸。 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', 'memo-android');
const R = p => path.join(ROOT, p);
let pass = 0, fail = 0;
function ok(c, m) { if (c) { pass++; } else { fail++; console.log('  ✗ ' + m); } }
function read(p) { return fs.readFileSync(R(p), 'utf8'); }
function has(p) { return fs.existsSync(R(p)); }

const KINDS = ['a', 'b', 'c'];
const layouts = {};
KINDS.forEach(k => {
  const p = 'res/layout/widget_' + k + '.xml';
  ok(has(p), '缺布局 ' + p);
  layouts[k] = has(p) ? read(p) : '';
});

// 1. 每个布局的根容器都必须叫 wRoot（Widgets 靠它挂点击）
KINDS.forEach(k => {
  ok(/android:id="@\+id\/wRoot"/.test(layouts[k]), 'widget_' + k + '.xml 根容器没有 @+id/wRoot');
});

// 2. Widgets.java 里引用的 R.layout / R.id 都要真实存在
const W = read('src/com/xiaoban/memo/Widgets.java');
const layoutRefs = (W.match(/R\.layout\.(\w+)/g) || []).map(s => s.split('.')[2]);
ok(layoutRefs.length === 3, 'Widgets.java 应该引用 3 个布局，实际 ' + layoutRefs.length);
layoutRefs.forEach(n => ok(has('res/layout/' + n + '.xml'), 'R.layout.' + n + ' 找不到对应文件'));

const idRefs = Array.from(new Set((W.match(/R\.id\.(\w+)/g) || []).map(s => s.split('.')[2])));
ok(idRefs.includes('wRoot'), 'Widgets.java 应该挂 wRoot 的点击');
const allLayoutText = KINDS.map(k => layouts[k]).join('\n');
idRefs.forEach(n => {
  ok(allLayoutText.indexOf('@+id/' + n) >= 0, 'R.id.' + n + ' 在任何布局里都找不到');
});

// 3. 每个静态 id 都只能出现在「该出现」的布局里（防止 B 的 id 写到 C 里还看不出来）
const expect = { wRoot: KINDS, waPic: ['a'], wbPic: ['b'], wbWhen: ['b'], wcPic: ['c'] };
Object.keys(expect).forEach(n => {
  KINDS.forEach(k => {
    const inIt = layouts[k].indexOf('@+id/' + n) >= 0;
    const want = expect[n].indexOf(k) >= 0;
    ok(inIt === want, 'id ' + n + ' 在 widget_' + k + '.xml 里的出现位置不对');
  });
});

// 4. info xml：initialLayout / previewLayout 指向的布局要存在
KINDS.forEach(k => {
  const p = 'res/xml/widget_' + k + '_info.xml';
  ok(has(p), '缺 ' + p);
  if (!has(p)) return;
  const t = read(p);
  (t.match(/@layout\/(\w+)/g) || []).forEach(m => {
    ok(has('res/layout/' + m.split('/')[1] + '.xml'), p + ' 指向了不存在的 ' + m);
  });
  ok(/android:minWidth=/.test(t) && /android:minHeight=/.test(t), p + ' 缺 minWidth/minHeight');
});

// 5. manifest：三个 receiver 的类名必须和 Java 里的内部类一字不差
const MF = read('AndroidManifest.xml');
['A', 'B', 'C'].forEach(n => {
  ok(MF.indexOf('com.xiaoban.memo.WidgetProvider$' + n) >= 0, 'manifest 缺 WidgetProvider$' + n);
  ok(read('src/com/xiaoban/memo/WidgetProvider.java').indexOf('class ' + n + ' extends WidgetProvider') >= 0,
    'WidgetProvider.java 里没有 class ' + n);
});
ok((MF.match(/android\.appwidget\.action\.APPWIDGET_UPDATE/g) || []).length === 3, 'APPWIDGET_UPDATE 应该注册 3 次');
ok((MF.match(/android\.appwidget\.provider/g) || []).length === 3, 'appwidget provider meta-data 应该 3 份');

// 6. Java 侧的约定：extra 名和 JS 侧读的是同一个
const MA = read('src/com/xiaoban/memo/MainActivity.java');
ok(/EXTRA_WIDGET = "xbWidget"/.test(MA), 'MainActivity 里 EXTRA_WIDGET 变了');
ok(/getIntExtra\(EXTRA_WIDGET, 0\) == 1/.test(MA), 'handleIntent 没读小组件 extra');
ok(/public boolean widgetHit\(\)/.test(MA), 'Bridge 缺 widgetHit()');
ok(/public void refreshWidgets\(\)/.test(MA), 'Bridge 缺 refreshWidgets()');

// 7. JS 侧：boot 里要检查一次，并且挂到 window 上给 onNewIntent 用
const INIT = read('assets/js/80-init.js');
ok(/checkWidget\(\);\s*\n\s*}/.test(INIT) || INIT.indexOf('checkWidget();') >= 0, 'boot() 里没调 checkWidget');
ok(INIT.indexOf('window.__checkWidget = checkWidget') >= 0, '没挂 window.__checkWidget');
ok(INIT.indexOf('XB.widgetHit()') >= 0, 'checkWidget 没读 XB.widgetHit()');
ok(INIT.indexOf('XB.refreshWidgets()') >= 0, '数据变化后没刷小组件');
ok(/sheet'\)\.className === 'on'/.test(INIT), 'checkWidget 应该避开正在编辑的编辑器');
ok(/function goHome\(\)/.test(INIT), '缺 goHome：从小组件进来要先收掉抽屉和面板');
ok(/goHome\(\);\s*\n\s*App\.Composer\.open/.test(INIT), 'checkWidget 里要先 goHome 再开编辑器');
ok(/querySelectorAll\('\.fv'\)/.test(INIT), 'goHome 应该按 .fv 约定收全屏面板（新面板不用再登记）');
ok(/App\.Drawer\.close\(\)/.test(INIT), 'goHome 要收抽屉');

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
