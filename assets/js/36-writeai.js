/* BanNote · 36-writeai —— 编辑器里的 AI 帮写
   在写笔记的输入框里点「AI」：选了字就改这段（其中可以有未写完的句子），没选就改整篇。
   结果先给预览，点「替换 / 插入光标处 / 接在末尾」才动正文，撤销靠再点一次。
   提示词来自 43-prompts 里 scope='write' 的那批。 */
(function(App){
  'use strict';
  var $ = App.$, esc = App.esc, toast = App.toast;
  var MAX_REF = 4000;        // 整篇参考最多给多少字
  var MAX_ART = 6000;        // 链接原文最多给多少字

  var st = null;             // { all, start, end, mode:'sel'|'all', pid, out, busy }

  /* ---------- 纯函数（测试用） ---------- */
  function sys(){
    return '你是写作者的助手，在他正在写的笔记框里帮忙。\n' +
      '他的要求分两种：一种是把这段文字改一改（润色、精简、扩写、换说法、整理成要点）；\n' +
      '另一种根本不是改文字，而是在问你一件事、让你分析、让你写点新东西（比如「给我解个梦」「这个思路有什么漏洞」「列个清单」）。\n' +
      '先判断是哪一种，再照做，别默认所有要求都是改写。\n' +
      '规则：\n' +
      '- 改文字：只输出改好的文字本身，不要「好的」「以下是」，不要解释改了什么，不要用代码块包起来，也不要复述原文。\n' +
      '- 不是改文字：直接给结果，该多长就多长；不要迁就原文的字数，也不要为了凑长度注水。\n' +
      '- 两种都一样：原文没有的事实不要编；保留数字、人名、链接和 Markdown 标记（#、-、**）。\n' +
      '- 如果给了【链接原文】，它只是参考资料：可以取里面的信息，但不要大段照抄。\n' +
      '- 用中文。';
  }

  function userMsg(method, ctx){
    var isSel = ctx.start !== ctx.end;
    var all = String(ctx.all || '');
    var target = isSel ? all.slice(ctx.start, ctx.end) : all;
    var h = '【处理方式：' + method.n + '】\n' + method.prompt + '\n\n';
    h += isSel ? '【要处理的内容】（选中的 ' + target.length + ' 字）\n---\n' + target
               : '【要处理的内容】（整篇 ' + target.length + ' 字）\n---\n' + target;
    if (isSel && String(ctx.all || '').length > target.length) {
      var ref = String(ctx.all).slice(0, MAX_REF);
      h += '\n\n【整篇笔记，只作上下文参考，不要复述它】\n---\n' + ref +
        (String(ctx.all).length > MAX_REF ? '\n（后面还有，没给全）' : '');
    }
    if (ctx.art) {
      var a = String(ctx.art), all = a.length;
      if (a.length > MAX_ART) a = a.slice(0, MAX_ART);
      h += '\n\n【链接原文】（' + all + ' 字，只是参考资料：别大段照抄，不要把原文硬塞进结果）\n---\n' + a +
        (all > MAX_ART ? '\n（太长，只给了前 ' + MAX_ART + ' 字）' : '');
    }
    return h;
  }

  /** 结果怎么放进输入框：返回 {text, start, end} */
  function applyText(ctx, out, how){
    var all = String(ctx.all || '');
    var s = ctx.start || 0, e = ctx.end || 0;
    if (how === 'replace') {
      if (s === e) return { text: out, start: out.length, end: out.length };   // 没选 = 改整篇
      return { text: all.slice(0, s) + out + all.slice(e), start: s + out.length, end: s + out.length };
    }
    if (how === 'insert') {
      return { text: all.slice(0, s) + out + all.slice(s), start: s + out.length, end: s + out.length };
    }
    if (how === 'append') {
      var sep = all.trim() ? '\n\n' : '';
      var t = all.replace(/\s+$/, '') + sep + out;
      return { text: t, start: t.length, end: t.length };
    }
    return null;
  }

  /* ---------- 悬浮球 → 小面板 ---------- */
  function openPick(){
    var ta = $('ta');
    if (!ta) return;
    var all = ta.value || '';
    var s = ta.selectionStart == null ? all.length : ta.selectionStart;
    var e = ta.selectionEnd == null ? s : ta.selectionEnd;
    if (s > e) { var t = s; s = e; e = t; }
    st = { all: all, start: s, end: e, mode: s !== e ? 'sel' : 'all', pid: '', out: '', busy: false, ask: '' };
    renderPick();
    var ask = $('wpickAsk');
    ask.value = '';
    ask.style.height = '';
    $('wpick').className = 'on';
    $('aiBtn').className = 'ftool ai on';
    /* 故意不 blur：面板开着的时候他还能回去改选区，改了这里跟着变 */
  }

  /* 面板开着的时候，每动一次光标/选区就同步一次（不然选了新的一段它不知道） */
  function updateNote(){
    if (!st) return;
    var el = $('wpickNote');
    if (!el) return;
    el.textContent = st.mode === 'sel'
      ? '✦ 只改选中的 ' + (st.end - st.start) + ' 字'
      : '✦ 改整篇 · ' + st.all.length + ' 字';
  }

  function syncSel(){
    if (!st || $('wpick').className !== 'on') return;
    var ta = $('ta');
    if (!ta) return;
    st.all = ta.value || '';
    var s = ta.selectionStart, e = ta.selectionEnd;
    if (s == null || e == null) return;
    if (s > e) { var t = s; s = e; e = t; }
    st.start = s; st.end = e;
    st.mode = s !== e ? 'sel' : 'all';
    updateNote();
  }

  function renderPick(){
    if (!st) return;
    updateNote();
    var L = App.Prompts.list('write');
    $('wpickList').innerHTML = L.map(function(p){
      return '<span class="wchip" data-wpid="' + esc(p.id) + '">' + esc(p.n) + '</span>';
    }).join('') || '<span class="wempty">还没有帮写方法，下面可以加</span>';
  }

  function closePick(){
    $('wpick').className = '';
    if ($('aiBtn')) $('aiBtn').className = 'ftool ai';
  }

  /** 输入的要求包成提示词：让他随口一句话也能跑 */
  function askPrompt(v){
    v = String(v == null ? '' : v).trim();
    if (!v) return '';
    return '【我的要求】\n' + v + '\n\n' +
      '这句话可能是在让我改这段文字，也可能是在问我别的事（分析、出主意、写点新东西）。\n' +
      '是改文字：只给我改好的文字本身，不要解释。\n' +
      '不是改文字：直接回答我，篇幅按内容需要来，不要迁就原文的字数，也不要复述原文。';
  }

  function runCustom(){
    var v = String(($('wpickAsk') || {}).value || '').trim();
    if (!v) { toast('先说要怎么改，或者点下面一个方法'); return; }
    if (!st) return;
    st.ask = v;
    run('', { n: '按我说的改', prompt: askPrompt(v) });
  }

  /* ---------- 跑 ---------- */
  function run(pid, ov){
    var p = ov || App.Prompts.get(pid);
    if (!p || !st) return;
    st.pid = pid;
    st.busy = true; st.out = '';
    closePick();
    $('wresTitle').textContent = 'AI · ' + p.n + (st.mode === 'sel' ? '（选中 ' + (st.end - st.start) + ' 字）' : '（整篇）');
    $('wresThink').textContent = '';
    $('wresThink').className = 'wthink';
    var out = $('wresOut');
    out.className = 'wout';
    out.textContent = '…';
    $('wres').className = 'on';
    setBtns(false);

    st.art = '';
    if (App.Article) {
      var lu = App.extractLinks(String(st.all || ''))[0] || '';
      if (lu) st.art = App.Article.byUrl(lu);
    }

    App.AI.stream(sys(), userMsg(p, st), 0, {
      think: function(t){
        var th = $('wresThink');
        th.className = 'wthink on';
        th.textContent = t;
      },
      chunk: function(full){ out.textContent = full; },
      done: function(err, full, ms, meta){
        st.busy = false;
        if (err) {
          out.className = 'wout err';
          out.textContent = err;
          return;
        }
        st.out = full;
        out.textContent = full;
        setBtns(true);
        if (meta && meta.onlyThink) {
          $('wresThink').className = 'wthink on';
          $('wresThink').textContent = '（模型只给了思考，没给正文 —— 去 AI 连接把「最大输出 token」调大）';
        }
      }
    });
  }

  function saveAsNew(){
    if (!st || !st.out || st.busy) return;
    var d = (App.Composer && App.Composer._draft) ? App.Composer._draft() : { type: '', tags: [] };
    var txt = String(st.out);
    App.Store.add({
      id: App.uid(), ts: Date.now(), mt: Date.now(),
      type: d.type || App.Types.def(), text: txt,
      tags: (d.tags || []).slice(), imgs: [], audios: [],
      links: App.extractLinks(txt)
    });
    close();
    toast('另存了一条，原文没动');
  }

  function setBtns(on){
    ['wReplace', 'wInsert', 'wAppend', 'wNew', 'wCopy'].forEach(function(id){
      var el = $(id);
      if (el) el.className = 'wbtn' + (id === 'wReplace' ? ' primary' : '') + (on ? '' : ' busy');
    });
  }

  function apply(how){
    if (!st || !st.out || st.busy) return;
    var r = applyText(st, st.out, how);
    if (!r) return;
    var ta = $('ta');
    ta.value = r.text;
    try { ta.setSelectionRange(r.start, r.end); } catch(e) {}
    if (App.Composer && App.Composer._touch) App.Composer._touch();
    close();
    ta.focus();
    toast(how === 'replace' ? '换好了，不满意再点一次 AI' : (how === 'insert' ? '插到光标处了' : '接在末尾了'));
  }

  function close(){ $('wres').className = ''; st = null; }

  function toggleThink(){
    var th = $('wresThink');
    if (!th) return;
    th.className = th.className.indexOf('on') >= 0 ? 'wthink' : 'wthink on';
  }

  function init(){
    $('aiBtn').onclick = function(){
      if ($('wpick').className === 'on') { closePick(); return; }
      openPick();
    };
    $('wpickClose').onclick = closePick;
    $('wpickGo').onclick = runCustom;
    $('wpickAsk').onkeydown = function(ev){
      if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); runCustom(); }
    };
    $('wpickAsk').oninput = function(){
      this.style.height = 'auto';
      this.style.height = Math.min(88, this.scrollHeight) + 'px';
    };
    $('wpickManage').onclick = function(){ closePick(); App.NoteAI.openManage(); };
    $('wpick').onclick = function(ev){
      if (ev.target.closest && ev.target.closest('.mask')) { closePick(); return; }
      var row = ev.target.closest ? ev.target.closest('[data-wpid]') : null;
      if (row) run(row.getAttribute('data-wpid'));
    };
    $('wresClose').onclick = close;
    $('wresThinkBtn').onclick = toggleThink;
    $('wReplace').onclick = function(){ apply('replace'); };
    $('wInsert').onclick = function(){ apply('insert'); };
    $('wAppend').onclick = function(){ apply('append'); };
    $('wNew').onclick = saveAsNew;
    var taEl = $('ta');
    if (taEl) {
      ['select', 'keyup', 'mouseup', 'touchend', 'input'].forEach(function(ev){
        taEl.addEventListener(ev, syncSel, true);
      });
    }
    document.addEventListener('selectionchange', syncSel);
    $('wCopy').onclick = function(){
      if (!st || !st.out) return;
      XB.copy(st.out);
      toast('复制了');
    };
  }

  App.WriteAI = {
    init: init, open: openPick, close: close, _closePick: closePick, run: run,
    _sys: sys, _user: userMsg, _apply: applyText,
    _ask: askPrompt, _custom: runCustom, _renderPick: renderPick, _sync: syncSel, _new: saveAsNew
  };
})(window.App = window.App || {});
