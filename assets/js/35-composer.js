/* BanNote · 35-composer —— 编辑器：类型、标签、图片、提交流
   草稿 draft 只活在这个模块里；提交时交给 Store。 */
(function(App){
  'use strict';
  var S = App.State;
  var $ = App.$, esc = App.esc, pad = App.pad, uid = App.uid, toast = App.toast;
  var tagPath = App.Tags.path, tagHtml = App.Tags.html, tagList = App.Tags.list;

  var editing = null;
  var draft = {type:'', tags:[], imgs:[], audios:[]};
  var pendingImgForNew = false;
  var tagOpen = false;      // 标签输入条是否展开（点底栏 # 才开）

  /* ---------- 草稿：落盘交给 App.Draft（js/34-draft.js），这里只管取景和时机 ---------- */
  var saveT = null;

  function keyOf(){ return editing ? editing.id : App.Draft.NEW; }

  function snapshot(){
    var ta = $('ta'), tin = $('tagin');
    return { t: ta ? ta.value : '', ty: draft.type,
      tags: draft.tags.slice(), imgs: draft.imgs.slice(), audios: (draft.audios || []).slice(),
      tin: tin ? tin.value : '', mt: Date.now() };
  }

  /* 跟原文一模一样（没动过）的不算草稿，别让「点开看了眼」也留一份 */
  function untouched(){
    if (!editing) return false;
    var ta = $('ta');
    if ((ta.value || '') !== (editing.text || '')) return false;
    if (draft.type !== editing.type) return false;
    if (draft.tags.join('\n') !== (editing.tags || []).join('\n')) return false;
    if (draft.imgs.join('\n') !== (editing.imgs || []).join('\n')) return false;
    var a = (draft.audios || []).map(function(x){ return x.p; }).join('\n');
    var b = (editing.audios || []).map(function(x){ return x.p; }).join('\n');
    if (a !== b) return false;
    var tin = $('tagin');
    if (tin && tin.value.trim()) return false;
    return true;
  }

  function saveDraft(){
    clearTimeout(saveT); saveT = null;
    if (!$('ta')) return;
    try {
      if (untouched()) App.Draft.drop(keyOf());
      else App.Draft.save(keyOf(), snapshot());
    } catch(e) {}
  }
  function queueSave(){ clearTimeout(saveT); saveT = setTimeout(saveDraft, 600); }

  var dropT = null;
  function showDraftBar(mt){
    var b = $('draftBar'); if (!b) return;
    $('draftAgo').textContent = '草稿 · ' + App.Draft.ago(mt);
    $('draftDrop').textContent = '丢弃';
    $('draftDrop').className = '';
    b.className = 'on';
  }
  function hideDraftBar(){ var b = $('draftBar'); if (b) b.className = ''; }

  /* 丢弃要点两下：第一下变「真的丢？」，3 秒没动就自己缩回去 */
  function armDrop(){
    var el = $('draftDrop'); if (!el) return;
    if (el.className === 'warn') { dropDraft(); return; }
    el.className = 'warn';
    el.textContent = '真的丢？';
    clearTimeout(dropT);
    dropT = setTimeout(function(){
      if (!el) return;
      el.className = '';
      el.textContent = '丢弃';
    }, 3000);
  }

  function dropDraft(){
    clearTimeout(dropT);
    try { App.Draft.drop(keyOf()); } catch(e) {}
    /* 改一条旧笔记时丢弃 = 回到原文，不是变空白 */
    if (editing) {
      var ta = $('ta');
      ta.value = editing.text || '';
      draft.type = editing.type;
      draft.tags = (editing.tags || []).slice();
      draft.imgs = (editing.imgs || []).slice();
      draft.audios = (editing.audios || []).slice();
    } else {
      $('ta').value = '';
      draft.tags = []; draft.imgs = []; draft.audios = [];
      if (App.Types.has(App.Types.def())) draft.type = seedType();
    }
    tagOpen = false;
    renderTypePick(); renderTagArea(); renderAudioThumbs(); renderThumbs();
    hideDraftBar();
    toast('草稿丢了');
  }

  function loadDraft(){
    if (!App.Draft) return null;
    try {
      if (S.items && S.items.length) {
        var ids = {};
        S.items.forEach(function(x){ ids[x.id] = 1; });
        App.Draft.prune(ids);
      }
      return App.Draft.get(editing ? editing.id : App.Draft.NEW);
    } catch(e) { return null; }
  }

  function applyDraft(d){
    var ta = $('ta');
    ta.value = d.t || '';
    if (d.ty && App.Types.has(d.ty)) draft.type = d.ty;
    draft.tags = (d.tags || []).slice();
    draft.imgs = (d.imgs || []).slice();
    draft.audios = (d.audios || []).slice();
    if (String(d.tin || '').trim()) tagOpen = true;
  }

  function renderThumbs(){
    $('thumbs').innerHTML = draft.imgs.map(function(p, i){
      return '<div class="th"><img src="file://'+esc(S.baseDir)+'/'+esc(p)+'">'+
        '<span class="x" data-ri="'+i+'">×</span></div>';
    }).join('');
    Array.prototype.forEach.call($('thumbs').querySelectorAll('[data-ri]'), function(el){
      el.onclick = function(){
        draft.imgs.splice(parseInt(el.getAttribute('data-ri'),10), 1);
        renderThumbs();
        queueSave();
      };
    });
  }

  function renderAudioThumbs(){
    var box = $('athumbs');
    if (!box) return;
    box.innerHTML = (draft.audios || []).map(function(a, i){
      var sec = Math.max(0, Math.round((a.ms||0)/1000));
      return '<div class="athumb"><span>语音 '+Math.floor(sec/60)+':'+pad(sec%60)+'</span>'+
        '<span class="x" data-ra="'+i+'">×</span></div>';
    }).join('');
    Array.prototype.forEach.call(box.querySelectorAll('[data-ra]'), function(el){
      el.onclick = function(){
        draft.audios.splice(parseInt(el.getAttribute('data-ra'),10), 1);
        renderAudioThumbs();
        queueSave();
      };
    });
  }

  /* 新笔记的默认分类：正在按「摘录」筛，那就落摘录；筛「全部」才用默认分类 */
  function seedType(){
    try {
      var cur = (App.List && App.List.curType) ? App.List.curType() : '';
      if (cur && cur !== '全部' && App.Types.has(cur)) return cur;
    } catch(e) {}
    return App.Types.def();
  }

  function openComposer(it, prefill, opt){
    editing = it || null;
    tagOpen = false;
    pendingImgForNew = false;
    var ty = it ? it.type : ((opt && opt.type) ? opt.type : seedType());
    if (!App.Types.has(ty)) ty = App.Types.def();
    draft = { type: ty, tags: it ? it.tags.slice() : [],
      imgs: it ? it.imgs.slice() : [], audios: it ? (it.audios || []).slice() : [] };
    var ta = $('ta');
    ta.value = it ? it.text : (prefill || '');
    /* 分享进来的是新内容，别拿旧草稿盖它 */
    var saved = prefill ? null : loadDraft();
    if (saved) applyDraft(saved);
    renderTypePick();
    renderTagArea();
    if (saved && saved.tin) {
      var ti = $('tagin');
      if (ti) ti.value = saved.tin;
    }
    renderAudioThumbs();
    renderThumbs();
    hideLinkSug();
    $('typop').className = '';
    $('sheet').className = 'on';
    if (saved) {
      showDraftBar(saved.mt);
      setTimeout(function(){
        try { ta.setSelectionRange(ta.value.length, ta.value.length); } catch(e) {}
      }, 230);
    } else {
      hideDraftBar();
    }
    setTimeout(function(){ ta.focus(); }, 220);
  }

  /* ---------- [[ 双链选择器：打字框里敲两个左方括号就弹最近笔记 ---------- */
  var lkStart = -1;

  function hideLinkSug(){
    lkStart = -1;
    var b = $('linksug');
    if (b) { b.className = ''; b.innerHTML = ''; }
  }

  function showLinkSug(kw, startAt){
    var box = $('linksug'); if (!box) return;
    var k = String(kw || '').toLowerCase();
    var pool = S.items.filter(function(it){
      if (editing && it.id === editing.id) return false;
      if (!k) return true;
      return String(it.text || '').toLowerCase().indexOf(k) >= 0;
    });
    pool = pool.slice(-10).reverse();
    if (!pool.length) { hideLinkSug(); return; }
    lkStart = startAt;
    box.className = 'on';
    box.innerHTML = pool.map(function(it){
      return '<span class="chip" data-ln="' + it.id + '">' + esc(App.Link.short(it)) + '</span>';
    }).join('');
    Array.prototype.forEach.call(box.children, function(el){
      el.onclick = function(){ pickLink(el.getAttribute('data-ln')); };
    });
  }

  function pickLink(id){
    var it = App.Link.find(id);
    if (!it) return;
    var ta = $('ta');
    var pos = ta.selectionStart || 0;
    var tok = App.Link.token(it) + ' ';
    ta.value = ta.value.slice(0, lkStart) + tok + ta.value.slice(pos);
    var np = lkStart + tok.length;
    hideLinkSug();
    try { ta.setSelectionRange(np, np); } catch(e) {}
    ta.focus();
    queueSave();
  }

  function onTaInput(){
    var ta = $('ta');
    var pos = ta.selectionStart || 0;
    var before = ta.value.slice(0, pos);
    var m = before.match(/\[\[([^\]|\n]{0,20})$/);
    if (!m) { hideLinkSug(); return; }
    showLinkSug(m[1], pos - m[0].length);
  }

  function closeComposer(noSave){
    if (!noSave) saveDraft();
    hideDraftBar();
    hideLinkSug();
    if (App.WriteAI && App.WriteAI._closePick) App.WriteAI._closePick();
    if ($('refpick')) $('refpick').className = '';
    $('typop').className = '';
    $('sheet').className = '';
    $('sheet').style.transform = '';
    $('ta').blur();
    tagOpen = false;
    editing = null;
  }

  /* 分类：底栏只显示当前分类一个 chip，点开小浮层换 */
  function renderTypePick(){
    var t = App.Types.get(draft.type) || { n: draft.type || App.Types.def(), c: '#8b93a7' };
    $('typePick').innerHTML = '<span class="dot" style="background:' + esc(t.c) + '"></span>' +
      '<span class="nm">' + esc(t.n) + '</span>' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';
  }

  function renderTypePop(){
    var L = App.Types.list().slice();
    /* 正编着一条旧分类的笔记：把那个分类临时摆出来，别让它悄悄变成别的 */
    if (draft.type && !App.Types.get(draft.type)) L.push({ n: draft.type, c: '#8b93a7' });
    $('tyPopList').innerHTML = L.map(function(t){
      return '<div class="tyrow' + (t.n === draft.type ? ' on' : '') + '" data-ty="' + esc(t.n) + '">' +
        '<span class="dot" style="background:' + esc(t.c) + '"></span>' + esc(t.n) +
        (t.n === draft.type ? '<span class="ck">✓</span>' : '') + '</div>';
    }).join('') + '<div class="tyrow manage" data-ty="＋">管理分类…</div>';
    Array.prototype.forEach.call($('tyPopList').children, function(el){
      el.onclick = function(){
        var n = el.getAttribute('data-ty');
        $('typop').className = '';
        if (n === '＋') { App.TypesView.open(); return; }
        draft.type = n; renderTypePick(); queueSave();
      };
    });
  }

  function toggleTypePop(){
    if ($('typop').className === 'on') { $('typop').className = ''; return; }
    renderTypePop();
    $('typop').className = 'on';
  }

  function syncTagArea(){
    var on = tagOpen || draft.tags.length > 0;
    $('tagarea').className = on ? 'on' : '';
    $('tagsug').style.display = on ? 'flex' : 'none';
  }

  function renderTagArea(){
    var box = $('tagchips');
    box.innerHTML = draft.tags.map(function(t){
      return '<span class="chip on" data-rt="'+esc(t)+'">'+tagHtml(t)+' ×</span>';
    }).join('') + '<input id="tagin" placeholder="标签，用 / 分层" autocomplete="off">';
    Array.prototype.forEach.call(box.querySelectorAll('[data-rt]'), function(el){
      el.onclick = function(){
        var t = el.getAttribute('data-rt');
        draft.tags = draft.tags.filter(function(x){ return x !== t; });
        renderTagArea();
        queueSave();
        var i = $('tagin'); if (i) i.focus();
      };
    });
    var tin = $('tagin');
    tin.onkeydown = function(ev){
      if (ev.key === 'Enter' || ev.key === ' ' || ev.key === ',' || ev.key === '，') {
        ev.preventDefault();
        addTag(tin.value);
      }
    };
    tin.oninput = function(){ renderSuggest(tin.value); };
    /* 点别处不自动提交，避免键盘反复弹；打完直接点发送时 commit 会收进去 */
    tin.onblur = function(){ if (tin.value.trim()) addTag(tin.value, true); };
    renderSuggest('');
    syncTagArea();
  }

  function addTag(raw, noFocus){
    var t = tagPath(raw);
    var tin = $('tagin');
    if (!t) { if (tin) tin.value = ''; return; }
    if (draft.tags.indexOf(t) < 0) draft.tags.push(t);
    tagOpen = true;
    queueSave();
    renderTagArea();
    var i = $('tagin');
    if (i && !noFocus) { i.value = ''; i.focus(); }
  }

  function renderSuggest(kw){
    var k = String(kw||'').trim().replace(/^#+/, '').toLowerCase();
    var list = tagList().filter(function(x){ return draft.tags.indexOf(x.t) < 0; });
    if (k) {
      list = list.filter(function(x){ return x.t.toLowerCase().indexOf(k) >= 0; });
      list.sort(function(a,b){
        var ap = a.t.toLowerCase().indexOf(k) === 0 ? 0 : 1;
        var bp = b.t.toLowerCase().indexOf(k) === 0 ? 0 : 1;
        if (ap !== bp) return ap - bp;
        return b.n - a.n;
      });
    }
    list = list.slice(0, 14);
    var box = $('tagsug');
    if (!list.length) { box.innerHTML = ''; return; }
    box.innerHTML = list.map(function(x){
      return '<span class="chip" data-sg="'+esc(x.t)+'">'+tagHtml(x.t)+
        ' <span class="sl">'+x.n+'</span></span>';
    }).join('');
    Array.prototype.forEach.call(box.children, function(el){
      el.onclick = function(){
        draft.tags.push(el.getAttribute('data-sg'));
        renderTagArea();
        queueSave();
        var i = $('tagin'); if (i) i.focus();
      };
    });
  }

  function commit(){
    var ta = $('ta');
    var text = ta.value.replace(/\s+$/,'');
    // 输入框里还没回车确认的标签，一起收进来
    var tin = $('tagin');
    if (tin && tin.value.trim()) {
      var t = tagPath(tin.value);
      if (t && draft.tags.indexOf(t) < 0) draft.tags.push(t);
    }
    if (!text && !draft.imgs.length) { toast('空的，写点啥'); return; }
    var links = App.extractLinks(text);
    var key = keyOf();
    if (editing) {
      editing.text = text; editing.type = draft.type; editing.mt = Date.now();
      editing.tags = draft.tags.slice(); editing.imgs = draft.imgs.slice(); editing.links = links;
      editing.audios = draft.audios.slice();
      App.Store.changed(editing.id);   // 带上 id：只重画这张卡、只更新这条的索引
    } else {
      App.Store.add({ id: uid(), ts: Date.now(), mt: Date.now(), type: draft.type, text: text,
        tags: draft.tags.slice(), imgs: draft.imgs.slice(), audios: draft.audios.slice(),
        links: links, pin: false });
    }
    clearTimeout(saveT); saveT = null;
    try { App.Draft.drop(key); } catch(e) {}
    closeComposer(true);
  }

  function init(){
    $('ta').addEventListener('input', function(){ onTaInput(); queueSave(); });
    if ($('draftDrop')) $('draftDrop').onclick = armDrop;
    /* 切后台 / 被系统收走之前再存一次 */
    try {
      document.addEventListener('visibilitychange', function(){
        if (document.visibilityState === 'hidden' && $('sheet').className === 'on') saveDraft();
      });
    } catch(e) {}
    try {
      window.addEventListener('pagehide', function(){
        if ($('sheet').className === 'on') saveDraft();
      });
    } catch(e) {}
    $('sheetClose').onclick = function(){ closeComposer(); };
    $('okBtn').onclick = commit;
    $('typePick').onclick = toggleTypePop;
    $('toolTag').onclick = function(){
      tagOpen = !tagOpen;
      renderTagArea();
      if (tagOpen) {
        var i = $('tagin');
        if (i) setTimeout(function(){ try { i.focus(); } catch(e) {} }, 30);
      }
    };
    $('addImg').onclick = function(ev){
      if (ev && ev.stopPropagation) ev.stopPropagation();
      $('plusmenu').className = ($('plusmenu').className === 'on') ? '' : 'on';
    };
    $('addLink').onclick = function(){
      App.ask({
        title: '粘贴链接',
        placeholder: 'https://…',
        ok: function(v){
          v = String(v || '').trim();
          if (!v) return;
          var ta = $('ta');
          ta.value = ta.value + (ta.value ? '\n' : '') + v;
          ta.focus();
          queueSave();
        }
      });
    };

    // 底栏：点一下写、长按说话；左上角与相机走 plusmenu
    $('barText').onclick = function(ev){ ev.stopPropagation(); openComposer(null); };    $('barPlus').onclick = function(ev){
      ev.stopPropagation();
      $('plusmenu').className = ($('plusmenu').className === 'on') ? '' : 'on';
    };
    $('plusmenu').onclick = function(ev){
      var d = ev.target.closest ? ev.target.closest('[data-pm]') : null;
      if (!d) return;
      ev.stopPropagation();
      $('plusmenu').className = '';
      var mode = d.getAttribute('data-pm');
      /* 编辑器开着：拍完/选完直接塞进当前草稿，别新建一条把正文冲了 */
      pendingImgForNew = $('sheet').className !== 'on';
      try { if (mode === 'camera') XB.takePhoto(); else XB.pickImage(); }
      catch(e) { toast('打不开'); }
    };
    document.addEventListener('click', function(ev){
      if ($('plusmenu').className === 'on' &&
          !(ev.target.closest && (ev.target.closest('#plusmenu') || ev.target.closest('#barPlus') || ev.target.closest('#addImg')))) {
        $('plusmenu').className = '';
      }
    });

    (function(){
      var t = null, fired = false;
      var el = $('barinner');
      function onIcon(ev){
        return ev.target.closest && (ev.target.closest('#barPlus') || ev.target.closest('#barMic'));
      }
      el.addEventListener('touchstart', function(ev){
        if (onIcon(ev)) return;
        fired = false;
        clearTimeout(t);
        t = setTimeout(function(){ fired = true; App.Audio.start(); }, 430);
      }, {passive:true});
      el.addEventListener('touchmove', function(){ clearTimeout(t); }, {passive:true});
      el.addEventListener('touchend', function(){ clearTimeout(t); });
      el.addEventListener('click', function(ev){
        if (fired) { fired = false; ev.stopPropagation(); ev.preventDefault(); return; }
        if (onIcon(ev)) return;
        openComposer(null);
      });
    })();

    installGrab();
    /* 点分类浮层外面就收起（捕获阶段判断，别把刚点开的那次算进去） */
    document.addEventListener('click', function(ev){
      var p = $('typop');
      if (!p || p.className !== 'on') return;
      var t = ev.target;
      if (t && t.closest && (t.closest('#typop') || t.closest('#typePick'))) return;
      p.className = '';
    }, true);
  }

  /* 顶部下拉条：往下拖 70px 就关掉，不用去找按钮 */
  function installGrab(){
    var g = $('sheetGrab'), sheet = $('sheet');
    var y0 = 0, dy = 0, on = false;
    g.addEventListener('touchstart', function(ev){
      on = true; y0 = ev.touches[0].clientY; dy = 0;
      sheet.style.transition = 'none';
    }, {passive:true});
    g.addEventListener('touchmove', function(ev){
      if (!on) return;
      dy = Math.max(0, ev.touches[0].clientY - y0);
      sheet.style.transform = 'translateY(' + Math.min(dy, 200) + 'px)';
    }, {passive:true});
    g.addEventListener('touchend', function(){
      if (!on) return;
      on = false;
      sheet.style.transition = '';
      sheet.style.transform = '';
      if (dy > 70) closeComposer();
    });
  }

  // 系统回调：相册/相机回来、分享进来
  function onImg(rel){
    if (pendingImgForNew) {
      pendingImgForNew = false;
      openComposer(null);
      draft.imgs.push(rel);
      renderThumbs();
      queueSave();
      return;
    }
    draft.imgs.push(rel);
    renderThumbs();
    queueSave();
  }

  App.Composer = {
    init: init, open: openComposer, close: closeComposer,
    onImg: onImg, addPrefill: function(t){ openComposer(null, t); },
    _touch: queueSave,
    editingId: function(){ return editing ? editing.id : ''; },
    _draft: function(){ return draft; }, _type: renderTypePick, _tag: renderTagArea
  };
})(window.App = window.App || {});
