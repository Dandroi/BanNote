/* BanNote · 67-settle —— AI 沉淀
   把散在同主题里的碎片炼成一篇「主题页」。

   两条入口：
     · 标签骨架：候选 = 所有标签里条数够的（< 4 条不列），没主题页的排前面
     · AI 推荐：通读全库，找反复出现但没整理过的东西，给 3~5 个提案

   产物是普通笔记：type = 主题页，正文里是真双链 [[短标题|id]]，
   所以 29-rel 的引用列表、卡片「◇ 引用 N 条」直接能用，这里不用碰它。

   铁律：AI 只负责写 [n] 编号，id 一律由本地 subst() 替换 —— 绝不让模型自己拼 id。
   数据：settle.json = {v, budget, propose:{ts,items:[{name,why,ids}]}, snaps:[...]}
   出口：App.Settle.{init,open,close,back,tab,cands,pick,subst,buildUser,parsePro,
        runTag,runPro,propose,save,copy,openHist,restore,_st,_db} */
(function(App){
  'use strict';
  var S = App.State;
  var $ = App.$, esc = App.esc, toast = App.toast, fmtDate = App.fmtDate;

  var THEME = '主题页';
  var FILE = 'settle.json';
  var MIN_NOTES = 4;       // 少于 4 条不列出来，没什么可炼的
  var DEF_BUDGET = 24000;  // 一次最多喂多少字（可在 settle.json 里改）
  var MAX_SNAP = 20;
  var SNIP = 600;          // 每条笔记最多喂多少字

  var SYS =
    '你是一个笔记整理助手。用户会给你他自己写的碎片笔记，每条前面有编号 [n]。\n' +
    '任务：把这些碎片炼成一篇「主题页」——不是摘要，是把散在几十条里的同一个念头合并成一个结构，' +
    '让他一眼看到自己在这个主题上想过什么、哪里自相矛盾、还能往哪想。\n' +
    '硬性要求：\n' +
    '1. 只依据给出的笔记，不编造，不补充笔记里没有的事实；\n' +
    '2. 引用原话时在句末写编号，格式就是 [3]，不要写成【3】，不要加粗；\n' +
    '3. 至少引用 3 条、最多引用 10 条，每条引用后面跟一句你自己的解读；\n' +
    '4. 说人话。不用「总的来说」「综上所述」，不写客套话，不做总结式收尾。\n' +
    '输出格式（Markdown）：\n' +
    '# 主题名（用他自己的语言起，8~14 字，别写「关于 xx 的总结」）\n' +
    '开头两句话总括他在这个主题上的真实状态。\n' +
    '## 小节 2~4 个（比如「反复出现的」「里面的张力」「已经试过的」）\n' +
    '短段落或列表，引用编号跟在句子后面。\n' +
    '## 可以接着想\n' +
    '1~3 个值得继续追问的问题，每个一句话。\n' +
    '全文 600~1200 字。';

  var PSYS =
    '你是一个笔记整理助手。用户会给你他自己写的全部碎片笔记（每条前面是编号 [n]）。\n' +
    '任务：找出 3~5 个值得变成「主题页」的主题。它们的特征是：反复出现、散在多条笔记里、' +
    '但还从来没被整理过（没成为一篇主题笔记）。\n' +
    '只输出 JSON 数组，不要任何解释文字、不要代码块标记：\n' +
    '[{"name":"主题名，用他的语言，8 字以内","why":"一句话说为什么该合并，要提到具体内容","n":[1,2,5]}]\n' +
    '注意：n 是笔记编号；每个主题至少 3 条、最多 12 条；不要编编号；没什么值得合并就输出 []。';

  var st = { tab: 'tag', busy: false, cur: null, draft: '', draftTitle: '', tag: '', ids: [],
             target: '', res: null, dbs: null };

  /* ================= 数据 ================= */

  function loadDb(){
    var o = App.Store.readJson(FILE, null);
    if (!o || typeof o !== 'object') o = {};
    return {
      v: 1,
      budget: (typeof o.budget === 'number' && o.budget >= 6000) ? o.budget : DEF_BUDGET,
      propose: (o.propose && typeof o.propose === 'object') ? o.propose : null,
      snaps: Array.isArray(o.snaps) ? o.snaps : []
    };
  }
  function db(){
    if (!st.dbs) st.dbs = loadDb();
    return st.dbs;
  }
  function saveDb(){ App.Store.writeJson(FILE, db()); }

  function find(id){
    for (var i = 0; i < S.items.length; i++) if (S.items[i].id === id) return S.items[i];
    return null;
  }
  function byRecent(a, b){ return (b.ts || 0) - (a.ts || 0); }
  function bodyText(it){ return String((it && it.text) || '').trim(); }

  /* 所有出现过的标签路径，含父级（a/b 会带出 a） */
  function allPaths(items){
    var set = {}, out = [];
    function add(p){ if (p && !set[p]) { set[p] = 1; out.push(p); } }
    (items || []).forEach(function(it){
      (it.tags || []).forEach(function(t){
        var parts = String(t).split('/');
        for (var i = 1; i <= parts.length; i++) add(parts.slice(0, i).join('/'));
      });
    });
    return out;
  }

  /* 候选主题：{t, n, theme} —— theme 是已有的主题页（没有就是 null）
     排序：还没主题页的在前，然后按条数降序 */
  function cands(items, minN){
    items = items || S.items;
    minN = minN || MIN_NOTES;
    var themes = items.filter(function(it){ return it.type === THEME; });
    var out = allPaths(items).map(function(t){
      var n = 0;
      items.forEach(function(it){ if (bodyText(it) && it.type !== THEME && App.Tags.has(it, t)) n++; });
      var th = null;
      for (var i = 0; i < themes.length; i++) {
        var tg = themes[i].tags || [];
        for (var j = 0; j < tg.length; j++) {
          if (tg[j] === t || tg[j].indexOf(t + '/') === 0) { th = themes[i]; break; }
        }
        if (th) break;
      }
      return { t: t, n: n, theme: th };
    }).filter(function(x){ return x.n >= minN; });
    out.sort(function(a, b){
      var d = (a.theme ? 1 : 0) - (b.theme ? 1 : 0);
      if (d) return d;
      return b.n - a.n || a.t.localeCompare(b.t);
    });
    return out;
  }

  /* 挑笔记：{tag} 或 {ids}，按预算截断（时间倒序，先留新的）
     返回 {notes:[{it,text}], total, chars, cut, budget} */
  function pickNotes(items, opt){
    opt = opt || {};
    items = items || S.items;
    var budget = opt.budget || DEF_BUDGET;
    var arr;
    if (opt.ids && opt.ids.length) {
      arr = opt.ids.map(find).filter(function(it){ return !!it && bodyText(it); });
    } else if (opt.tag) {
      arr = items.filter(function(it){ return bodyText(it) && it.type !== THEME && App.Tags.has(it, opt.tag); });
    } else {
      arr = items.filter(function(it){ return bodyText(it); });
    }
    arr = arr.slice().sort(byRecent);
    var out = [], chars = 0, cut = 0;
    arr.forEach(function(it){
      var t = App.Link.plain(it.text).trim();
      if (t.length > SNIP) t = t.slice(0, SNIP) + '…';
      if (chars + t.length > budget) { cut++; return; }
      chars += t.length;
      out.push({ it: it, text: t });
    });
    return { notes: out, total: arr.length, chars: chars, cut: cut, budget: budget };
  }

  /* [3] / **[3]** → [[短标题|真id]]。编号越界就原样留着，方便一眼看出模型写错 */
  function subst(text, notes){
    var s = String(text || '').replace(/\*\*\[(\d{1,3})\]\*\*/g, '[$1]');
    return s.replace(/\[(\d{1,3})\]/g, function(m, d){
      var x = notes[+d - 1];
      if (!x) return m;
      return App.Link.token(x.it || x);
    });
  }

  /* 解析推荐 JSON，容忍前后废话；返回 [{name, why, ns:[编号]}] */
  function parsePro(txt){
    var s = String(txt || '');
    var i = s.indexOf('['), j = s.lastIndexOf(']');
    if (i < 0 || j <= i) return [];
    var arr;
    try { arr = JSON.parse(s.slice(i, j + 1)); } catch(e) { return []; }
    if (!arr || typeof arr.length !== 'number') return [];
    var out = [];
    arr.forEach(function(o){
      if (!o || typeof o !== 'object') return;
      var name = String(o.name || '').trim();
      var raw = o.n || o.ids || [];
      var ns = [];
      if (raw.forEach) raw.forEach(function(v){
        var n = parseInt(v, 10);
        if (n > 0) ns.push(n);
      });
      if (!name || !ns.length) return;
      out.push({ name: name.slice(0, 20), why: String(o.why || '').trim().slice(0, 80), ns: ns.slice(0, 12) });
    });
    return out.slice(0, 6);
  }

  function buildUser(notes, title){
    return '主题：' + (title || '（你自己定）') + '\n' +
      '以下是 ' + notes.length + ' 条笔记（时间倒序，每条开头是编号）：\n\n' +
      notes.map(function(x, i){
        var it = x.it || x;
        var tg = (it.tags || []).map(function(g){ return '#' + g; }).join(' ');
        return '[' + (i + 1) + '] ' + fmtDate(it.ts) + ' ' + (it.type || '') + (tg ? ' ' + tg : '') + '\n' + x.text;
      }).join('\n\n');
  }

  /* 吃掉模型爱加的 ```markdown 围栏 */
  function tidy(t){
    return String(t || '').replace(/^\s*```[a-z]*\s*\n?/i, '').replace(/\n?\s*```\s*$/, '').trim();
  }

  /* ================= 界面：选主题 ================= */

  function open(){
    db();
    st.tab = st.tab || 'tag';
    renderTabs();
    renderPane();
    App.showPanel('stlv');
    App.Drawer.close();
  }
  function close(){ App.hidePanel('stlv'); }

  function renderTabs(){
    var box = $('stTabs');
    if (!box) return;
    box.innerHTML = [['tag', '标签'], ['prop', 'AI 推荐']].map(function(x){
      return '<div class="chip' + (st.tab === x[0] ? ' on' : '') + '" data-sttab="' + x[0] + '">' + x[1] + '</div>';
    }).join('');
  }

  function fmtNum(n){
    return n >= 10000 ? (n / 10000).toFixed(1) + ' 万' : String(n);
  }

  function renderPane(){
    if (st.tab === 'prop') renderPro();
    else renderTags();
  }

  function renderTags(){
    var box = $('stPane');
    if (!box) return;
    var list = cands(S.items);
    var h = '';
    if (!list.length) {
      h = '<div class="aihint" style="margin-top:16px">还没有哪个标签够 4 条。多记一阵子再来，或者直接去「AI 推荐」看看。</div>';
    } else {
      list.forEach(function(x){
        h += '<div class="trow strow" data-sttag="' + esc(x.t) + '">' +
          '<i class="tdot"></i>' +
          '<span class="grow"><span class="tname">' + App.Tags.html(x.t) + '</span>' +
          '<span class="tn" style="display:block;margin-top:2px">' + x.n + ' 条</span></span>' +
          (x.theme ? '<span class="tbadge in">有主题页</span>' : '<span class="tbadge">炼</span>') +
          '</div>';
      });
      h += '<div class="stnote">条数少于 4 的不列出来。点一行就开始炼；跑完可以存成新的一篇，也可以更新已有的那篇。</div>';
    }
    box.innerHTML = h;
  }

  function renderPro(){
    var box = $('stPane');
    if (!box) return;
    var pro = db().propose;
    var pick = pickNotes(S.items, { budget: db().budget });
    var h = '';
    h += '<div class="stcard">' +
      '<div class="stcardt">通读全部笔记，找那些反复出现、但还没成为主题的东西</div>' +
      '<div class="stcardd">这次要喂 ' + pick.total + ' 条 · ' + fmtNum(pick.chars) + ' 字' +
      (pick.cut ? '（超上限，按最近的 ' + fmtNum(pick.budget) + ' 字扫）' : '') + '</div>' +
      '<div class="stbtn' + (st.busy ? ' busy' : '') + '" id="stScan">' + (st.busy ? '扫描中…' : '扫描一遍') + '</div>' +
      '</div>';

    if (pro && pro.items && pro.items.length) {
      h += '<div class="aisec">上次扫出来的 · ' + fmtDate(pro.ts) + '</div>';
      pro.items.forEach(function(it, i){
        h += '<div class="trow strow" data-stpro="' + i + '">' +
          '<span class="grow"><span class="tname">' + esc(it.name) + '</span>' +
          '<span class="tn" style="display:block;margin-top:3px;white-space:normal;line-height:1.5">' + esc(it.why || '') + '</span></span>' +
          '<span class="tbadge">' + (it.ids || []).length + ' 条</span>' +
          '</div>';
      });
      h += '<div class="stnote">点一个提案就直接拿那几条笔记开炼，不要求先有这个标签。结果存在本机，不用每次重扫。</div>';
    } else if (pro) {
      h += '<div class="aihint" style="margin-top:16px">上次扫了一遍，没找到值得单独成篇的东西。等再记一段时间。</div>';
    }
    box.innerHTML = h;
  }

  /* ================= 跑 ================= */

  function start(title, pick, tag, target){
    if (!pick.notes.length) { toast('这个范围里没有能炼的笔记'); return; }
    st.busy = true;
    st.cur = pick;
    st.tag = tag || '';
    st.target = target || '';
    st.draft = '';
    st.draftTitle = title;
    st.res = null;

    $('stResTitle').textContent = title;
    $('stResMeta').textContent = pick.notes.length + ' 条 · ' + fmtNum(pick.chars) + ' 字 → 一篇' +
      (pick.cut ? ' · 还有 ' + pick.cut + ' 条没进来' : '');
    $('stResThink').className = 'aiout';
    $('stResThink').textContent = '';
    $('stResOut').className = 'raw';
    $('stResOut').textContent = '';
    $('stActs').style.display = 'none';
    App.showPanel('stres');

    var user = buildUser(pick.notes, tag ? '#' + tag : title);
    var acc = '', t0 = Date.now();
    App.AI.stream(SYS, user, 0, {
      think: function(all){
        var t = $('stResThink');
        t.className = 'aiout on';
        t.textContent = all;
        t.scrollTop = t.scrollHeight;
      },
      chunk: function(all){
        acc = all;
        var o = $('stResOut');
        o.className = 'raw';
        o.textContent = all;
        var box = o.parentNode;
        if (box && box.scrollTop !== undefined) box.scrollTop = box.scrollHeight;
      },
      done: function(err, full, ms, meta){
        st.busy = false;
        if (st.tab === 'prop') renderPro();
        if (err) {
          $('stResOut').className = 'err';
          $('stResOut').textContent = err;
          return;
        }
        var raw = tidy(full || acc);
        var text = subst(raw, pick.notes);
        st.draft = text;
        st.res = { ms: ms || (Date.now() - t0), refs: countRefs(text) };
        var o = $('stResOut');
        o.className = 'note-md _stout';
        o.innerHTML = App.Link.mdHtml(text);
        var note = '';
        if (meta && meta.onlyThink) note = ' · 模型只给了思考没写正文（换个大 max_tokens 或换模型）';
        else if (meta && meta.finish === 'length') note = ' · 被 max_tokens 截断了';
        $('stResMeta').textContent = pick.notes.length + ' 条 · ' + fmtNum(pick.chars) + ' 字 · ' +
          (st.res.ms / 1000).toFixed(1) + 's · 引用 ' + st.res.refs + ' 条' + note;
        $('stActs').style.display = 'flex';
        var over = $('stOver');
        if (over) over.style.display = st.target ? '' : 'none';
      }
    });
  }

  function countRefs(text){
    var seen = {}, n = 0;
    App.Link.parse(text).forEach(function(l){ if (l.ok && !seen[l.id]) { seen[l.id] = 1; n++; } });
    return n;
  }

  function runTag(tag){
    if (st.busy) return;
    var pick = pickNotes(S.items, { tag: tag, budget: db().budget });
    var th = null;
    S.items.forEach(function(it){
      if (th || it.type !== THEME) return;
      (it.tags || []).forEach(function(g){ if (!th && g === tag) th = it; });
    });
    start('#' + tag, pick, tag, th ? th.id : '');
  }

  function runPro(i){
    if (st.busy) return;
    var pro = db().propose;
    if (!pro || !pro.items || !pro.items[i]) return;
    var it = pro.items[i];
    var pick = pickNotes(S.items, { ids: it.ids || [], budget: db().budget });
    start(it.name, pick, '', '');
  }

  function propose(){
    if (st.busy) return;
    var pick = pickNotes(S.items, { budget: db().budget });
    if (!pick.notes.length) { toast('还没有能扫的笔记'); return; }
    st.busy = true;
    renderPro();
    var user = buildUser(pick.notes, '全库扫描');
    var acc = '';
    App.AI.stream(PSYS, user, 0, {
      chunk: function(all){ acc = all; },
      done: function(err, full){
        st.busy = false;
        if (err) { toast(err.slice(0, 40)); renderPro(); return; }
        var items = parsePro(tidy(full || acc));
        var out = [];
        items.forEach(function(x){
          var ids = [];
          x.ns.forEach(function(n){
            var note = pick.notes[n - 1];
            if (note && ids.indexOf(note.it.id) < 0) ids.push(note.it.id);
          });
          if (ids.length >= 3) out.push({ name: x.name, why: x.why, ids: ids });
        });
        db().propose = { ts: Date.now(), items: out };
        saveDb();
        if (st.tab === 'prop') renderPro();
        toast(out.length ? '找到 ' + out.length + ' 个可以沉淀的主题' : '这次没扫出什么');
      }
    });
  }

  /* ================= 存 ================= */

  function snap(title, text, noteId){
    var d = db();
    d.snaps.unshift({
      id: 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      ts: Date.now(), title: title || '未命名', text: String(text || ''), noteId: noteId || ''
    });
    if (d.snaps.length > MAX_SNAP) d.snaps.length = MAX_SNAP;
    saveDb();
  }

  function save(over){
    if (!st.draft) { toast('还没有草稿'); return; }
    if (over && st.target) {
      var old = find(st.target);
      if (!old) { toast('那篇主题页已经不在了，存成新的吧'); return; }
      snap(st.draftTitle, old.text, old.id);
      App.Store.update(old.id, { text: st.draft });
      st.target = old.id;
      toast('已更新那篇主题页');
      App.hidePanel('stres');
      return;
    }
    var id = App.uid();
    var it = {
      id: id, ts: Date.now(), mt: Date.now(), type: THEME, text: st.draft,
      tags: st.tag ? [st.tag] : [], imgs: [], audios: [], links: [], pin: 0
    };
    App.Store.add(it);
    snap(st.draftTitle, st.draft, id);
    st.target = id;
    toast('存成主题页了');
    App.hidePanel('stres');
  }

  function copy(){
    if (!st.draft) return;
    XB.copy(App.Link.plain(st.draft));
    toast('已复制');
  }

  /* ================= 旧版 ================= */

  function openHist(){
    renderHist();
    App.showPanel('sthist');
  }
  function renderHist(){
    var box = $('sthList');
    if (!box) return;
    var ss = db().snaps || [];
    if (!ss.length) {
      box.innerHTML = '<div class="aihint" style="margin-top:8px">还没有旧版本。每次存或覆盖之前都会留一份，最多 20 份。</div>';
      return;
    }
    box.innerHTML = ss.map(function(s, i){
      var alive = !!find(s.noteId);
      return '<div class="trow" data-stsnap="' + i + '">' +
        '<span class="grow"><span class="tname">' + esc(s.title) + '</span>' +
        '<span class="tn" style="display:block;margin-top:2px">' + fmtDate(s.ts) + ' · ' + s.text.length + ' 字' +
        (alive ? '' : ' · 原笔记已删') + '</span></span>' +
        '<span class="tbadge">' + (alive ? '恢复' : '存成新的') + '</span></div>';
    }).join('');
  }

  function restore(i){
    var s = (db().snaps || [])[i];
    if (!s) return;
    App.showPanel('stres');
    st.busy = false;
    st.tag = '';
    st.target = find(s.noteId) ? s.noteId : '';
    st.draft = s.text;
    st.draftTitle = s.title;
    st.res = { ms: 0, refs: countRefs(s.text) };
    $('stResTitle').textContent = s.title;
    $('stResMeta').textContent = '旧版 · ' + fmtDate(s.ts) + ' · ' + s.text.length + ' 字';
    $('stResThink').className = 'aiout';
    $('stResThink').textContent = '';
    $('stResOut').className = 'note-md _stout';
    $('stResOut').innerHTML = App.Link.mdHtml(s.text);
    $('stActs').style.display = 'flex';
    var over = $('stOver');
    if (over) over.style.display = st.target ? '' : 'none';
    App.hidePanel('sthist');
  }

  /* ================= 事件 ================= */

  function back(){
    if (App.isOpen('sthist')) { App.hidePanel('sthist'); return true; }
    if (App.isOpen('stres')) { App.hidePanel('stres'); return true; }
    if (App.isOpen('stlv')) { App.hidePanel('stlv'); return true; }
    return false;
  }

  function init(){
    var t = $('stTabs');
    if (t) t.onclick = function(ev){
      var c = ev.target.closest ? ev.target.closest('[data-sttab]') : null;
      if (!c) return;
      st.tab = c.getAttribute('data-sttab');
      renderTabs();
      renderPane();
    };
    var pane = $('stPane');
    if (pane) pane.onclick = function(ev){
      var s = ev.target.closest ? ev.target.closest('[data-sttag]') : null;
      if (s) { runTag(s.getAttribute('data-sttag')); return; }
      var p = ev.target.closest ? ev.target.closest('[data-stpro]') : null;
      if (p) { runPro(+p.getAttribute('data-stpro')); return; }
      var scan = ev.target.closest ? ev.target.closest('#stScan') : null;
      if (scan) propose();
    };
    if ($('stvClose')) $('stvClose').onclick = close;
    if ($('stResClose')) $('stResClose').onclick = function(){ App.hidePanel('stres'); };
    if ($('stHist')) $('stHist').onclick = openHist;
    if ($('sthClose')) $('sthClose').onclick = function(){ App.hidePanel('sthist'); };
    var hl = $('sthList');
    if (hl) hl.onclick = function(ev){
      var s = ev.target.closest ? ev.target.closest('[data-stsnap]') : null;
      if (s) restore(+s.getAttribute('data-stsnap'));
    };
    if ($('stSave')) $('stSave').onclick = function(){ save(false); };
    if ($('stOver')) $('stOver').onclick = function(){ save(true); };
    if ($('stCopy')) $('stCopy').onclick = copy;
  }

  /* 导入备份用：旧版快照按 id 并集（本地有的不盖），AI 推荐候选取新的那份。
     budget 不动 —— 本地文件里那个值就是他调过的，loadDb 读不出「本来没设过」这个状态。 */
  function mergeFrom(src){
    var r = { snaps: 0, propose: false };
    if (!src || typeof src !== 'object') return r;
    var d = db(), have = {};
    d.snaps.forEach(function(s){ if (s && s.id) have[s.id] = 1; });
    (Array.isArray(src.snaps) ? src.snaps : []).forEach(function(s){
      if (!s || !s.id || have[s.id]) return;
      d.snaps.push({
        id: String(s.id), ts: +s.ts || 0, title: String(s.title || '未命名'),
        text: String(s.text || ''), noteId: String(s.noteId || '')
      });
      have[s.id] = 1; r.snaps++;
    });
    if (r.snaps) {
      d.snaps.sort(function(a, b){ return (b.ts || 0) - (a.ts || 0); });
      if (d.snaps.length > MAX_SNAP) d.snaps.length = MAX_SNAP;
    }
    var sp = (src.propose && typeof src.propose === 'object' && Array.isArray(src.propose.items)) ? src.propose : null;
    if (sp && (!d.propose || (+sp.ts || 0) > (+d.propose.ts || 0))) {
      d.propose = { ts: +sp.ts || 0, items: sp.items };
      r.propose = true;
    }
    if (r.snaps || r.propose) saveDb();
    return r;
  }

  App.Settle = {
    init: init, open: open, close: close, back: back,
    tab: function(t){ st.tab = t; renderTabs(); renderPane(); },
    cands: cands, pick: pickNotes, subst: subst, parsePro: parsePro, buildUser: buildUser,
    runTag: runTag, runPro: runPro, propose: propose, save: save, copy: copy,
    openHist: openHist, restore: restore,
    _st: st, _db: db, _loadDb: loadDb, _tidy: tidy, _allPaths: allPaths, _countRefs: countRefs,
    mergeFrom: mergeFrom
  };
})(window.App = window.App || {});
