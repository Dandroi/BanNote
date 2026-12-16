/* BanNote · 60-insight —— AI 洞察
   范围选择、视角 CRUD、流式跑报告、报告历史、引用弹窗、洞察长图。
   报告绝不写进 memo.jsonl：单独存 insights.json（Store.writeJson）。 */
(function(App){
  'use strict';
  var S = App.State;
  var $ = App.$, esc = App.esc, toast = App.toast, fmtDate = App.fmtDate;
  var bindLong = App.bindLong, showPanel = App.showPanel, hidePanel = App.hidePanel;
  var tagList = App.Tags.list, hasTag = App.Tags.has;
  var wrapText = App.Draw.wrapText, zebraBand = App.Draw.zebraBand;

  var insLoaded = false, insCur = null, insBusy = false;
  var edCur = null, edDelArmed = 0;
  var curReportText = '', curReportIds = [], curReportTs = 0, curReportId = '', curReportPrompt = '';
  var insShareTheme = 'light', insShareData = null;
  var INS_COLORS = ['#ff9ec4','#8aa2ff','#5fd3c4','#ffb454','#c297ff','#9ad46b','#ff7b8a'];

  var INS_BUILTIN = [
    { id:'b1', name:'默认洞察', color:'#8aa2ff',
      desc:'找出笔记里反复出现的主题和没意识到的联系',
      prompt:'通读这些笔记，找出反复出现的主题（同一个念头以不同说法反复出现），并摘出每条主题下最有代表性的原话。然后单独列一节「你可能没意识到的联系」，指出两条以上跨主题的关联，说明它们为什么相关。最后用两三句话判断：这些笔记整体在往什么方向走。' },
    { id:'b2', name:'价值澄清', color:'#ff9ec4',
      desc:'从笔记里找出你真正看重的东西，从混乱回到重点',
      prompt:'从笔记里推断这个人真正在意什么：把出现最频繁的「在意点」列出来，每一条都要有原话作依据；区分「嘴上说的」和「实际花时间精力的」；指出其中互相冲突的两个价值，并说明冲突具体表现在什么事上；最后帮他排出前三个真正的优先项。' },
    { id:'b3', name:'逆向思考', color:'#5fd3c4',
      desc:'倒过来看：怎样才能把这件事搞砸',
      prompt:'先识别笔记里反复出现的目标或困境，然后用逆向思维：假设要彻底把这件事搞砸，会怎么做？列出五到七条具体做法，每条对照笔记里的现有行为，标出他其实已经在做哪几条（用原话作证）。最后给出反过来的对策：只要停止哪些做法、改成哪些做法。' },
    { id:'b4', name:'二阶思考', color:'#ffb454',
      desc:'顺着笔记里的做法往下推一步，看见被忽略的后果',
      prompt:'找出笔记里正在做的关键选择或做法，对每一条往下推两步：第一步的直接后果、第二步的连锁后果（包括对自己的时间精力、对别人的感受、对长期状态）。指出哪一条的二阶后果是他没意识到的。用「如果继续这样 → 半年后大概会怎样」的形式收尾。' },
    { id:'b5', name:'思维陷阱', color:'#c297ff',
      desc:'找出最突出的一个思维陷阱，给你马上能用的破解句',
      prompt:'从笔记里找出最突出的一种思维偏误（比如灾难化、非黑即白、读心术、应该式、以偏概全），用 2-3 条原话作为证据，说明它通常出现在什么场景。然后给出一句可以默念的反问句，帮助在下次出现时打断它。最后指出这种思维方式目前给他带来的最大代价。' },
    { id:'b6', name:'性格推断', color:'#9ad46b',
      desc:'从笔记推断性格倾向，每一维都给证据',
      prompt:'从笔记的语言习惯、关注点、情绪模式和做事方式推断这个人的性格倾向。挑三个最明显的维度（比如外向/内向、具体/抽象、计划/随性、理性/感性这类），每个维度都要给出 2 条以上原话作为证据，并说明结论的置信度（高/中/低）。不要下定论，用「看起来更接近」这种措辞。' }
  ];

  var INS_THEMES = {
    light: { bg:'#fbfaf8', band:'rgba(110,196,190,.34)', accent:'#33b3ac', date:'#9aa0ab',
             title:'#1b1f26', body:'#33383f', dot:'rgba(110,196,190,.55)', dot2:'rgba(150,160,255,.45)',
             foot:'#f4f1ee', brand:'#d4487a', meta:'#9aa0ab' },
    dark:  { bg:'#0d1017', band:'rgba(255,158,196,.26)', accent:'#7fe0d9', date:'#78829a',
             title:'#f2f5fa', body:'#dfe4ee', dot:'rgba(127,224,217,.5)', dot2:'rgba(150,160,255,.4)',
             foot:'#11151e', brand:'#ff9ec4', meta:'#6b7488' }
  };

  function insLoad(){
    try {
      var o = App.Store.readJson('insights.json', null);
      if (o && typeof o === 'object') {
        S.ins.views = Array.isArray(o.views) ? o.views : [];
        S.ins.last = (o.last && typeof o.last === 'object') ? o.last : {};
        S.ins.runs = Array.isArray(o.runs) ? o.runs : [];
        S.ins.tags = Array.isArray(o.tags) ? o.tags : [];
        S.ins.budget = (typeof o.budget === 'number' && o.budget >= 4000) ? o.budget : 24000;
        S.ins.range = o.range || 'all';
        // 老版本只有一个标签：'tag:xxx'，迁成多选
        if (typeof S.ins.range === 'string' && S.ins.range.indexOf('tag:') === 0) {
          S.ins.tags = [S.ins.range.slice(4)];
          S.ins.range = 'tag';
        }
        if (['all','7d','30d','tag'].indexOf(S.ins.range) < 0) S.ins.range = 'all';
      }
    } catch(e) {}
    if (!S.ins.views.length) {
      S.ins.views = INS_BUILTIN.map(function(b){
        return {id:b.id, name:b.name, desc:b.desc, prompt:b.prompt, color:b.color, builtin:true};
      });
      insSave();
      return;
    }
    // 补上后来新增的内置视角，不动用户自己的
    INS_BUILTIN.forEach(function(b){
      var has = false;
      S.ins.views.forEach(function(v){ if (v.id === b.id) has = true; });
      if (!has) S.ins.views.unshift({id:b.id, name:b.name, desc:b.desc, prompt:b.prompt, color:b.color, builtin:true});
    });
  }

  function insSave(){ App.Store.writeJson('insights.json', S.ins); }

  var BUDGETS = [24000, 48000, 96000, 240000];

  function rangeLabel(){
    if (S.ins.range === '7d') return '最近 7 天';
    if (S.ins.range === '30d') return '最近 30 天';
    if (S.ins.range === 'tag') {
      var ts = S.ins.tags || [];
      return ts.length ? ts.map(function(t){ return '#' + t; }).join(' ') : '按标签（还没选）';
    }
    return '全部笔记';
  }

  function pickInsNotes(){
    var arr = S.items.slice().sort(function(a,b){ return b.ts - a.ts; });
    var now = Date.now();
    if (S.ins.range === '7d') arr = arr.filter(function(it){ return now - it.ts <= 7*86400000; });
    else if (S.ins.range === '30d') arr = arr.filter(function(it){ return now - it.ts <= 30*86400000; });
    else if (S.ins.range === 'tag') {
      var ts = S.ins.tags || [];
      if (ts.length) {
        arr = arr.filter(function(it){
          for (var i = 0; i < ts.length; i++) if (hasTag(it, ts[i])) return true;
          return false;
        });
      } else {
        arr = [];
      }
    }
    arr = arr.filter(function(it){ return (it.text || '').trim(); });   // 空笔记不算进来
    var budget = S.ins.budget || 24000;
    var out = [], chars = 0, cut = 0;
    arr.forEach(function(it){
      var t = App.Link.plain(it.text).trim();
      if (t.length > 500) t = t.slice(0, 500) + '…';
      if (chars + t.length > budget) { cut++; return; }
      chars += t.length;
      out.push({it: it, text: t});
    });
    return { notes: out, total: arr.length, chars: chars, cut: cut, budget: budget };
  }

  function renderInsWho(){
    var s = App.Profile.summary();
    $('insWho').textContent = s ? '分析对象：' + s : '还没填你的资料，报告里只能管你叫「你」';
  }

  function renderInsRange(){
    var opts = [{k:'all', n:'全部'}, {k:'7d', n:'最近 7 天'}, {k:'30d', n:'最近 30 天'}, {k:'tag', n:'按标签'}];
    $('insRange').innerHTML = opts.map(function(o){
      return '<span class="chip' + (S.ins.range === o.k ? ' on' : '') + '" data-r="' + o.k + '">' + o.n + '</span>';
    }).join('');

    var showTags = (S.ins.range === 'tag');
    $('insTags').style.display = showTags ? 'flex' : 'none';
    if (showTags) {
      var list = tagList();
      $('insTags').innerHTML = list.length ? list.map(function(t){
        var on = (S.ins.tags || []).indexOf(t.t) >= 0;
        return '<span class="chip' + (on ? ' on' : '') + '" data-t="' + esc(t.t) + '">#' + esc(t.t) +
          '<i class="cnt">' + t.n + '</i></span>';
      }).join('') : '<span class="aihint" style="margin:0">还没有标签</span>';
    }

    var b = S.ins.budget || 24000;
    $('insBudgetNote').textContent = '现在是 ' + (b >= 240000 ? '不限（按 24 万算）' : (b / 10000) + ' 万字以内');
    $('insBudget').innerHTML = BUDGETS.map(function(x){
      return '<span class="chip' + (b === x ? ' on' : '') + '" data-b="' + x + '">' +
        (x >= 240000 ? '不限' : (x / 10000) + ' 万') + '</span>';
    }).join('');

    var ns = pickInsNotes();
    var t = ns.notes.length + ' / ' + ns.total + ' 条 · ' + ns.chars + ' 字';
    if (ns.cut) t += '（还有 ' + ns.cut + ' 条排不进字数上限）';
    $('insRangeNote').textContent = t;
  }

  function renderInsList(){
    $('insList').innerHTML = S.ins.views.map(function(v){
      var d = v.desc || (v.prompt || '').replace(/\s+/g, ' ').slice(0, 40) || '还没有描述';
      return '<div class="ivcard" data-id="' + esc(v.id) + '">' +
        '<div class="ivic" style="background:' + v.color + '2b;color:' + v.color + '">' + esc(v.name.slice(0, 1)) + '</div>' +
        '<div class="ivbody"><div class="ivname">' + esc(v.name) +
        '<span class="ivby">' + (v.builtin ? '小斑' : '自己') + '</span></div>' +
        '<div class="ivdesc">' + esc(d) + '</div></div>' +
        '<div class="ivgo">›</div></div>';
    }).join('');
    Array.prototype.forEach.call($('insList').querySelectorAll('.ivcard'), function(el){
      var id = el.getAttribute('data-id'), v = null;
      S.ins.views.forEach(function(x){ if (x.id === id) v = x; });
      if (!v) return;
      el.onclick = function(){ openRun(v); };
      App.bindLong(el, function(){ openEdit(v); });
    });
  }

  function openIns(){
    if (!insLoaded) { insLoad(); insLoaded = true; }
    renderInsRange(); renderInsList(); renderInsWho();
    showPanel('insview');
    App.Drawer.close();
  }

  function findView(id){
    var r = null;
    S.ins.views.forEach(function(v){ if (v.id === id) r = v; });
    return r;
  }

  function updateRunMeta(extra){
    var ns = pickInsNotes();
    $('runMeta').textContent = '范围：' + rangeLabel() + ' · 这次喂 ' + ns.notes.length + ' / ' + ns.total + ' 条' +
      (extra ? ' · ' + extra : '');
  }

  function openRun(v){
    insCur = v;
    $('runTitle').textContent = v.name;
    $('runDesc').value = v.desc || '';
    $('runPrompt').value = v.prompt || '';
    $('runSaved').textContent = '';
    $('runGo').textContent = '开始洞察';
    $('runGo').className = 'primary';
    updateRunMeta();
    showPanel('insrun');
  }

  /** 详情页里改的描述/提示词，离开输入框就存进视角 */
  function saveRunEdit(silent){
    if (!insCur) return false;
    var v = findView(insCur.id);
    if (!v) return false;
    var d = $('runDesc').value.trim(), p = $('runPrompt').value.trim();
    if (v.desc === d && v.prompt === p) return false;
    v.desc = d; v.prompt = p;
    insSave();
    if (!silent) {
      $('runSaved').textContent = '已存进视角';
      renderInsList();
    }
    return true;
  }

  function startRun(){
    if (!insCur || insBusy) return;
    saveRunEdit(true);
    var v = insCur;
    var pick = pickInsNotes();
    var notes = pick.notes;
    if (!notes.length) {
      toast((S.ins.range === 'tag' && !(S.ins.tags || []).length)
        ? '「按标签」还没选标签，先回上一页点几个'
        : '这个范围里没有能分析的笔记，换个范围或把字数上限调大');
      return;
    }
    var chars = pick.chars;
    var ids = notes.map(function(x){ return x.it.id; });
    curReportPrompt = $('runPrompt').value.trim() || v.prompt || '';
    var descUsed = $('runDesc').value.trim() || v.desc || '';

    insBusy = true;
    $('runGo').textContent = '分析中…';
    $('runGo').className = 'primary busy';

    // 单独的结果页：提示词那页不跟报告挤在一起
    $('resTitle').textContent = v.name;
    $('resMeta').textContent = '范围：' + rangeLabel() + ' · ' + notes.length + ' 条 · ' + chars + ' 字';
    $('resThink').className = 'aiout';
    $('resThink').textContent = '';
    $('resOut').className = 'aiout on raw';   // 流式期间按原文显示，跑完再渲染 markdown
    $('resOut').textContent = '';
    $('resActs').style.display = 'none';
    $('resChat').style.display = 'none';
    showPanel('insresult');

    var sys = App.Profile.forPrompt() +
      '你是一个笔记洞察助手，帮用户从自己写的碎片笔记里看出他自己没看见的东西。\n' +
      '这次使用的视角是「' + v.name + '」。\n' +
      (descUsed ? '这个视角想让 AI 关注：' + descUsed + '\n' : '') +
      '\n【视角提示词】\n' + (curReportPrompt || '（没写，你就按视角名字自己判断）') + '\n' +
      '\n【通用要求】\n' +
      '1. 只依据给出的笔记，不要编造笔记里没有的事；\n' +
      '2. 观点要用原笔记的短句作依据（引号标出）；\n' +
      '3. 用中文，小标题 + 短段落，别写成流水账，别写客套话；\n' +
      '4. 引用依据时用方括号写编号，比如 [37]，编号就是输入里每条开头的数字，不要自己编，也不要写成 **37** 这种加粗形式；\n' +
      '5. 结尾给一条「今天就能做的一件小事」。';
    var user = '以下是 ' + notes.length + ' 条笔记（时间倒序，每条开头是编号）：\n\n' +
      notes.map(function(x, i){
        return '[' + (i + 1) + '] ' + fmtDate(x.it.ts) + ' ' + x.it.type + '\n' + x.text;
      }).join('\n\n');

    var acc = '', t0 = Date.now();
    App.AI.stream(sys, user, 0, {
      think: function(all){
        $('resThink').className = 'aiout on';
        $('resThink').textContent = all;
        $('resThink').scrollTop = $('resThink').scrollHeight;
      },
      chunk: function(all){
        acc = all;
        $('resOut').textContent = all;
        var box = $('resOut').parentNode;
        if (box && box.scrollTop !== undefined) box.scrollTop = box.scrollHeight;
      },
      done: function(err, full, ms, meta){
        insBusy = false;
        $('runGo').className = 'primary';
        $('runGo').textContent = '开始洞察';
        if (err) {
          $('resOut').className = 'aiout on err';
          $('resOut').textContent = err;
          return;
        }
        var text = full || acc;
        renderReport(text, ids, 'ok', Date.now());
        $('resActs').style.display = 'flex';
        $('resChat').style.display = 'block';
        var note = '';
        if (meta && meta.onlyThink) note = ' · 模型只给了思考没写正文（换个大 max_tokens 或直接换模型）';
        else if (meta && meta.finish === 'length') note = ' · 被 max_tokens 截断了';
        $('resMeta').textContent = '范围：' + rangeLabel() + ' · ' + notes.length + ' 条 · ' +
          ((ms || (Date.now() - t0)) / 1000).toFixed(1) + 's' + note;
        if (!(meta && meta.onlyThink)) {
          var h = pushRun(v, text, ids, rangeLabel(), notes.length, curReportPrompt);
          curReportId = h.id;
          toast('已存进报告历史');
        }
      }
    });
  }

  function pushRun(v, text, ids, range, noteCount, prompt){
    S.ins.runs = S.ins.runs || [];
    var h = {
      id: 'h' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      viewId: v.id, viewName: v.name, color: v.color || '#8aa2ff', prompt: prompt || '',
      ts: Date.now(), range: range, noteCount: noteCount || 0,
      ids: ids || [], text: text
    };
    S.ins.runs.unshift(h);
    if (S.ins.runs.length > 30) S.ins.runs.length = 30;
    insSave();
    return h;
  }

  function renderHist(){
    var rs = S.ins.runs || [];
    if (!rs.length) {
      $('histList').innerHTML = '<div class="demit">还没有报告，跑一次就会留在这儿</div>';
      return;
    }
    $('histList').innerHTML = rs.map(function(h){
      var col = h.color || '#8aa2ff';
      return '<div class="ivcard" data-id="' + esc(h.id) + '">' +
        '<div class="ivic" style="background:' + col + '2b;color:' + col + '">' + esc((h.viewName || '?').slice(0, 1)) + '</div>' +
        '<div class="ivbody"><div class="ivname">' + esc(h.viewName) + '</div>' +
        '<div class="ivdesc">' + esc(fmtDate(h.ts) + ' · ' + (h.range || '') + ' · ' + (h.noteCount || 0) + ' 条') + '</div></div>' +
        '<div class="ivgo">›</div></div>';
    }).join('');
    Array.prototype.forEach.call($('histList').querySelectorAll('.ivcard'), function(el){
      var id = el.getAttribute('data-id'), h = null;
      S.ins.runs.forEach(function(x){ if (x.id === id) h = x; });
      if (!h) return;
      el.onclick = function(){ openRunHistory(h); };
      App.bindLong(el, function(){
        if (!confirm('删掉这条报告？')) return;
        S.ins.runs = S.ins.runs.filter(function(x){ return x.id !== h.id; });
        insSave(); renderHist();
      });
    });
  }

  function openHist(){
    renderHist();
    showPanel('inshist');
  }

  function openRunHistory(h){
    var v = findView(h.viewId);
    insCur = { id: h.viewId, name: h.viewName, color: h.color };
    curReportPrompt = h.prompt || (v ? v.prompt : '') || '';
    $('resTitle').textContent = h.viewName;
    $('resMeta').textContent = '历史报告 · ' + fmtDate(h.ts) +
      (h.range ? ' · ' + h.range : '') + ' · ' + (h.noteCount || 0) + ' 条';
    $('resThink').className = 'aiout';
    $('resThink').textContent = '';
    renderReport(h.text, h.ids || [], 'ok', h.ts);
    curReportId = h.id;
    $('resActs').style.display = 'flex';
    $('resChat').style.display = 'block';
    $('resOut').parentNode.scrollTop = 0;
    hidePanel('inshist');
    showPanel('insresult');
  }

  function renderReport(text, ids, cls, ts){
    curReportText = text || '';
    curReportIds = ids || [];
    curReportTs = ts || Date.now();
    var o = $('resOut');
    o.className = 'aiout on' + (cls ? ' ' + cls : '');
    // 引用编号：模型有时写 [37]，有时写成 **37**，两种都认；正文交给 App.MD 渲染
    function cite(m, n){
      var k = parseInt(n, 10);
      if (k >= 1 && k <= curReportIds.length) {
        return '<span class="cite" data-n="' + k + '">' + k + '</span>';
      }
      return m;
    }
    o.innerHTML = App.MD.html(curReportText, cite);
  }

  function jumpToNote(n){
    var id = curReportIds[n - 1], it = null;
    S.items.forEach(function(x){ if (x.id === id) it = x; });
    hidePanel('insedit');
    hidePanel('insrun');
    hidePanel('insview');
    if (!it) { toast('这条笔记已经不在了'); return; }
    if (!App.List.focus(it.id)) App.Drawer.showPeek(it);
  }

  function openCite(n){
    var id = curReportIds[n - 1], it = null;
    S.items.forEach(function(x){ if (x.id === id) it = x; });
    if (!it) { toast('这条笔记已经不在了'); return; }
    var meta = fmtDate(it.ts) + ' · ' + it.type;
    if (it.tags && it.tags.length) meta += ' · ' + it.tags.map(function(t){ return '#' + t; }).join(' ');
    $('cpMeta').textContent = meta;
    $('cpText').textContent = it.text || '（没有文字）';
    $('citepop').setAttribute('data-n', n);
    $('citepop').className = 'on';
  }

  function mdPlain(t){
    return String(t || '')
      .replace(/\r/g, '')
      .replace(/^#{1,6}\s*/gm, '')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/^\s*[-*+]\s+/gm, '· ')
      .replace(/^\s*>\s?/gm, '')
      .replace(/\[(\d{1,3})\]/g, '〔$1〕');
  }

  /* 按块排版：给分享图算 y 坐标，每个 item 一行，标题/列表/引用各有字号与缩进 */
  function layoutBody(ctx, bs, FS, LH, maxW){
    var items = [], y = 0;
    bs.forEach(function(b){
      if (b.t === 'hr') {
        items.push({ t: 'hr', y: y, fs: FS, indent: 0, bold: false, text: '' });
        y += Math.round(LH * 0.9);
        return;
      }
      if (!b.text) { y += Math.round(LH * 0.42); return; }
      var fs = FS, lh = LH, indent = 0, bold = false, n = 0;
      if (b.t === 'h') {
        n = b.n;
        fs = Math.round(FS * (n === 1 ? 1.32 : n === 2 ? 1.18 : 1.06));
        lh = Math.round(LH * (n === 1 ? 1.28 : 1.12));
        bold = true;
        y += Math.round(LH * 0.5);
      } else if (b.t === 'li') {
        indent = Math.round(FS * 0.95);
      } else if (b.t === 'q' || b.t === 'code') {
        indent = Math.round(FS * 0.5);
      }
      ctx.font = (bold ? '600 ' : '') + fs + 'px sans-serif';
      var bulletW = b.t === 'li' ? Math.round(FS * 0.95) : 0;
      var lines = App.Draw.wrapText(ctx, b.text, maxW - indent - bulletW);
      lines.forEach(function(l, i){
        items.push({
          t: b.t, n: n, y: y + i * lh, fs: fs, bold: bold, indent: indent,
          bullet: (b.t === 'li' && i === 0) ? (b.bullet || '•') : '', text: l
        });
      });
      y += lines.length * lh;
      if (b.t === 'h') y += Math.round(LH * 0.3);
    });
    return { items: items, h: y };
  }

  function drawInsight(data, themeName){
    try {
      var T = INS_THEMES[themeName] || INS_THEMES.light;
      var W = 1080, PAD = 80, HEAD = 470, FOOT = 190, MAXH = 22000;
      var SIZES = [[34,58],[30,52],[27,47],[24,42],[20,35],[17,30]];
      var cv = document.createElement('canvas');
      var ctx = cv.getContext('2d');
      var bs = App.MD.blocks(data.text || '');
      var laid = { items: [], h: 0 }, FS = 34, LH = 58, H = 0;
      for (var si = 0; si < SIZES.length; si++) {
        FS = SIZES[si][0]; LH = SIZES[si][1];
        laid = layoutBody(ctx, bs, FS, LH, W - PAD * 2);
        H = HEAD + laid.h + FOOT;
        if (H <= MAXH) break;
      }
      if (H > MAXH) {
        // 极长报告：缩到最小还超，才截断
        var maxY = MAXH - HEAD - FOOT;
        laid.items = laid.items.filter(function(it){ return it.y < maxY - LH * 2; });
        laid.items.push({ t: 'p', n: 0, y: maxY - LH, fs: FS, bold: false, indent: 0, bullet: '',
          text: '……（太长了，剩下的在 App 里看）' });
        H = MAXH;
      }
      cv.width = W; cv.height = H;
      ctx = cv.getContext('2d');

      ctx.fillStyle = T.bg;
      ctx.fillRect(0, 0, W, H);
      App.Draw.zebraBand(ctx, W, 0, 18, T.band);

      // 右上角淡淡的点阵
      for (var r = 0; r < 7; r++) {
        for (var c = 0; c < 6; c++) {
          var dx = W - PAD - 6 * 34 + c * 34, dy = 120 + r * 34;
          var a = 1 - (r + c) / 12;
          ctx.beginPath();
          ctx.arc(dx, dy, 5, 0, Math.PI * 2);
          ctx.fillStyle = (c % 2 ? T.dot2 : T.dot);
          ctx.globalAlpha = Math.max(0.08, a * 0.6);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;

      var y = 118;
      ctx.fillStyle = T.accent;
      ctx.beginPath();
      ctx.arc(PAD + 11, y - 10, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '600 30px sans-serif';
      ctx.fillText('AI Insight', PAD + 36, y);
      ctx.fillStyle = T.date;
      ctx.font = '26px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(fmtDate(data.ts || Date.now()).slice(0, 10), W - PAD, y);
      ctx.textAlign = 'left';

      y = 256;
      ctx.fillStyle = T.title;
      ctx.font = '600 62px sans-serif';
      var tl = App.Draw.wrapText(ctx, data.name + ' 的洞察报告', W - PAD * 2 - 110);
      tl.forEach(function(l){ ctx.fillText(l, PAD, y); y += 80; });

      y += 46;
      var bodyTop = y;
      laid.items.forEach(function(it){
        if (it.t === 'hr') {
          ctx.fillStyle = T.band;
          ctx.fillRect(PAD, bodyTop + it.y, W - PAD * 2, 2);
          return;
        }
        ctx.font = (it.bold ? '600 ' : '') + it.fs + 'px sans-serif';
        ctx.fillStyle = (it.t === 'h' && it.n <= 2) ? T.title : ((it.t === 'q' || it.t === 'code') ? T.meta : T.body);
        var by = bodyTop + it.y + it.fs * 0.86;
        if (it.bullet) ctx.fillText(it.bullet, PAD, by);
        ctx.fillText(it.text, PAD + it.indent + (it.bullet ? it.fs * 0.95 : 0), by);
      });

      var fy = H - FOOT;
      ctx.fillStyle = T.foot;
      ctx.fillRect(0, fy, W, FOOT);
      ctx.fillStyle = T.band;
      ctx.fillRect(0, fy, W, 2);
      ctx.fillStyle = T.brand;
      ctx.font = '600 36px sans-serif';
      ctx.fillText('BanNote', PAD, fy + 78);
      ctx.fillStyle = T.meta;
      ctx.font = '25px sans-serif';
      ctx.fillText('AI 洞察 · ' + (data.noteCount || 0) + ' 条笔记', PAD, fy + 122);

      insShareData = data;
      App.Share.open(cv.toDataURL('image/png'), function(){
        insShareTheme = (insShareTheme === 'light') ? 'dark' : 'light';
        drawInsight(insShareData, insShareTheme);
      });
    } catch(e) {
      toast('生成分享图失败：' + e);
    }
  }

  function shareInsight(){
    if (!curReportText || !insCur) { toast('还没跑出结果'); return; }
    insShareData = {
      name: insCur.name, text: curReportText,
      ts: curReportTs || Date.now(), noteCount: curReportIds.length
    };
    drawInsight(insShareData, insShareTheme);
  }

  function openEdit(v){
    edCur = v || null;
    edDelArmed = 0;
    $('editTitle').textContent = v ? '改视角' : '新建视角';
    $('edName').value = v ? v.name : '';
    $('edDesc').value = v ? (v.desc || '') : '';
    $('edPrompt').value = v ? (v.prompt || '') : '';
    $('edDel').style.display = (v && !v.builtin) ? 'block' : 'none';
    $('edDel').textContent = '删掉';
    $('edOut').className = 'aiout';
    showPanel('insedit');
  }

  function saveEdit(){
    var name = $('edName').value.trim();
    if (!name) { toast('先起个名字'); return; }
    var desc = $('edDesc').value.trim(), pr = $('edPrompt').value.trim();
    if (edCur) {
      edCur.name = name; edCur.desc = desc; edCur.prompt = pr;
    } else {
      S.ins.views.push({
        id: 'u' + Date.now().toString(36), name: name, desc: desc, prompt: pr,
        color: INS_COLORS[S.ins.views.length % INS_COLORS.length], builtin: false
      });
    }
    insSave(); renderInsList();
    hidePanel('insedit');
    toast('存好了');
  }

  function genPrompt(){
    var name = $('edName').value.trim(), desc = $('edDesc').value.trim();
    if (!name && !desc) { toast('先写个名字或者想法'); return; }
    var btn = $('edGen');
    if (btn.className.indexOf('busy') >= 0) return;
    btn.className = 'alink busy';
    $('edOut').className = 'aiout on';
    $('edOut').textContent = '正在写提示词…';
    var sys = '你是提示词工程师，专门给「笔记洞察」写系统提示词。根据用户给的视角名字和想法，写一段可以直接拿去用的中文提示词：说清楚要分析什么、从什么角度切入、输出要有哪几个部分、有什么注意事项。要具体、可执行，不要空话套话；不要输出任何解释或前后缀，只输出提示词正文，300-600 字。';
    var user = '视角名字：' + name + '\n我对这个视角的想法：' + (desc || '（没写，你按名字理解）');
    App.AI.chat(sys, user, 900, function(err, content){
      btn.className = 'alink';
      if (err) {
        $('edOut').className = 'aiout on err';
        $('edOut').textContent = err;
        return;
      }
      $('edPrompt').value = content.trim();
      $('edOut').className = 'aiout on ok';
      $('edOut').textContent = '✓ 写好了，不满意可以直接改';
    });
  }

  function genRunPrompt(){
    var name = insCur ? insCur.name : '';
    var desc = $('runDesc').value.trim();
    if (!name && !desc) { toast('先在上面写点想法'); return; }
    var btn = $('runGen');
    if (btn.className.indexOf('busy') >= 0) return;
    btn.className = 'alink busy';
    $('runSaved').textContent = '正在写提示词…';
    var sys = '你是提示词工程师，专门给「笔记洞察」写系统提示词。根据用户给的视角名字和想法，写一段可以直接拿去用的中文提示词：说清楚要分析什么、从什么角度切入、输出要有哪几个部分、有什么注意事项。要具体、可执行，不要空话套话；不要输出任何解释或前后缀，只输出提示词正文，300-600 字。';
    var user = '视角名字：' + name + '\n我对这个视角的想法：' + (desc || '（没写，你按名字理解）');
    App.AI.chat(sys, user, 900, function(err, content){
      btn.className = 'alink';
      if (err) { $('runSaved').textContent = ''; toast(err); return; }
      $('runPrompt').value = content.trim();
      saveRunEdit(true);
      $('runSaved').textContent = '提示词写好了，可直接改';
    });
  }

  function openChat(){
    if (!curReportText) { toast('先跑一份报告，再来接着聊'); return; }
    if (!insCur) return;
    App.Chat.open({
      reportId: curReportId, viewName: insCur.name,
      prompt: curReportPrompt,
      text: curReportText, ids: curReportIds
    });
  }

  function init(){
    $('insClose').onclick = function(){ App.hidePanel('insview'); };
    $('insWhoEdit').onclick = function(){ App.Profile.open(); };
    $('insAdd').onclick = function(){ openEdit(null); };
    $('insHist').onclick = openHist;
    $('histClose').onclick = function(){ App.hidePanel('inshist'); };
    $('insRange').onclick = function(ev){
      var el = ev.target.closest ? ev.target.closest('.chip') : null;
      if (!el) return;
      S.ins.range = el.getAttribute('data-r') || 'all';
      insSave();
      renderInsRange();
    };
    $('insTags').onclick = function(ev){
      var el = ev.target.closest ? ev.target.closest('.chip') : null;
      if (!el) return;
      var t = el.getAttribute('data-t');
      if (!t) return;
      if (!S.ins.tags) S.ins.tags = [];
      var i = S.ins.tags.indexOf(t);
      if (i >= 0) S.ins.tags.splice(i, 1); else S.ins.tags.push(t);
      insSave();
      renderInsRange();
    };
    $('insBudget').onclick = function(ev){
      var el = ev.target.closest ? ev.target.closest('.chip') : null;
      if (!el) return;
      var b = parseInt(el.getAttribute('data-b'), 10);
      if (!(b > 0)) return;
      S.ins.budget = b;
      insSave();
      renderInsRange();
    };
    $('runClose').onclick = function(){ saveRunEdit(true); App.hidePanel('insrun'); };
    $('runGo').onclick = startRun;
    $('runDesc').onblur = function(){ saveRunEdit(); };
    $('runPrompt').onblur = function(){ saveRunEdit(); };
    $('runGen').onclick = genRunPrompt;
    $('resChat').onclick = openChat;
    $('resClose').onclick = function(){ App.hidePanel('insresult'); };
    $('resCopy').onclick = function(){
      try { XB.copy(curReportText || ''); } catch(e) { toast('复制失败'); }
    };
    $('resShare').onclick = shareInsight;
    $('resOut').onclick = function(ev){
      var el = ev.target.closest ? ev.target.closest('.cite') : null;
      if (!el) return;
      openCite(parseInt(el.getAttribute('data-n'), 10));
    };
    $('cpClose').onclick = function(){ $('citepop').className = ''; };
    $('citepop').querySelector('.mask').onclick = function(){ $('citepop').className = ''; };
    $('cpGo').onclick = function(){
      var n = parseInt($('citepop').getAttribute('data-n'), 10);
      $('citepop').className = '';
      jumpToNote(n);
    };
    $('editClose').onclick = function(){ App.hidePanel('insedit'); };
    $('edSave').onclick = saveEdit;
    $('edGen').onclick = genPrompt;
    $('edDel').onclick = function(){
      if (!edCur || edCur.builtin) return;
      if (!edDelArmed) { edDelArmed = 1; $('edDel').textContent = '再点一次删掉'; return; }
      S.ins.views = S.ins.views.filter(function(x){ return x.id !== edCur.id; });
      delete S.ins.last[edCur.id];
      insSave(); renderInsList();
      App.hidePanel('insedit');
      toast('删了');
    };
  }

  function openPanel(){ insLoad(); renderInsRange(); renderInsList(); renderInsWho(); App.showPanel('insview'); App.Drawer.close(); }

  App.Insight = { init: init, open: openPanel, refreshWho: renderInsWho, _pick: pickInsNotes, _rangeLabel: rangeLabel, _report: renderReport };
})(window.App = window.App || {});
