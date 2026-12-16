/* 35-composer 测试：编辑器底栏（分类 chip / 标签显隐 / 保存关闭） */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';
const els = {};
function mkEl(id) {
  return { id, style: {}, className: '', value: '', textContent: '', innerHTML: '', children: [],
    _attrs: {}, setAttribute(k, v) { this._attrs[k] = String(v); }, getAttribute(k) { return this._attrs[k] || ''; },
    addEventListener() {}, appendChild() {}, focus() {}, blur() {},
    querySelector() { return this._q || (this._q = mkEl('q')); }, querySelectorAll() { return []; },
    set onclick(v) { this._click = v; }, get onclick() { return this._click || null; },
    set oninput(v) { this._input = v; }, get oninput() { return this._input || null; },
    set onblur(v) { this._blur = v; }, get onblur() { return this._blur || null; },
    set onkeydown(v) { this._key = v; }, get onkeydown() { return this._key || null; } };
}
global.window = global;
global.document = { readyState: 'loading', getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelectorAll() { return []; }, querySelector() { return null; }, addEventListener() {}, createElement() { return mkEl('c'); } };
const FILES = {};
global.XB = { load() { return FILES['memo.jsonl'] || ''; }, save() {}, rewrite(s) { FILES['memo.jsonl'] = s; },
  writeIndex() {}, readText(n) { return FILES[n] || ''; }, writeText(n, t) { FILES[n] = t; },
  readRel() { return ''; }, writeRel() {}, dirPath() { return '/fake'; }, copy() {}, shared() { return null; },
  fetchTitle() {}, fetchArticle() {}, ver() { return 'x'; }, pickZip() {}, pickExport() {}, listFiles() { return '[]'; },
  moveFiles() { return 0; }, clearDir() {}, pickImage() {}, takePhoto() {}, hasMic() { return true; },
  askMic() {}, delFile() {} };
['09-index', '10-core','12-tags','14-types','15-store','16-profile','17-typesui','18-settings','19-port','25-draw','27-link','28-md',
 '30-list','32-note-actions','34-draft','35-composer','36-writeai','40-audio','43-prompts','45-share','46-noteai','47-article','50-ai',
 '60-insight','62-chat','62-manage-scope','63-manage-plan','64-manage-apply','65-manage','70-drawer','80-init']
  .forEach(f => eval(fs.readFileSync(BASE + f + '.js', 'utf8')));

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}
function has(name, s, sub) { eq(name, String(s).indexOf(sub) >= 0, true); }
function hasnt(name, s, sub) { eq(name, String(s).indexOf(sub) < 0, true); }

App.Types.init();
App.Store.init();
App.Composer.init();

/* ---------- 打开 ---------- */
App.Composer.open(null);
eq('打开后 sheet 是 on', els.sheet.className, 'on');
eq('默认分类是「想法」', App.Composer._draft().type, '想法');
has('底栏 chip 显示分类名', els.typePick.innerHTML, '想法');
has('chip 带分类色点', els.typePick.innerHTML, 'class="dot"');
eq('没标签时标签条收起', els.tagarea.className, '');
eq('没标签时推荐条也藏起来', els.tagsug.style.display, 'none');

/* ---------- 点 # 展开标签 ---------- */
els.toolTag.onclick();
eq('点 # 后标签条展开', els.tagarea.className, 'on');
eq('推荐条跟着出现', els.tagsug.style.display, 'flex');
has('标签框里有输入位', els.tagchips.innerHTML, 'tagin');

els.tagin.value = '测试/子层';
els.tagin.onkeydown({ key: 'Enter', preventDefault: function(){} });
eq('标签进了 draft', App.Composer._draft().tags.join(','), '测试/子层');
has('标签 chip 上屏', els.tagchips.innerHTML, '测试');
eq('加完还是展开状态', els.tagarea.className, 'on');

/* ---------- 分类浮层 ---------- */
els.typePick.onclick();
eq('点分类 chip 弹浮层', els.typop.className, 'on');
has('浮层列出分类', els.tyPopList.innerHTML, '收件箱');
has('当前分类有勾', els.tyPopList.innerHTML, 'class="ck"');
has('浮层底部有管理入口', els.tyPopList.innerHTML, '管理分类');

/* ---------- 关闭 ---------- */
els.sheetClose.onclick();
eq('点 ✕ 关闭', els.sheet.className, '');
eq('关闭时浮层一起收', els.typop.className, '');

/* ---------- 再开一条，不残留 ---------- */
App.Composer.open(null);
eq('新笔记标签是空的', App.Composer._draft().tags.length, 0);
eq('打开时标签条收起', els.tagarea.className, '');
els.ta.value = '一条测试';
els.okBtn.onclick();
eq('存进 Store', App.Store.all().length, 1);
eq('存完自动关掉', els.sheet.className, '');
eq('存进去的内容对', App.Store.all()[0].text, '一条测试');

/* ---------- 底栏 AI 按钮（麦克风已拆掉，✦ 挪到右侧贴近发送） ---------- */
App.WriteAI.init();
App.Composer.open(null);
els.aiBtn.onclick();
eq('点 ✦ 打开帮写小条', els.wpick.className, 'on');
has('小条写着改整篇', els.wpickNote.textContent, '改整篇');
els.aiBtn.onclick();
eq('再点一下收起', els.wpick.className, '');

/* ---------- 图片按钮：拍照 / 从相册选 ---------- */
App.Composer.open(null);
els.addImg.onclick({ stopPropagation: function(){} });
eq('点图片按钮弹出拍照/相册', els.plusmenu.className, 'on');
els.addImg.onclick({ stopPropagation: function(){} });
eq('再点收起', els.plusmenu.className, '');

let shot = false;
XB.takePhoto = function(){ shot = true; };
els.addImg.onclick({ stopPropagation: function(){} });
els.plusmenu.onclick({ target: { closest: function(){ return { getAttribute: function(){ return 'camera'; } }; } },
  stopPropagation: function(){} });
eq('点「拍照」会开相机', shot, true);
eq('点完菜单收起', els.plusmenu.className, '');
App.Composer.onImg('img/a.jpg');
eq('拍完塞进当前草稿', App.Composer._draft().imgs.length, 1);
eq('编辑器没被关掉（正文保住了）', els.sheet.className, 'on');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
