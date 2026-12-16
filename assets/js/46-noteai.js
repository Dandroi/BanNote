/* BanNote · 46-noteai —— 单条笔记的 AI 处理
   长按一条笔记 → 选一种处理方法（提示词在 44-prompts）→ 流式出结果 → 替换/追加/存成新笔记/复制。
   这里只管界面和拼提示词；网络走 App.AI，数据走 App.Store。 */
(function(App){
  'use strict';
  var $ = App.$, esc = App.esc, toast = App.toast;
  var showPanel = App.showPanel, hidePanel = App.hidePanel;

  var MAX_IN = 20000;          // 一条笔记最多喂多少字
  var MAX_ART = 8000;          // 链接正文最多喂多少字（再多就只给前 8000）
  var cur = null;              // { noteId, pid, out, busy, stage, ask[], raw, picks[], extra, art }

  /* 信息不够时先问：让它只吐这一小段 JSON，本地渲染成问题卡（v3.53.0） */
  var ASK_RULE =
    '【信息不够就先问】\n' +
    '如果这条笔记里的信息不足以给出靠谱结果（比如解梦不知道梦里的人是谁、不知道他最近在忙什么、不知道他是什么处境），\n' +
    '先别给结果：只输出一段 JSON，不要代码块、不要任何别的字：\n' +
    '{"ask":[{"q":"一句问题（≤30 字）","opt":["选项","选项"]}]}\n' +
    '最多 3 个问题，每题 2~4 个选项，每个选项 ≤8 字，每题最后放一个能让他脱身的选项（比如「说不上来」「跳过」）。\n' +
    '信息够就直接给结果，不要问；同一个问题别反复问。\n';

  /* 方法设成「一定先问」时用这段：不问别的，先把该问的问出来 */
  var ASK_ON_RULE =
    '【这一步只做一件事：先问我】\n' +
    '你已经拿到笔记和【处理方法】。现在**不要**给任何结果、不要写正文、不要执行处理方法、不要复述要求。\n' +
    '只输出一段 JSON，不要代码块、不要任何别的字：\n' +
    '{"ask":[{"q":"一句问题（≤30 字）","opt":["选项","选项"]}]}\n' +
    '- 2~3 个问题，每题 2~4 个选项，每个选项 ≤8 字，每题最后放一个能让我脱身的选项（比如「说不上来」）；\n' +
    '- 只问「只有我知道、而这次处理必须依赖」的事：这里的人现实里是谁、最近有没有对应的事、我是什么处境；\n' +
    '- 别问笔记里已经写了的，也别问「能多说点吗」这种空话；\n' +
    '- 只有在笔记已经把来龙去脉写得清清楚楚、确实没有要问的，才输出 {"ask":[]}。\n';

  /* 第二轮才要求它吐「可记住」，普通处理一个字都不多要 */
  var MEMO_ASK =
    '\n\n另外，如果这次出现了值得长期记住的关于我的事实（我的身份、身边有什么人、正在操心的事），' +
    '在结果最后另起一段，严格按这个格式：\n【可记住】\n- 一句话事实（≤30 字）\n最多 3 条；没有就别写这一段。';

  /* ---------- 提示词（纯函数，测试用） ---------- */
  function sys(mode){
    mode = (mode === 'on' || mode === 'off') ? mode : 'auto';
    return (App.Profile && App.Profile.brief ? App.Profile.brief() : '') +
      '你是 BanNote 的笔记助手。用户会把一条他自己的笔记交给你，按指定方法处理。\n' +
      '规则：\n' +
      '- 只输出处理结果本身：不要「好的」「以下是」，不要复述原文，不要解释你在做什么。\n' +
      '- 可以用 Markdown：小标题、列表、粗体；不要用代码块把整篇包起来。\n' +
      '- 原文里的数字、人名、链接要保留；原文没写的信息不要编。\n' +
      '- 如果给了【链接正文】，那就是这条链接网页的原文：可以依据它分析、引用、改写；引用要忠实原文，不要编原文没有的内容。\n' +
      '- 如果给了【我补充的信息】，那是用户回答你的话，以它为准，比原文更可信。\n' +
      '- 用中文。\n' +
      (mode === 'on' ? ASK_ON_RULE : (mode === 'off' ? '' : ASK_RULE));
  }

  function userMsg(method, it, art){
    var body = App.Link ? App.Link.plain(it.text || '') : (it.text || '');
    var cut = false;
    if (body.length > MAX_IN) { body = body.slice(0, MAX_IN); cut = true; }
    var head = '【这条笔记】' + App.fmtDate(it.ts) + ' · ' + it.type +
      (it.tags && it.tags.length ? ' · 标签 ' + it.tags.map(function(t){ return '#' + t; }).join(' ') : '') +
      ' · ' + App.wordCount(it.text || '') + ' 字';
    if (it.imgs && it.imgs.length) head += '\n（有 ' + it.imgs.length + ' 张图，你看不到，别猜内容）';

    var artBlock = '';
    if (art) {
      var a = String(art), all = a.length;
      if (a.length > MAX_ART) a = a.slice(0, MAX_ART);
      artBlock = '\n\n【链接正文】（' + (it.art && it.art.h ? it.art.h + ' · ' : '') + all +
        ' 字，这条笔记里的链接网页原文；依据它创作时忠实原文）\n---\n' + a +
        (all > MAX_ART ? '\n（太长，只给了前 ' + MAX_ART + ' 字）' : '');
    }

    return head + '\n---\n' + (body || '（这条没有文字）') +
      (cut ? '\n\n（原文太长，只给了前 ' + MAX_IN + ' 字）' : '') +
      artBlock +
      '\n\n【处理方法：' + method.n + '】\n' + method.prompt;
  }

  /** 结果怎么落到笔记上：replace 换正文 / append 追加 / new 新笔记（带双链指回原文） */
  function applyText(it, out, how){
    if (how === 'replace') return { text: out };
    if (how === 'append') return { text: (it.text ? it.text.replace(/\s+$/, '') + '\n\n' : '') + out };
    if (how === 'new') {
      var link = App.Link ? '\n\n↗ ' + App.Link.token(it) : '';
      return { newNote: { type: it.type, text: out + link, tags: [] } };
    }
    return null;
  }

  /* ---------- 追问的三个纯函数（测试用，不碰 DOM） ---------- */

  /* 模型吐的那段 JSON → [{q, opt[]}]；不是这个形状就返回 null */
  function parseAsk(s){
    var t = String(s == null ? '' : s).trim()
      .replace(/^```[a-zA-Z]*\s*/, '').replace(/```\s*$/, '').trim();
    var o = null;
    try { o = JSON.parse(t); } catch(e) {
      var m = t.match(/\{[\s\S]*\}/);
      if (m) { try { o = JSON.parse(m[0]); } catch(e2) { o = null; } }
    }
    if (!o || !Array.isArray(o.ask)) return null;
    var out = [];
    o.ask.forEach(function(q){
      if (!q || !q.q) return;
      var opts = (Array.isArray(q.opt) ? q.opt : []).map(function(x){
        return String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, 10);
      }).filter(Boolean).slice(0, 4);
      out.push({ q: String(q.q).replace(/\s+/g, ' ').trim().slice(0, 60), opt: opts });
    });
    out = out.slice(0, 3);
    return out.length ? out : null;
  }

  /* 流式时的猜测：开头像是那段 JSON 就先别画到屏幕上（等 done 再决定） */
  function looksLikeAsk(s){
    var t = String(s == null ? '' : s).replace(/^\s+/, '');
    if (t.charAt(0) !== '{') return false;
    return t.length < 600;
  }

  /* 从结果末尾剥掉【可记住】那段 → { text, facts[] } */
  function splitMemo(s){
    var t = String(s == null ? '' : s);
    var i = t.search(/(?:^|\n)\s*【可记住】/);
    if (i < 0) return { text: t.replace(/\s+$/, ''), facts: [] };
    var tail = t.slice(i).replace(/^\s*【可记住】\s*/, '');
    var facts = tail.split('\n').map(function(x){
      return x.replace(/^\s*[-*·]\s*/, '').replace(/\s+$/, '').trim();
    }).filter(function(x){ return x && x.length <= 60; }).slice(0, 3);
    return { text: t.slice(0, i).replace(/\s+$/, ''), facts: facts };
  }

  /* 用户答的东西拼成第二轮的一段话 */
  function askBlock(ask, picks, extra){
    var lines = [];
    (ask || []).forEach(function(a, i){
      var v = picks && picks[i] ? String(picks[i]) : '';
      if (!v) return;
      lines.push('· ' + (a.q || '') + ' → ' + v);
    });
    if (extra) lines.push('· 另外补充：' + extra);
    if (!lines.length) return '【我补充的信息】\n（他没补充，就按现在有的处理，别再问了）';
    return '【我补充的信息】\n' + lines.join('\n');
  }

  /* ---------- 选方法 ---------- */
  function pick(noteId){
    var it = App.Store.get(noteId);
    if (!it) return;
    cur = { noteId: noteId, pid: '', out: '', busy: false };
    var brief = (it.text || '').replace(/\s+/g, ' ').trim();
    $('napickNote').textContent = (brief.length > 60 ? brief.slice(0, 60) + '…' : brief) || '（这条没有文字）';
    if (it.art && it.art.st === 'ok') $('napickNote').textContent += ' · 会带上链接正文 ' + it.art.c + ' 字';
    renderPick();
    $('napick').className = 'on';
  }

  function renderPick(){
    var L = App.Prompts.list('note');
    var h = L.map(function(p){
      return '<div class="nprow" data-pid="' + esc(p.id) + '">' +
        '<b>' + esc(p.n) + '</b><span>' + esc(p.desc || '') + '</span></div>';
    }).join('');
    if (!L.length) h = '<div class="empty">还没有处理方法，点下面加一条</div>';
    h += '<div class="nprow manage" data-pm="1"><b>管理处理方法</b><span>自己写提示词、改内置的</span></div>';
    $('napickList').innerHTML = h;
  }

  function closePick(){ $('napick').className = ''; }

  /* ---------- 跑 ---------- */
  function run(pid){
    var p = App.Prompts.get(pid);
    var it = cur && App.Store.get(cur.noteId);
    if (!p || !it) return;
    cur.pid = pid; cur.busy = true; cur.out = ''; cur.noteId = it.id;
    cur.stage = 'run'; cur.ask = null; cur.raw = ''; cur.picks = []; cur.extra = ''; cur.memo = null;
    closePick();

    $('naiTitle').textContent = 'AI 处理 · ' + p.n;
    renderSrc(it);
    $('naiQ').innerHTML = '';
    $('naiMemo').innerHTML = '';
    $('naiview').className = 'fv';
    $('naiThink').textContent = '';
    $('naiThink').className = 'naithink';
    var out = $('naiOut');
    out.className = 'naout raw';
    out.textContent = '…';
    setBtns(false);
    showPanel('naiview');

    var art = '';
    if (App.Article && it.art && (it.art.st === 'ok' || it.art.st === 'short')) art = App.Article.text(it.id);
    cur.art = art;
    cur.mode = (p.ask === 'on' || p.ask === 'off') ? p.ask : 'auto';
    streamRun([
      { role: 'system', content: sys(cur.mode) },
      { role: 'user', content: userMsg(p, it, art) }
    ], p, true);
  }

  /* 一次流式请求。probe=true：先看看它是不是在提问，是的话别把 JSON 画到屏幕上 */
  function streamRun(messages, p, probe){
    var t0 = Date.now();
    var out = $('naiOut');
    App.AI.streamMsgs(messages, 0, {
      think: function(t){
        var th = $('naiThink');
        th.className = 'naithink on';
        th.textContent = t;
      },
      chunk: function(full){
        if (probe && looksLikeAsk(full)) return;
        out.textContent = full;
        scrollEnd();
      },
      done: function(err, full, ms, meta){
        cur.busy = false;
        if (err) {
          out.className = 'naout raw err';
          out.textContent = err;
          return;
        }
        if (probe) {
          var ask = parseAsk(full);
          if (ask) {
            cur.stage = 'ask'; cur.ask = ask; cur.raw = String(full).trim();
            showAsk();
            return;
          }
          if (cur.mode === 'on') toast('这次它没先问，直接出结果了');
        }
        finish(p, full, t0, meta);
      }
    });
  }

  /* 出结果：剥掉【可记住】、渲染、摆好按钮 */
  function finish(p, full, t0, meta){
    var r = splitMemo(full);
    cur.out = r.text;
    cur.stage = 'done';
    $('naiview').className = 'fv';
    var out = $('naiOut');
    out.className = 'naout md';
    try { out.innerHTML = App.MD.html(r.text); } catch(e) { out.textContent = r.text; }
    setBtns(true);
    $('naiTitle').textContent = 'AI 处理 · ' + ((p && p.n) || '') +
      (t0 ? ' · ' + Math.round((Date.now() - t0) / 1000) + 's' : '');
    if (meta && meta.onlyThink) {
      var th = $('naiThink');
      th.className = 'naithink on';
      th.textContent = '（模型只给了思考过程，没有正文 —— 把「最大输出 token」调大试试）';
    }
    if (cur.ask) renderAskSum();
    renderMemo(r.facts);
    scrollEnd();
  }

  /* ---------- 追问态 ---------- */

  function showAsk(){
    var h = '<div class="naiqh"><b>先问两句</b><span>点一下就行，答完接着出结果</span></div>';
    (cur.ask || []).forEach(function(a, i){
      h += '<div class="nq" data-qi="' + i + '"><div class="nqq">' + esc(a.q) + '</div><div class="nqopt">' +
        (a.opt || []).map(function(o){
          return '<span class="chip" data-o="' + esc(o) + '">' + esc(o) + '</span>';
        }).join('') + '</div></div>';
    });
    h += '<div class="naiadd"><input id="naiExtra" maxlength="200" placeholder="有别的要补充的，写在这（可空）"></div>';
    $('naiQ').innerHTML = h;
    $('naiOut').className = 'naout raw';
    $('naiOut').textContent = '';
    $('naiview').className = 'fv asking';
    $('naiThink').className = 'naithink';
    $('naiThink').textContent = '';
    setBtns(false);
    scrollEnd();
  }

  /* 答完以后问题卡收成一行，留在顶上让他知道问了什么 */
  function renderAskSum(){
    var parts = [], any = false;
    (cur.ask || []).forEach(function(a, i){
      var v = cur.picks[i];
      if (!v) return;
      any = true;
      parts.push(a.q.replace(/[？?]$/, '') + ' → ' + v);
    });
    if (cur.extra) { any = true; parts.push('补充：' + cur.extra); }
    if (!any) { $('naiQ').innerHTML = ''; return; }
    $('naiQ').innerHTML = '<div class="naiqsum">已补充：' + esc(parts.join('；')) + '</div>';
  }

  /* 「这样了，解读」 */
  function answer(){
    if (!cur || cur.stage !== 'ask' || cur.busy) return;
    var p = App.Prompts.get(cur.pid);
    var it = App.Store.get(cur.noteId);
    if (!p || !it) return;
    var qbox = $('naiQ');
    var el = (qbox && qbox.querySelector) ? qbox.querySelector('input') : null;
    cur.extra = el ? el.value.trim().slice(0, 200) : '';
    cur.busy = true; cur.stage = 'answering';
    $('naiview').className = 'fv';
    renderAskSum();
    var out = $('naiOut');
    out.className = 'naout md';
    out.textContent = '…';
    $('naiThink').className = 'naithink';
    $('naiThink').textContent = '';
    setBtns(false);
    streamRun([
      { role: 'system', content: sys('off') },
      { role: 'user', content: userMsg(p, it, cur.art || '') },
      { role: 'assistant', content: cur.raw },
      { role: 'user', content: askBlock(cur.ask, cur.picks, cur.extra) + '\n\n请现在给出完整结果。' + MEMO_ASK }
    ], p, false);
  }

  /* 「直接解读」：跳过追问，重新发一次普通请求 */
  function skip(){
    if (!cur || cur.stage !== 'ask' || cur.busy) return;
    var p = App.Prompts.get(cur.pid);
    var it = App.Store.get(cur.noteId);
    if (!p || !it) return;
    cur.ask = null; cur.picks = []; cur.extra = ''; cur.raw = '';
    cur.busy = true; cur.stage = 'answering';
    $('naiview').className = 'fv';
    $('naiQ').innerHTML = '';
    var out = $('naiOut');
    out.className = 'naout md';
    out.textContent = '…';
    $('naiThink').className = 'naithink';
    $('naiThink').textContent = '';
    setBtns(false);
    streamRun([
      { role: 'system', content: sys('off') },
      { role: 'user', content: userMsg(p, it, cur.art || '') }
    ], p, false);
  }

  /* ---------- 记住这几条 ---------- */

  function renderMemo(facts){
    cur.memo = null;
    if (!facts || !facts.length) { $('naiMemo').innerHTML = ''; return; }
    cur.memo = facts.map(function(t){ return { t: t, on: false }; });
    var h = '<div class="nmhead"><span>这次说到的，要不要记住</span><span class="grow"></span>' +
      '<span class="nmall" id="nmAll">全记</span></div>';
    h += cur.memo.map(function(m, i){
      return '<div class="nmrow" data-mn="' + i + '"><span class="nmck">✓</span><span>' + esc(m.t) + '</span></div>';
    }).join('');
    h += '<div class="nmact" id="nmSave">记住勾上的</div>';
    $('naiMemo').innerHTML = h;
  }

  function paintMemo(){
    Array.prototype.forEach.call(document.querySelectorAll('#naiMemo .nmrow'), function(el){
      var i = +el.getAttribute('data-mn');
      var on = cur.memo && cur.memo[i] && cur.memo[i].on;
      el.className = 'nmrow' + (on ? ' on' : '');
    });
  }

  function saveMemo(){
    if (!cur || !cur.memo) return;
    var pick = cur.memo.filter(function(m){ return m.on; }).map(function(m){ return m.t; });
    if (!pick.length) { toast('先勾上要记的'); return; }
    var n = (App.Profile && App.Profile.addFacts) ? App.Profile.addFacts(pick) : 0;
    toast(n ? '记住了，在「我的资料」里能改' : '这些已经记过了');
    cur.memo = null;
    $('naiMemo').innerHTML = '';
  }

  function scrollEnd(){
    var sc = $('naiScroll');
    if (sc && sc.scrollHeight - sc.scrollTop - sc.clientHeight < 240) sc.scrollTop = sc.scrollHeight;
  }

  function renderSrc(it){
    var brief = it.text || '';
    if (brief.length > 600) brief = brief.slice(0, 600) + '…';
    var artLine = '';
    if (it.art && (it.art.st === 'ok' || it.art.st === 'short')) {
      artLine = '<div class="naimeta" style="color:var(--link)">' + App.IC.doc + ' 带了链接正文 ' +
        (it.art.h ? esc(it.art.h) + ' · ' : '') + (it.art.c || 0) + ' 字</div>';
    }
    $('naiSrc').innerHTML = '<div class="naimeta">' + esc(App.fmtDate(it.ts)) + ' · ' + esc(it.type) +
      ' · ' + App.wordCount(it.text || '') + ' 字' +
      (it.imgs && it.imgs.length ? ' · ' + it.imgs.length + ' 图' : '') + '</div>' +
      artLine +
      '<div class="naitext">' + esc(brief || '（这条没有文字）') + '</div>';
  }

  function setBtns(on){
    ['naiReplace', 'naiAppend', 'naiNew', 'naiCopy'].forEach(function(id){
      var el = $(id);
      if (el) el.className = 'naibtn' + (on ? '' : ' busy');
    });
  }

  function apply(how){
    var it = cur && App.Store.get(cur.noteId);
    if (!it || !cur.out || cur.busy) return;
    var r = applyText(it, cur.out, how);
    if (!r) return;
    if (how === 'replace') {
      App.Store.update(it.id, { text: r.text });
      toast('正文换成 AI 的结果了');
      close();
    } else if (how === 'append') {
      App.Store.update(it.id, { text: r.text });
      toast('追加到末尾了');
      close();
    } else if (how === 'new') {
      var now = Date.now();
      App.Store.add({ id: App.uid(), ts: now, mt: now, type: r.newNote.type, text: r.newNote.text,
        tags: r.newNote.tags, imgs: [], audios: [], links: [], pin: false });
      toast('存成新笔记了，末尾链回原文');
      close();
    }
  }

  function close(){ hidePanel('naiview'); cur = null; }

  /* ---------- 管理提示词 ---------- */
  var editId = null, armDel = false, editScope = 'note', editAsk = 'auto', pmScope = 'note';

  /* 动手前先问两句：自动 / 一定先问 / 不问 */
  function renderAskMode(){
    var box = $('pemAsk');
    if (!box) return;
    Array.prototype.forEach.call(box.children, function(el){
      var on = el.getAttribute('data-ak') === editAsk;
      el.className = 'chip' + (on ? ' on' : '');
    });
    var tip = $('pemAskTip');
    if (tip) tip.textContent = editAsk === 'on' ? '每次先问 2~3 句'
      : (editAsk === 'off' ? '从来不问' : '信息不够才问');
  }

  /* ---------- 「让 AI 写提示词」：按用途给不同的写作要求 ---------- */
  function genSys(scope){
    if (scope === 'sel') {
      return '你是提示词工程师，给「BanNote」的「选中解释」写一段中文提示词。' +
        '用户会给方法名字和他想要的效果；你写的提示词之后会跟「用户在笔记或文章里选中的一小段文字」一起发给 AI，' +
        '结果会显示给他看，也能存成新笔记。要求：说清要产出什么（解释/翻译/展开/对比…）、按什么结构组织、' +
        '多长、不要什么（不要客套、不要复述原文、不确定的别编）。只输出提示词正文，不要解释、不要加前后缀、不要用代码块，200-400 字。';
    }
    if (scope === 'write') {
      return '你是提示词工程师，给「BanNote」的「编辑器帮写」写一段中文提示词。' +
        '用户会给方法名字和他想要的效果；你写的提示词之后会跟「用户正在写的一段文字」一起发给 AI，' +
        'AI 的输出会直接回到他的正文里。要求：说清怎么改、保留什么（原意、数字、人名、链接）、' +
        '不要做什么（不要加原文没有的观点、不要解释、不要写开场白）、长度怎么控制。' +
        '只输出提示词正文，不要解释、不要加前后缀、不要用代码块，200-400 字。';
    }
    return '你是提示词工程师，给「BanNote」的「笔记处理」写一段中文提示词。' +
      '用户会给方法名字和他想要的效果；你写的提示词之后会跟「用户的一条完整笔记」一起发给 AI，' +
      '产出会是一份成品（方案、评估、要点、格式整理之类）。要求：说清要产出什么、从哪些角度切入、' +
      '输出用什么结构、有什么注意事项；允许 AI 下判断、指出问题、必要时反驳原文；不要编造原文没有的事实。' +
      '只输出提示词正文，不要解释、不要加前后缀、不要用代码块，200-500 字。';
  }

  function genUser(name, desc, idea, scope){
    return '方法名字：' + (name || '（没写，你按想法起个合适的）') +
      '\n用在哪：' + (scope === 'write' ? '编辑器帮写（改用户正在写的一段文字）'
        : (scope === 'sel' ? '选中解释（解释用户选中的一小段文字）' : '长按处理一条笔记（产出成品）')) +
      (desc ? '\n一句话说明：' + desc : '') +
      '\n我的想法 / 想要的效果：' + (idea || '（没写，你按名字理解）');
  }

  /* 模型偶尔会套代码块或写「提示词：」，剥掉 */
  function cleanPrompt(s){
    s = String(s == null ? '' : s).trim();
    s = s.replace(/^```[a-zA-Z]*\s*/, '').replace(/```\s*$/, '').trim();
    s = s.replace(/^(提示词|prompt)\s*[:：]\s*/i, '');
    return s;
  }

  function genPrompt(){
    var name = $('pemName').value.trim();
    var desc = $('pemDesc').value.trim();
    var idea = $('pemIdea').value.trim();
    var out = $('pemGenOut');
    if (!name && !idea) { toast('先写个名字，或者写一句想要的效果'); return; }
    var btn = $('pemGenBtn');
    if (btn.className.indexOf('busy') >= 0) return;
    btn.className = 'alink busy';
    out.className = 'aihint';
    out.textContent = '正在写提示词…';
    App.AI.chat(genSys(editScope), genUser(name, desc, idea, editScope), 1200, function(err, content){
      btn.className = 'alink';
      if (err) {
        out.className = 'aihint';
        out.textContent = err;
        return;
      }
      var p = cleanPrompt(content);
      if (!p) { out.textContent = '模型没写出来，换个说法再试'; return; }
      $('pemPrompt').value = p;
      out.textContent = '✓ 写好了，不满意可以直接改，或者再点一次';
    });
  }

  function renderScope(){
    var box = $('pemScope');
    if (!box) return;
    Array.prototype.forEach.call(box.children, function(el){
      var on = el.getAttribute('data-sc') === editScope;
      el.className = 'chip' + (on ? ' on' : '');
    });
  }

  function openManage(scope){
    closePick();
    if (scope) pmScope = scope;
    renderManage();
    showPanel('pmview');
  }
  var SCOPE_TIP = {
    note: '这些就是长按笔记 →「AI 处理」里能选的方法。点一行改名字、说明和提示词。',
    write: '这些是编辑器底栏 ✦ 里能选的方法，用来改你正在写的那段字。',
    sel: '这些是选中文字后小条里出现的方法，按它解释/翻译你选中的那一小段。'
  };
  function renderManage(){
    var bars = $('pmScopeBar');
    if (bars) {
      Array.prototype.forEach.call(bars.children, function(el){
        var on = el.getAttribute('data-pms') === pmScope;
        el.className = 'chip' + (on ? ' on' : '');
      });
    }
    var tip = $('pmTip');
    if (tip) tip.textContent = SCOPE_TIP[pmScope] || SCOPE_TIP.note;
    var L = App.Prompts.list(pmScope);
    $('pmList').innerHTML = L.map(function(p){
      return '<div class="trow" data-pm2="' + esc(p.id) + '">' +
        '<span class="tname">' + esc(p.n) + '</span>' +
        '<span class="grow"></span><span class="tn">' + esc(p.desc || '') + '</span></div>';
    }).join('') || '<div class="empty">这一组还没有方法，点右上「＋ 新建」</div>';
  }
  function openEdit(id, scope){
    var p = id ? App.Prompts.get(id) : null;
    editId = p ? p.id : null;
    editScope = p ? p.scope : (scope || pmScope || 'note');
    armDel = false;
    $('pemTitle').textContent = p ? '改处理方法' : '新处理方法';
    $('pemName').value = p ? p.n : '';
    $('pemDesc').value = p ? (p.desc || '') : '';
    $('pemIdea').value = p ? (p.idea || '') : '';
    $('pemPrompt').value = p ? p.prompt : '';
    editAsk = p ? (p.ask || 'auto') : 'auto';
    renderAskMode();
    $('pemGenOut').textContent = '';
    $('pemDelRow').style.display = p ? 'flex' : 'none';
    $('pemDel').textContent = '删除';
    renderScope();
    showPanel('pmedit');
    setTimeout(function(){ try { $('pemName').focus(); } catch(e) {} }, 120);
  }
  function closeEdit(){ hidePanel('pmedit'); editId = null; }

  function saveEdit(){
    var o = { n: $('pemName').value, desc: $('pemDesc').value, idea: $('pemIdea').value,
      prompt: $('pemPrompt').value, scope: editScope, ask: editAsk };
    var r = editId ? App.Prompts.update(editId, o) : App.Prompts.add(o);
    if (r.err) { toast(r.err); return; }
    toast(editId ? '改好了' : '加好了');
    closeEdit(); renderManage(); renderPick();
  }

  function delEdit(){
    if (!editId) return;
    if (!armDel) { armDel = true; $('pemDel').textContent = '真的删？'; return; }
    var r = App.Prompts.remove(editId);
    if (r.err) { toast(r.err); return; }
    toast('删了');
    closeEdit(); renderManage(); renderPick();
  }

  function init(){
    $('napick').onclick = function(ev){
      var mask = ev.target.closest ? ev.target.closest('.mask') : null;
      if (mask) { closePick(); return; }
      var mg = ev.target.closest ? ev.target.closest('[data-pm]') : null;
      if (mg) { openManage('note'); return; }
      var row = ev.target.closest ? ev.target.closest('[data-pid]') : null;
      if (row) run(row.getAttribute('data-pid'));
    };

    $('naiClose').onclick = close;
    $('naiReplace').onclick = function(){ apply('replace'); };
    $('naiAppend').onclick = function(){ apply('append'); };
    $('naiNew').onclick = function(){ apply('new'); };
    $('naiCopy').onclick = function(){
      if (!cur || !cur.out) return;
      XB.copy(cur.out);
      toast('复制了');
    };
    $('naiGo').onclick = answer;
    $('naiSkip').onclick = skip;

    /* 追问卡：点选项是单选，再点一下取消 */
    $('naiQ').onclick = function(ev){
      var c = ev.target.closest ? ev.target.closest('.chip[data-o]') : null;
      if (!c || !cur || cur.stage !== 'ask') return;
      var card = c.closest ? c.closest('.nq') : null;
      var i = card ? +card.getAttribute('data-qi') : -1;
      if (i < 0) return;
      var v = c.getAttribute('data-o');
      var was = cur.picks[i] === v;
      cur.picks[i] = was ? '' : v;
      var opts = card.querySelectorAll ? card.querySelectorAll('.chip') : [];
      Array.prototype.forEach.call(opts, function(x){
        x.className = 'chip' + (!was && x.getAttribute('data-o') === v ? ' on' : '');
      });
    };

    /* 记住条：勾选 / 全记 / 存进我的资料 */
    $('naiMemo').onclick = function(ev){
      if (!cur || !cur.memo) return;
      var t = ev.target;
      if (t.closest && t.closest('#nmAll')) {
        cur.memo.forEach(function(m){ m.on = true; });
        paintMemo();
        return;
      }
      if (t.closest && t.closest('#nmSave')) { saveMemo(); return; }
      var row = t.closest ? t.closest('[data-mn]') : null;
      if (!row) return;
      var i = +row.getAttribute('data-mn');
      if (!cur.memo[i]) return;
      cur.memo[i].on = !cur.memo[i].on;
      paintMemo();
    };

    $('pmClose').onclick = function(){ hidePanel('pmview'); };
    $('pmScopeBar').onclick = function(ev){
      var el = ev.target.closest ? ev.target.closest('[data-pms]') : null;
      if (!el) return;
      pmScope = el.getAttribute('data-pms');
      renderManage();
    };
    $('pmAdd').onclick = function(){ openEdit('', pmScope); };
    $('pmReset').onclick = function(){
      var n = App.Prompts.resetBuiltins();
      toast(n ? '补回 ' + n + ' 条内置' : '内置的都在');
      renderManage(); renderPick();
    };
    if (App.Sort) App.Sort.bind($('pmList'), {
      row: '.trow[data-pm2]', key: 'data-pm2', hold: 420,
      onDrop: function(order){ App.Prompts.reorderIn(pmScope, order); renderManage(); }
    });

    $('pmList').onclick = function(ev){
      var row = ev.target.closest ? ev.target.closest('[data-pm2]') : null;
      if (row) openEdit(row.getAttribute('data-pm2'));
    };

    $('pemClose').onclick = closeEdit;
    $('pemSave').onclick = saveEdit;
    $('pemDel').onclick = delEdit;
    $('pemGenBtn').onclick = genPrompt;
    $('pemScope').onclick = function(ev){
      var el = ev.target.closest ? ev.target.closest('[data-sc]') : null;
      if (!el) return;
      editScope = el.getAttribute('data-sc');
      renderScope();
    };
    if ($('pemAsk')) $('pemAsk').onclick = function(ev){
      var el = ev.target.closest ? ev.target.closest('[data-ak]') : null;
      if (!el) return;
      editAsk = el.getAttribute('data-ak');
      renderAskMode();
    };
  }

  App.NoteAI = {
    init: init, pick: pick, close: close, run: run, openManage: openManage,
    _sys: sys, _user: userMsg, _apply: applyText, _closeEdit: closeEdit,
    _ask: parseAsk, _looks: looksLikeAsk, _memo: splitMemo, _ab: askBlock,
    _closePick: closePick, _renderPick: renderPick, _renderManage: renderManage,
    _genSys: genSys, _genUser: genUser, _clean: cleanPrompt, _gen: genPrompt
  };
})(window.App = window.App || {});
