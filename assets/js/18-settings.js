/* BanNote · 18-settings —— 设置
   这里只管「入口聚合 + 关于信息」，不碰笔记数据本身。
   条目动作一律调对应模块的公开接口；以后加导入/导出，就在这层里加 data 分组。
   面板定位交给 showPanel/hidePanel，不开自己的 CSS class 开关。 */
(function(App){
  'use strict';
  var S = App.State;
  var $ = App.$, toast = App.toast;
  var showPanel = App.showPanel, hidePanel = App.hidePanel;

  function fill(){
    var p = App.Profile.get();
    $('stName').textContent = p.name || '未填写';
    if ($('stTypes')) {
      var n = App.Types.list().length;
      $('stTypes').textContent = n + ' 个 · 默认「' + App.Types.def() + '」';
    }
    if ($('stPrompts') && App.Prompts) {
      $('stPrompts').textContent = App.Prompts.list().length + ' 个';
    }

    var imgs = 0, audios = 0;
    S.items.forEach(function(it){
      imgs += (it.imgs || []).length;
      audios += (it.audios || []).length;
    });
    var s = S.items.length + ' 条笔记';
    if (imgs) s += ' · ' + imgs + ' 图';
    if (audios) s += ' · ' + audios + ' 段语音';
    $('stData').textContent = s;

    if ($('stTheme') && App.Theme) $('stTheme').textContent = App.Theme.name();
    if ($('stBg') && App.Bg) $('stBg').textContent = App.Bg.get().img ? '已设置' : '没设置';

    $('stDir').textContent = S.baseDir || '';
    var v = '';
    try { v = XB.ver(); } catch(e) { v = ''; }
    $('stVer').textContent = v || '—';
  }

  /* 从设置点进子页时把设置藏起来，但记一笔：子页关掉要回到设置，别直接掉回主页 */
  var backTo = false;

  function open(){
    backTo = false;
    fill();
    showPanel('settingsview');
    App.Drawer.close();
  }

  function close(){ hidePanel('settingsview'); backTo = false; }

  /** 子面板关掉时叫一声；只有「从设置进来的」才把设置重新顶出来 */
  function back(){
    if (!backTo) return false;
    open();
    return true;
  }

  function go(k){
    if (k === 'profile') { App.Profile.open(); return; }  // 叠在设置上面，关掉回设置
    if (k === 'theme') { App.Theme.open(); return; }
    if (k === 'bg') { App.Bg.open(); return; }
    if (k === 'types') { App.TypesView.open(); return; }
    if (k === 'import') { App.Port.importBackup(); return; } // 进度直接写设置页里的 #portOut
    if (k === 'export') { App.Port.exportZip(); return; }
    backTo = true;
    hidePanel('settingsview');
    if (k === 'prompts') { App.NoteAI.openManage(); return; }
    if (k === 'ai') App.AI.open();
    else if (k === 'ins') App.Insight.open();
    else if (k === 'mg') App.Manage.open();
  }

  function init(){
    $('stClose').onclick = close;
    $('settingsview').addEventListener('click', function(ev){
      var el = ev.target.closest ? ev.target.closest('.srow') : null;
      if (!el) return;
      var k = el.getAttribute('data-go');
      if (k) go(k);
    });
  }

  App.Settings = { init: init, open: open, close: close, refresh: fill, back: back,
    _go: go, _backTo: function(){ return backTo; } };
})(window.App = window.App || {});
