/* BanNote · 32-note-actions —— 卡片菜单 + 看图
   纯 UI 组件：自己不开数据、不落盘，改数据一律叫 Store。 */
(function(App){
  'use strict';
  var S = App.State;
  var $ = App.$, esc = App.esc, toast = App.toast, fmtDate = App.fmtDate, wordCount = App.wordCount;
  function openViewer(src){
    var v = $('viewer');
    $('viewerImg').setAttribute('src', src);
    v.className = 'on';
  }

  function closeViewer(){
    $('viewer').className = '';
    $('viewerImg').setAttribute('src', '');
  }

  /* 菜单顶上的三个常用：复制全文 / 分享成长图 / 编辑 */
  var ICON = {
    copy: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="2.5" width="10" height="10" rx="2"/><path d="M6 6h11v11H6z"/></svg>',
    share: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3v10M6.8 6.2L10 3l3.2 3.2"/><path d="M3.5 12.5v4.5h13v-4.5"/></svg>',
    edit: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 17.5l.8-3.8L13 4l3 3L6.3 16.7z"/><path d="M2.5 17.5h4"/></svg>'
  };

  function copyAll(it){
    XB.copy(it.text + ((it.tags && it.tags.length) ? '\n' + it.tags.map(function(t){ return '#' + t; }).join(' ') : ''));
  }

  function openMenu(id){
    var it = S.items.filter(function(x){ return x.id === id; })[0];
    if (!it) return;
    var box = $('menuBox');
    box.innerHTML = '';

    /* 头：左边字数 + 两个时间，右边三个常用图标 */
    var head = document.createElement('div');
    head.className = 'mhead';
    head.innerHTML = '<div class="mmeta">' +
      '<div class="m1">' + wordCount(it.text) + ' 字 · ' + esc(it.type) + '</div>' +
      '<div class="m2">创建 ' + fmtDate(it.ts) + '</div>' +
      '<div class="m2">修改 ' + fmtDate(it.mt || it.ts) + '</div></div>';
    var quick = document.createElement('div');
    quick.className = 'mquick';
    function qbtn(key, label, fn){
      var d = document.createElement('div');
      d.className = 'mq';
      d.innerHTML = ICON[key] + '<span>' + label + '</span>';
      d.onclick = function(){ closeMenu(); fn(); };
      quick.appendChild(d);
    }
    qbtn('copy', '复制', function(){ copyAll(it); toast('复制了全文'); });
    qbtn('share', '分享', function(){ App.Share.note(it); });
    qbtn('edit', '编辑', function(){ App.Composer.open(it); });
    head.appendChild(quick);
    box.appendChild(head);

    function add(label, cls, fn){
      var d = document.createElement('div');
      d.className = 'it' + (cls ? ' ' + cls : '');
      d.textContent = label;
      d.onclick = function(){ closeMenu(); fn(); };
      box.appendChild(d);
    }
    add('AI 处理', '', function(){ App.NoteAI.pick(it.id); });
    /* 问这条（v3.49.0）：把这条笔记当上下文打开对话面板，只回答、不动笔记 */
    add('问这条', '', function(){
      var t = (it.text || '').replace(/\s+/g, ' ').trim().slice(0, 20);
      try { App.ChatUI.open({ ctx: { k: 'note', id: it.id, t: t } }); }
      catch(e) { toast('打不开：' + e); }
    });
    add('上下文与关联', '', function(){ App.Link.open(it.id); });
    if (it.links && it.links.length) {
      var am = it.art || {};
      var alabel = am.st === 'ok' ? '看链接正文（' + am.c + ' 字）'
        : (am.st === 'fail' ? '重抓链接正文' : (am.st === 'run' ? '正在读正文…' : '读链接正文'));
      add(alabel, '', function(){
        if (am.st !== 'ok' && am.st !== 'short') App.Article.fetch(it.id, true);
        App.Article.show(it.id);
      });
    }
    add(it.pin ? '取消钉住' : '钉到最上面', '', function(){
      App.Store.pin(id);
    });
    add('复制双链链接', '', function(){
      XB.copy(App.Link.token(it));
      toast('复制了 · 粘到别的笔记里就是双链');
    });
    add('多选', '', function(){ App.Multi.start(id); });
    add('删掉', 'danger', function(){
      App.Store.remove(id); toast('删了');
    });
    $('menu').className = 'on';
  }

  function closeMenu(){ $('menu').className = ''; }

  function init(){
    $('menu').querySelector('.mask').onclick = closeMenu;
    $('viewer').onclick = closeViewer;
  }
  App.Menu = { init: init, open: openMenu, close: closeMenu };
  App.Viewer = { init: init, open: openViewer, close: closeViewer };
})(window.App = window.App || {});
