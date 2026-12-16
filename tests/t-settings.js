/* 18-settings 测试：从设置点进子页，关掉要回到设置（不是直接掉回主页） */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';
const els = {};
function mkEl(id) {
  const el = { id, style: {}, className: '', value: '', textContent: '', innerHTML: '', children: [],
    _attrs: {}, _click: null,
    setAttribute(k, v) { el._attrs[k] = String(v); }, getAttribute(k) { return el._attrs[k] || ''; },
    addEventListener() {}, appendChild(c) { el.children.push(c); },
    querySelector() { return mkEl('q'); }, querySelectorAll() { return []; } };
  return el;
}
global.window = global;
global.document = { readyState: 'loading', getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelectorAll() { return []; }, addEventListener() {}, createElement() { return mkEl('c'); } };
const FILES = {};
global.XB = { load() { return ''; }, save() {}, rewrite() {}, writeIndex() {}, readText() { return ''; },
  writeText() {}, dirPath() { return '/x'; }, copy() {}, shared() { return null; }, ver() { return '3.14.0'; },
  pickZip() {}, pickExport() {}, readRel() { return ''; }, listFiles() { return '[]'; },
  moveFiles() { return 0; }, clearDir() {} };
['09-index', '10-core','12-tags','14-types','15-store','16-profile','17-typesui','18-settings']
  .forEach(f => eval(fs.readFileSync(BASE + f + '.js', 'utf8')));

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}

App.Types.init();
App.Store.init();
App.Prompts = { list: function(){ return []; } };

let opened = '';
App.AI = { open() { opened = 'ai'; }, close() {} };
App.Insight = { open() { opened = 'ins'; } };
App.Manage = { open() { opened = 'mg'; }, close() {} };
App.NoteAI = { openManage() { opened = 'prompts'; } };
App.Profile = { open() { opened = 'profile'; }, get() { return { name: '航航' }; } };
App.TypesView = { open() { opened = 'types'; } };
App.Port = { importBackup() { opened = 'import'; }, exportZip() { opened = 'export'; } };
App.Drawer = { close() {} };
App.Settings.init();

const sv = document.getElementById('settingsview');
const shown = () => App.isOpen('settingsview');   // v3.30.0：退场期间逻辑上已关

// ---- 1. 打开设置 ----
App.Settings.open();
eq('设置打开了', shown(), true);
eq('刚打开时没有待返回', App.Settings._backTo(), false);

// ---- 2. 从设置进 AI 管理，关掉回设置 ----
App.Settings.open();
App.Settings._go('mg');
eq('子页打开了', opened, 'mg');
eq('设置先藏起来', shown(), false);
eq('记住了从设置来的', App.Settings._backTo(), true);
eq('关子页时回到设置', App.Settings.back(), true);
eq('设置又出来了', shown(), true);
eq('回来之后标记清掉', App.Settings._backTo(), false);
eq('再叫一次不再重复顶', App.Settings.back(), false);

// ---- 3. 每个入口都要能回设置 ----
['ai', 'ins', 'prompts'].forEach(function (k) {
  App.Settings.open();
  App.Settings._go(k);
  eq(k + ' 子页打开了', opened, k);
  eq(k + ' 关掉回设置', App.Settings.back(), true);
  eq(k + ' 设置可见', shown(), true);
});

// ---- 4. 不是从设置进来的，就不该乱弹设置 ----
App.Settings.open();
App.Settings.close();
eq('手动关掉设置', shown(), false);
eq('关设置后标记清空', App.Settings._backTo(), false);
eq('从抽屉直接开管理，关掉不弹设置', App.Settings.back(), false);
eq('设置还是藏着的', shown(), false);

// ---- 5. 别的入口（资料 / 分类 / 导入导出）不藏设置 ----
App.Settings.open();
App.Settings._go('profile');
eq('资料页是叠在上面的', shown(), true);
eq('资料不算「离开设置」', App.Settings._backTo(), false);
App.Settings.open();
App.Settings._go('import');
eq('导入不藏设置', shown(), true);
eq('导入不算「离开设置」', App.Settings._backTo(), false);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
