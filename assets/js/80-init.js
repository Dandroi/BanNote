/* BanNote · 80-init —— 装配层
   只做三件事：按顺序 init 各模块、绑全局手势与系统回调、启动。
   任何具体功能都不要写在这里。 */
(function(App){
  'use strict';
  var $ = App.$;

  function boot(){
    /* 状态栏高度：WebView 的 env() 有时是 0，用 Java 量的兜底 */
    try {
      var h = XB.statusBarH ? XB.statusBarH() : 0;
      var dpr = window.devicePixelRatio || 1;
      if (h > 0) document.documentElement.style.setProperty('--sbh-ph', (h / dpr).toFixed(1) + 'px');
    } catch(e) {}

    App.Types.init();       // 分类要在读笔记之前就位（新笔记的默认分类靠它）
    App.Store.init();
    App.Theme.init();       // 主题要在第一次渲染之前套上，不然先闪一下黑
    App.Bg.init();
    App.Profile.init();
    App.Prompts.init();
    App.Gloss.init();       // 概念索引要在第一次 render 之前就位（划线靠它）
    App.Settings.init();
    App.TypesView.init();
    App.Menu.init();
    App.Multi.init();
    App.List.init();
    App.Composer.init();
    App.Ref.init();
    App.WriteAI.init();
    App.Audio.init();
    App.Share.init();
    App.AI.init();
    App.Insight.init();
    App.Chat.init();
    App.Manage.init();
    App.ChatUI.init();     // 「问」的对话面板（悬浮球优先开它）
    App.Settle.init();
    App.Feed.init();
    App.NoteAI.init();
    App.Article.init();
    App.Link.init();
    App.Rel.init();
    $('askNo').onclick = App.closeAsk;
    $('askYes').onclick = App.askValue;
    $('askInput').onkeydown = function(ev){ if (ev.key === 'Enter') { ev.preventDefault(); App.askValue(); } };
    App.Drawer.init();
    App.Gloss.initUI();     // 点划线、浮卡的两个按钮
    App.SelAct.init();      // 选中文字弹小菜单

    /* 数据一变就通知列表：带变更集就只补那几张卡，不带就整表重画 */
    App.Store.onChange(function(ch){ App.List.onStoreChange(ch); touchWidgets(); });
    App.List.render();
    App.Store.flushIndex();   // 只有脏了才写；启动时通常是干净的，不再每次开 App 写一遍索引
    checkShared();
    checkWidget();
    checkAct();
  }

  /* ---------- 桌面小组件 ---------- */
  /* 点小组件进来：先回到主界面，再开编辑器。
     不清的话，他上次停在抽屉/设置/某个详情页，进来还停在那儿。
     正在写字或正在录音就原地不动——他的内容比入口重要。 */
  var OVERLAYS = ['citepop', 'napick', 'wpick', 'wres', 'askbox', 'notepop',
    'tagmenu', 'tagask', 'aiview', 'shareview', 'confirm', 'plusmenu',
    'viewer', 'peek', 'menu', 'refpick', 'searchwrap', 'typop', 'fsave'];

  function goHome(){
    if ($('sheet').className === 'on') return;
    try { if (App.Audio.isRecording()) return; } catch(e){}

    OVERLAYS.forEach(function(id){
      var el = $(id);
      if (el) el.className = '';
    });

    /* 全屏子页都带 .fv（这是项目既有约定），扫一遍全收，
       以后新加面板不用再回来登记一次 */
    var fvs = document.querySelectorAll('.fv');
    for (var i = 0; i < fvs.length; i++) App.closePanelNow(fvs[i]);   /* 一次全收，不播退场 */

    if ($('drawer').className === 'on') App.Drawer.close();
    if (App.Multi && App.Multi.on()) App.Multi.exit();
  }

  function checkWidget(){
    try {
      if (!XB.widgetHit()) return;
      if ($('sheet').className === 'on') return;
      goHome();
      App.Composer.open(null);
    } catch(e){}
  }

  /* ---------- 长按图标的快捷方式 ---------- */
  /* new 文字记录 / voice 语音记录 / search 内容搜索 / random 随机漫游。
     规则和小组件一样：先回家；正在写字或录音就不打扰。 */
  function checkAct(){
    try {
      var a = XB.actHit();
      if (!a) return;
      if ($('sheet').className === 'on') return;
      if (App.Audio.isRecording()) return;
      goHome();
      if (a === 'new') App.Composer.open(null);
      else if (a === 'voice') App.Audio.start();
      else if (a === 'search') App.List.searchOpen();
      else if (a === 'random') App.Drawer.random();
    } catch(e){}
  }

  /* 数据变了让桌面上的小组件跟着变；连着改好几条只刷最后一次。 */
  var wtimer = 0;
  function touchWidgets(){
    if (wtimer) clearTimeout(wtimer);
    wtimer = setTimeout(function(){
      wtimer = 0;
      try { XB.refreshWidgets(); } catch(e){}
    }, 800);
  }

  /* ---------- 系统回调 ---------- */
  function checkShared(){
    try {
      var sh = XB.shared();
      if (!sh) return;
      var text = String(sh).replace(/\s+$/, '');
      if (!text) return;
      var inbox = App.Types.inbox();
      if (!inbox) { App.Composer.addPrefill(sh); return; }

      var it = { id: App.uid(), ts: Date.now(), mt: Date.now(), type: inbox,
        text: text, tags: [], imgs: [], audios: [], links: App.extractLinks(text), pin: false };
      App.Store.add(it);
      App.toastAct('已存进「' + inbox + '」', '补一句', function(){
        var cur = App.Store.get(it.id);
        if (cur) App.Composer.open(cur);
      });

      /* 只发来个链接、连标题都没有的（微信公众号就这样）→ 自己去抓一次网页标题 */
      var bare = bareUrl(text);
      if (bare) fetchTitle(it.id, bare, text);
      /* 有链接就把正文也读下来，AI 处理时能依据原文 */
      if (App.Article) App.Article.fetch(it.id);
    } catch(e) {}
  }

  /* 去掉链接和空白标点之后什么都不剩，就当它只有一条链接 */
  function bareUrl(text){
    var urls = App.extractLinks(text);
    if (!urls.length) return '';
    var rest = String(text).replace(/https?:\/\/[^\s<>"'）)】]+/g, '')
      .replace(/[\s，。、！？；：…·—～“”‘’"'()（）【】\[\]<>《》,.!?;:'"-]/g, '');
    /* extractLinks 不认中文标点，句末的「。」「！」会跟着进 URL，抓标题就失败了 */
    return rest.length === 0 ? urls[0].replace(/[。，、！？；：…·—～“”‘’"'.,!?;:]+$/, '') : '';
  }

  /* 抓标题：抓到了把「【标题】+链接」写回正文；他已经改过、或者正在编辑就不动 */
  var titleWait = {};
  function fetchTitle(id, url, original){
    titleWait[id] = { url: url, original: original };
    try { XB.fetchTitle(id, url); } catch(e) { delete titleWait[id]; }
  }
  window.__onTitle = function(id, title){
    var w = titleWait[id];
    if (!w) return;
    delete titleWait[id];
    title = String(title || '').replace(/\s+/g, ' ').trim();
    if (!title) return;
    if (['微信公众平台', '微信', '哔哩哔哩', '抖音', '小红书', '登录'].indexOf(title) >= 0) return;
    var it = App.Store.get(id);
    if (!it) return;
    if (it.text !== w.original) return;                  // 中间他补过一句了
    if ($('sheet').className === 'on') return;           // 正在编辑，别抢
    App.Store.update(id, { text: '【' + title + '】\n' + w.url });
  };
  window.__onImg = function(rel){ App.Composer.onImg(rel); };
  window.__micResult = function(ok){ App.Audio.micResult(ok); };
  window.__reload = function(){
    // 小斑在外面改了数据，回到前台就重新读一遍（正在编辑时不打断）
    if ($('sheet').className === 'on') return;
    App.Store.init();
    App.Profile.reload();
    App.Drawer.reloadMeta();
    App.List.render();
    if ($('drawer').className === 'on') App.Drawer.render();
  };
  window.__checkShared = checkShared;
  window.__checkWidget = checkWidget;
  window.__checkAct = checkAct;
  App.bareUrl = bareUrl;
  /* 正文里的链接点一下就在外面打开：知乎、小红书这类抓不到正文的，至少能去看原文。
     用 capture 抢在 WebView 自己导航前面（href="#" 会在页内跳，体验很糟）。 */
  document.addEventListener('click', function(ev){
    var a = ev.target && ev.target.closest ? ev.target.closest('a') : null;
    if (!a) return;
    if (a.onclick) return;   // 元素自己已经处理了（正文里的链接都走这条）
    var u = a.getAttribute('data-u') || a.getAttribute('href') || '';
    if (!/^https?:\/\//i.test(u)) return;
    ev.preventDefault();
    try { XB.openUrl(u); }
    catch(e) { try { XB.copy(u); App.toast('链接已复制'); } catch(e2) {} }
  }, true);

  window.__handleBack = function(){
    /* 顺序按层级从高到低来：先关盖在最上面的那一层（z-index 见 app.css） */
    if ($('askbox').className === 'on') { App.closeAsk(); return true; }                         // 90 通用输入弹层
    if ($('shareview').className === 'on') { $('shareview').className = ''; return true; }      // 88 分享长图
    if ($('fsave').className === 'on') { $('fsave').className = ''; return true; }              // 86 存成笔记
    if ($('napick').className === 'on') { App.NoteAI._closePick(); return true; }               // 84 选处理方法
    if ($('notepop').className === 'on') { App.Link.close(); return true; }                     // 83 笔记预览
    if ($('citepop').className === 'on') { $('citepop').className = ''; return true; }          // 82 引用角标
    if ($('wpick').className === 'on') { App.WriteAI._closePick(); return true; }
    if ($('wres').className === 'on') { App.WriteAI.close(); return true; }
    if (App.isOpen('pmedit')) { App.NoteAI._closeEdit(); return true; }
    if (App.isOpen('pmview')) {
      App.hidePanel('pmview');
      if (App.isOpen('settingsview')) App.Settings.back();
      return true;
    }
    if ($('tkHist').className.indexOf('on') >= 0) { App.ChatUI.histClose(); return true; }        // 对话面板里的「以前的对话」
    if (App.isOpen('talkview')) { App.ChatUI.close(); return true; }                             // 78 对话面板（在 79/80 之下）
    if (App.isOpen('naiview')) { App.NoteAI.close(); return true; }
    if (App.isOpen('artview')) { App.Article.close(); return true; }
    if (App.isOpen('mgview')) {
      App.Manage.close();
      if (App.isOpen('settingsview')) App.Settings.back();
      return true;
    }
    if ($('askbox').className === 'on') { App.closeAsk(); return true; }
    if ($('tagmenu').className === 'on') { App.Drawer._tag.closeMenu(); return true; }
    if ($('tagask').className === 'on') { App.Drawer._tag.closeAsk(); return true; }
    if (App.isOpen('bgview')) { App.Bg.close(); return true; }
    if (App.isOpen('themeview')) { App.Theme.close(); return true; }
    if (App.isOpen('profileview')) { App.hidePanel('profileview'); return true; }
    if (App.isOpen('typeedit')) { App.TypesView.close(); return true; }
    if (App.isOpen('typeview')) { App.TypesView.close(); return true; }
    if (App.isOpen('frec')) { App.hidePanel('frec'); return true; }
    if (App.isOpen('feedread')) { App.hidePanel('feedread'); return true; }
    if (App.isOpen('feedsrc')) { App.hidePanel('feedsrc'); return true; }
    if (App.isOpen('feedview')) { App.hidePanel('feedview'); App.Settings.back(); return true; }
    if (App.isOpen('chatview')) { App.Chat.close(); return true; }
    if (App.isOpen('settingsview')) { App.hidePanel('settingsview'); return true; }
    if (App.isOpen('inshist')) { App.hidePanel('inshist'); return true; }
    if (App.isOpen('insedit')) { App.hidePanel('insedit'); return true; }
    if (App.isOpen('insresult')) { App.hidePanel('insresult'); return true; }
    if (App.isOpen('insrun')) { App.hidePanel('insrun'); return true; }
    if (App.Settle && App.Settle.back()) return true;
    if (App.isOpen('insview')) { App.hidePanel('insview'); App.Settings.back(); return true; }
    if ($('aiview').className === 'on') { App.AI.close(); App.Settings.back(); return true; }
    if ($('confirm').className === 'on') { $('confirm').className = ''; return true; }
    if (App.Audio.isRecording()) { $('confirm').className = 'on'; return true; }
    if ($('plusmenu').className === 'on') { $('plusmenu').className = ''; return true; }
    if ($('viewer').className === 'on') { App.Viewer.close(); return true; }
    if ($('peek').className === 'on') { $('peek').className = ''; return true; }
    if ($('msconfirm').className === 'on') { $('msconfirm').className = ''; return true; }
    if ($('mstype').className === 'on') { App.Multi.closeType(); return true; }
    if ($('mstag').className === 'on') { App.Multi.closeTag(); return true; }
    if ($('drawer').className === 'on') { App.Drawer.close(); return true; }
    if ($('menu').className === 'on') { App.Menu.close(); return true; }
    if ($('refpick').className === 'on') { App.Ref.close(); return true; }
    if ($('sheet').className === 'on') { App.Composer.close(); return true; }
    if ($('searchwrap').className === 'on') { $('searchBtn').onclick(); return true; }
    if (App.Multi && App.Multi.on()) { App.Multi.exit(); return true; }
    return false;
  };

  /* 主界面 = 没有任何面板/弹窗开着（编辑器、菜单、看图、分享、弹窗都算） */
  function mainOnly(){
    if (App.Multi && App.Multi.on()) return false;   // 多选中不拉抽屉
    if (App.panelOpen()) return false;
    var ids = ['sheet','menu','peek','viewer','shareview','plusmenu','notepop','citepop','confirm','askbox','tagmenu','tagask','napick','wpick'];
    for (var i = 0; i < ids.length; i++) {
      var el = $(ids[i]);
      if (el && el.className === 'on') return false;
    }
    return true;
  }

  /* ---------- 滑动手势：右滑拉出抽屉，左滑推回 ---------- */
  (function(){
    var sx = 0, sy = 0, st = 0, tracking = false, skip = false;
    /* 只拦横向滚动的控件（横滑列表不该被当成抽屉手势）；
       dscroll 只在抽屉没开时才拦——抽屉开着一律允许左滑推回，不然手指落在面板里就滑不动 */
    function inScroller(el, includeDscroll){
      while (el && el.nodeType === 1) {
        var cls = el.className;
        if (typeof cls === 'string' &&
            (cls.indexOf('row') >= 0 || cls.indexOf('aichips') >= 0 || cls.indexOf('aimodels') >= 0 ||
             cls.indexOf('thumbs') >= 0 || cls.indexOf('rwave') >= 0 || cls.indexOf('dscroll') >= 0)) {
          if (includeDscroll || cls.indexOf('dscroll') < 0) return true;
        }
        el = el.parentNode;
      }
      return false;
    }
    document.addEventListener('touchstart', function(e){
      if (e.touches.length !== 1) { tracking = false; return; }
      var t = e.touches[0];
      var tag = (e.target.tagName || '').toUpperCase();
      var drawerOpen = $('drawer').className === 'on';
      /* 抽屉开着：只拦横向控件，dscroll 不拦（左滑 = 推回） */
      skip = (tag === 'TEXTAREA' || tag === 'INPUT' || inScroller(e.target, !drawerOpen));
      sx = t.clientX; sy = t.clientY; st = Date.now(); tracking = true;
    }, {passive:true});
    document.addEventListener('touchend', function(e){
      if (!tracking) return;
      tracking = false;
      if (skip) return;
      var drawerOpen = $('drawer').className === 'on';
      if (!drawerOpen && !mainOnly()) return;   // 只有主界面能拉抽屉
      if (drawerOpen && App.panelOpen()) return;
      var t = e.changedTouches[0];
      var dx = t.clientX - sx, dy = t.clientY - sy;
      if (Date.now() - st > 900) return;
      if (Math.abs(dx) < 60) return;
      if (Math.abs(dx) < Math.abs(dy) * 1.5) return;
      if (!drawerOpen && dx > 0) App.Drawer.open();
      else if (drawerOpen && dx < 0) App.Drawer.close();
    }, {passive:true});
  })();

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window.App = window.App || {});
