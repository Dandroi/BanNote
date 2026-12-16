/* BanNote · 65-manage —— AI 管理笔记（界面 + 装配）
   一句话让 AI 出「操作计划」，校验后给用户看；用户点执行才落盘。
   铁律：AI 永远不直接改数据 —— 计划先给用户看，执行前留 undo 快照，改完只走 Store。
   分工：
     · 62-manage-scope 定范围、拼笔记清单（纯计算）
     · 63-manage-plan  提示词 + JSON 解析 + 校验（纯计算）
     · 64-manage-apply 执行 / undo 快照
     · 本文件：面板、消息渲染、流式对话、悬浮球、装配
   出口：App.Manage.{init,open,openWith,close,undo,send,newChat,...}
   测试用的纯函数：_parse / _check / _noteLines（转接自上面三个模块） */
(function(App){
  var S = App.State;
  var $ = App.$, esc = App.esc, toast = App.toast;


  var HIST = 6;            // 多轮时最多带回几条历史

  var msgs = [];           // 本次会话的消息（只在本窗口内，不落盘）
  var busy = false;
  var pinned = null;       // 多选进来的固定范围：{ids:[...], label, how}

  var QUICK = [
    '把重复的想法挑出来删掉，留信息全的那条',
    '#待做 里，看着已经做完的删掉',
    '给所有「摘录」类型的笔记补上 #书摘 标签',
    '把讲技术的笔记统一归到 #技术 下面'
  ];


  /* ---------- 其余部分在别的文件里，这里只做薄转接 ----------
     这样 65 只操心界面，模块之间靠 App.Xxx 说话；全在调用时取值，
     加载顺序怎么变都不会拿到 undefined */
  function scopeOf(t){ return App.ManageScope.scopeOf(t); }
  function applyScope(s){ return App.ManageScope.applyScope(s); }
  function localScope(t){ return App.ManageScope.localScope(t); }
  function catalog(){ return App.ManageScope.catalog(); }
  function noteLines(s){ return App.ManageScope.noteLines(s); }
  function sysRules(){ return App.ManagePlan.sysRules(); }
  function tagHint(){ return App.ManagePlan.tagHint(); }
  function parseJson(t){ return App.ManagePlan.parseJson(t); }
  function cleanTags(v){ return App.ManagePlan.cleanTags(v); }
  function check(p, m){ return App.ManagePlan.check(p, m); }
  function countOps(o){ return App.ManagePlan.countOps(o); }
  function joinNotes(l){ return App.ManageApply.joinNotes(l); }
  function applyOps(o){ return App.ManageApply.applyOps(o); }
  function snapshot(){ return App.ManageApply.snapshot(); }
  function undoLast(){ return App.ManageApply.undoLast(); }


  /* ---------- 第一轮：把目录给它，让它自己决定这次看哪些（要流式，留在界面层） ---------- */
  function askScope(cur, text, cb){
    var cat = catalog();
    addStep(cur, '把目录给它：' + cat.total + ' 条 · ' + charText(cat.chars));
    renderMsgs();
    scrollBottom();

    var sys = (App.Profile.forPrompt() || '') +
      '用户在让一个笔记助手整理他的笔记。你要先判断：这次该看哪些笔记。\n' +
      '只输出一个 JSON 对象，不要解释、不要代码块：{"days":0,"tags":[],"kw":[],"why":"一句话"}\n' +
      'days = 最近多少天（0 表示不限时间）；tags = 标签路径数组（写父级会自动包含子级）；\n' +
      'kw = 正文里要包含的字词；三个都空就是看全部。\n' +
      '原则：宁可范围大一点，也别把用户想看的漏掉；用户说的信息不够判断时，也选大范围，别猜窄。';
    var user = '用户说：' + text + '\n\n' +
      '全部 ' + cat.total + ' 条，从 ' + cat.first + ' 到 ' + cat.last + '。\n' +
      '标签：' + (cat.tags || '（还没有标签）') + '\n' +
      (cat.cut ? '（下面只列了最近的，还有 ' + cat.cut + ' 条更早的没列）\n' : '') +
      '\n笔记：\n' + cat.lines.join('\n');

    App.AI.streamMsgs([{ role: 'system', content: sys }, { role: 'user', content: user }], 1200, {
      chunk: function(){},
      done: function(err, full){
        var raw = err ? null : parseJson(full || '');
        var sc = null;
        if (raw && typeof raw === 'object') {
          sc = {
            tags: cleanTags(raw.tags),
            days: Math.max(0, parseInt(raw.days, 10) || 0),
            kws: (Array.isArray(raw.kw) ? raw.kw : String(raw.kw || '').split(/[,，、]/))
              .map(function(x){ return String(x).trim(); })
              .filter(function(x){ return x; }).slice(0, 4),
            label: '全部'
          };
          var tail = [];
          if (sc.tags.length) tail.push(sc.tags.map(function(x){ return '#' + x; }).join(' '));
          if (sc.days) tail.push('最近 ' + sc.days + ' 天');
          if (sc.kws.length) tail.push('匹配「' + sc.kws.join('、') + '」');
          sc.label = tail.length ? tail.join(' · ') : '全部';
          if (raw.why) sc.why = String(raw.why).slice(0, 60);
        }
        if (!sc) {
          sc = scopeOf(text);                       // AI 没回明白，退回本地判断
          sc.fallback = true;
        }
        addStep(cur, (err ? '定范围失败，用本地猜的' : '它要看：' + sc.label) +
          (sc.why ? '（' + sc.why + '）' : ''), err ? 'warn' : '');
        renderMsgs();
        cb(sc);
      }
    });
  }


  function addStep(cur, tx, cls, ms){
    cur.steps = cur.steps || [];
    cur.steps.push({ tx: tx, cls: cls || '', ms: ms || 0 });
  }

  function charText(n){
    if (!n) return '0 字';
    return n >= 10000 ? (n / 10000).toFixed(1) + ' 万字' : n + ' 字';
  }

  /* ---------- 界面 ---------- */
  function scrollBottom(){
    var s = $('mgScroll');
    if (s) s.scrollTop = s.scrollHeight;
  }

  function paintPin(){
    var row = $('mgPinRow');
    if (!row) return;
    if (pinned && pinned.ids && pinned.ids.length) {
      $('mgPinTxt').textContent = '范围锁定：选中的 ' + pinned.ids.length + ' 条';
      row.style.display = 'flex';
    } else {
      row.style.display = 'none';
    }
  }

  /** 从多选进来：把范围钉在选中的那几条上 */
  function openWith(ids){
    pinned = (ids && ids.length)
      ? { ids: ids.slice(), label: '选中的 ' + ids.length + ' 条', how: '多选' }
      : null;
    openPanel();
  }

  function openPanel(){
    App.showPanel('mgview');
    App.Drawer.close();
    renderMsgs();
    scrollBottom();
    /* 等面板真显示出来再聚焦：从悬浮球进来时，touch 之后系统还会补一个 mousedown，
       它会把刚聚焦的输入框 blur 掉 —— 表现就是输入法弹一下又收回去。延迟聚焦躲开它 */
    paintPin();
    setTimeout(function(){
      if (!App.isOpen('mgview')) return;   // 已经关掉了（含正在退场）就别再抢焦点
      try { $('mgIn').focus(); } catch(e) {}
    }, 60);
  }

  function closePanel(){ pinned = null; paintPin(); try { if (App.ChatUI) App.ChatUI.histClose(); } catch(e) {}; App.hidePanel('mgview'); }   /* 顺手收掉历史浮层 */

  /** 勾掉的项不执行（on === false 整项取消；del 还能逐条 off） */
  function pickOps(ops){
    return (ops || []).filter(function(o){
      if (o.on === false) return false;
      if (o.op === 'del' && !App.ManagePlan.liveIds(o).length) return false;
      return true;
    });
  }

  /** 标签改动写成 +新增 / −去掉，别让一整串标签糊在那看不出改了啥 */
  function tagDiff(oldT, newT){
    var o = oldT || [], n = newT || [], add = [], del = [];
    n.forEach(function(t){ if (o.indexOf(t) < 0) add.push(t); });
    o.forEach(function(t){ if (n.indexOf(t) < 0) del.push(t); });
    if (!o.length && !n.length) return '<span class="dfeq">无</span>';
    var parts = [];
    if (add.length) parts.push('<span class="dfa">+' + esc(add.map(function(t){ return '#' + t; }).join(' ')) + '</span>');
    if (del.length) parts.push('<span class="dfd">−' + esc(del.map(function(t){ return '#' + t; }).join(' ')) + '</span>');
    if (!parts.length) parts.push('<span class="dfeq">没变（' + n.length + ' 个）</span>');
    return parts.join(' ');
  }

  function planHtml(m, i){
    var sel = pickOps(m.plan.ops);
    var c = countOps(sel);
    var h = '<div class="mgplan" data-i="' + i + '">';
    if (m.range) h += '<div class="mgrange">看的是 ' + esc(m.range) + ' · ' + esc(m.count || '') +
      ' 条 · 每条给 ' + m.brief + ' 字' +
      (m.state === 'done' ? '' :
        '<span class="mgre" data-act="rescope" data-i="' + i + '">范围不对？让 AI 重挑</span>') + '</div>';
    if (m.plan.summary) h += '<div class="mgsum">' + esc(m.plan.summary) + '</div>';
    h += '<div class="mgcnt">' +
      (c.add ? '<span class="g">新增 ' + c.add + '</span>' : '') +
      (c.edit ? '<span class="y">修改 ' + c.edit + '</span>' : '') +
      (c.del ? '<span class="r">删除 ' + c.del + '</span>' : '') +
      (c.merge ? '<span class="b">合并 ' + c.merge + '</span>' : '') +
      (c.split ? '<span class="b">拆分 ' + c.split + '</span>' : '') +
      (c.tag ? '<span class="y">标签 ' + c.tag + '</span>' : '') +
      (c.link ? '<span class="b">关联 ' + c.link + '</span>' : '') +
      (c.total ? '' : '<span class="d">没有要改的</span>') +
      (m.state === 'done' ? '' :
        '<span class="mgsel">已选 ' + c.total + ' / ' + countOps(m.plan.ops).total + ' 项</span>' +
        '<span class="mgall" data-act="all" data-i="' + i + '">全选</span>' +
        '<span class="mgall" data-act="none" data-i="' + i + '">全不选</span>') + '</div>';
    if (m.plan.bad) h += '<div class="mgwarn">AI 给了 ' + m.plan.bad + ' 条不合规的操作，已丢弃</div>';
    if (c.total && m.state !== 'done') {
      h += '<div class="mglist">';
      m.plan.ops.forEach(function(op, oi){
        var off = op.on === false;
        var chk = m.state === 'done' ? '' : '<i class="mgchk' + (off ? '' : ' on') + '" data-tg="' + oi + '"></i>';
        if (op.op === 'add') {
          h += '<div class="mgi' + (off ? ' off' : '') + '">' + chk + '<b class="g">新增</b>' + esc(op.type) +
            (op.tags.length ? ' ' + esc(op.tags.map(function(t){ return '#' + t; }).join(' ')) : '') +
            '<div class="mgt">' + esc(op.text.slice(0, 60)) + (op.text.length > 60 ? '…' : '') + '</div></div>';
        } else if (op.op === 'link') {
          var la = App.Store.get(op.from) || {}, lb = App.Store.get(op.to) || {};
          h += '<div class="mgi' + (off ? ' off' : '') + '">' + chk + '<b class="b">关联</b>' + esc(App.Link.short(la)) +
            '<span class="mgd"> → ' + esc(App.Link.short(lb)) + '</span></div>';
        } else if (op.op === 'edit') {
          var it = App.Store.get(op.ids[0]) || {};
          var what = [];
          if (op.text !== undefined) what.push('正文');
          if (op.type !== undefined) what.push('分类→' + op.type);
          if (op.tags !== undefined) what.push('标签');
          var rawLen = (it.text || '').length;
          var changed = (op.text !== undefined && op.text !== (it.text || ''));
          h += '<div class="mgi' + (off ? ' off' : '') + '" data-np="' + esc(op.ids[0]) + '">' + chk + '<b class="y">修改</b>' + esc(it.type || '') +
            (it.tags && it.tags.length ? ' ' + esc(it.tags.map(function(t){ return '#' + t; }).join(' ')) : '') +
            '<div class="mgt">' + esc((it.text || '').slice(0, 40)) + '…</div>' +
            '<div class="mgd">改：' + esc(what.join('、')) + '</div>' +
            (op.type !== undefined && op.type !== it.type
              ? '<div class="mgx">分类 <s>' + esc(it.type || '无') + '</s> → ' + esc(op.type) + '</div>' : '') +
            (op.tags !== undefined ? '<div class="mgx">标签 ' + tagDiff(it.tags, op.tags) + '</div>' : '') +
            (changed
              ? '<div class="mgdfl" data-df="' + oi + '">' +
                (op._df ? '收起对照 ▲' : '看改前改后 ▼') + '</div>' +
                (op._df ? '<div class="dfbox">' + App.Diff.html(it.text || '', op.text, { max: 1400 }) + '</div>' : '')
              : '') +
            (op.text !== undefined && rawLen > 160 && !op._full
              ? '<div class="mgwarn">原文 ' + rawLen + ' 字，AI 只看到摘要，改完可能丢内容</div>' : '') +
            '<span class="mgopen">点开看原文 ›</span></div>';
        } else if (op.op === 'merge') {
          var mk = App.Store.get(op.ids[0]) || {};
          var mrest = op.ids.slice(1).map(function(id){ return App.Store.get(id); }).filter(function(x){ return !!x; });
          var mbroken = 0;
          op.ids.slice(1).forEach(function(id){ mbroken += App.Link.backlinks(id).length; });
          var mtext = (op.text !== undefined) ? op.text : joinNotes([App.Store.get(op.ids[0])].concat(mrest));
          h += '<div class="mgi' + (off ? ' off' : '') + '" data-np="' + esc(op.ids[0]) + '">' + chk +
            '<b class="b">合并</b>' + op.ids.length + ' 条 → 留最早那条' +
            '<div class="mgt">' + esc((mk.text || '（空）').slice(0, 40)) + '…</div>' +
            '<div class="mgx">并进来：' + esc(mrest.slice(0, 2).map(function(x){ return App.Link.short(x); }).join('、')) +
            (mrest.length > 2 ? ' 等 ' + mrest.length + ' 条' : '') + '</div>' +
            (mbroken ? '<div class="mgx warn">被并掉的里有 ' + mbroken + ' 条被别的笔记引用，删了会断链</div>' : '') +
            '<div class="mgdfl" data-df="' + oi + '">' + (op._df ? '收起对照 ▲' : '看合并结果 ▼') + '</div>' +
            (op._df ? '<div class="dfbox">' + App.Diff.html(mk.text || '', mtext, { max: 1400 }) + '</div>' : '') +
            '<span class="mgopen">点开看第一条 ›</span></div>';
        } else if (op.op === 'split') {
          var sk = App.Store.get(op.ids[0]) || {};
          h += '<div class="mgi' + (off ? ' off' : '') + '" data-np="' + esc(op.ids[0]) + '">' + chk +
            '<b class="b">拆分</b>1 条 → ' + op.parts.length + ' 条' +
            '<div class="mgt">' + esc((sk.text || '').slice(0, 40)) + '…</div>' +
            '<div class="mgx">' + op.parts.map(function(p, k){
              return (k + 1) + '. ' + esc(p.text.slice(0, 16)) + (p.text.length > 16 ? '…' : '');
            }).join('　') + '</div>' +
            '<div class="mgx">原条保留第一段，新笔记末尾自动带 ↗ 指回原条</div>' +
            '<span class="mgopen">点开看原文 ›</span></div>';
        } else if (op.op === 'tagadd' || op.op === 'tagdel') {
          var tsign = op.op === 'tagadd' ? '+' : '−';
          h += '<div class="mgi' + (off ? ' off' : '') + '">' + chk +
            '<b class="y">' + (op.op === 'tagadd' ? '加标签' : '去标签') + '</b>' + op.ids.length + ' 条 ' +
            '<span class="' + (op.op === 'tagadd' ? 'dfa' : 'dfd') + '">' +
            esc(op.tags.map(function(t){ return tsign + '#' + t; }).join(' ')) + '</span></div>';
        } else {
          /* 一条删除能带好几条笔记，这里一条一行，勾选也各管各的（off 记在 op 上） */
          op.ids.forEach(function(id, k){
            if (k >= 4 && op.ids.length > 4) return;
            var d = App.Store.get(id) || {};
            var bl = App.Link.backlinks(id);
            var rowOff = off || !!(op.off && op.off[id]);
            var rowChk = m.state === 'done' ? '' :
              '<i class="mgchk' + (rowOff ? '' : ' on') + '" data-tg="' + oi + '" data-gid="' + esc(id) + '"></i>';
            h += '<div class="mgi' + (rowOff ? ' off' : '') + '" data-np="' + esc(id) + '">' + rowChk + '<b class="r">删除</b>' + esc(d.type || '') +
              ' ' + esc(App.fmtDate(d.ts || 0).slice(0, 10)) +
              ((d.imgs || []).length ? ' · 含' + d.imgs.length + '图' : '') +
              ((d.audios || []).length ? ' · 含语音' : '') +
              '<div class="mgt">' + esc((d.text || '（只有图）').slice(0, 60)) + '</div>' +
              (bl.length ? '<div class="mgx warn">被 ' + bl.length + ' 条引用：' +
                esc(bl.slice(0, 3).map(function(x){ return App.Link.short(x); }).join('、')) +
                (bl.length > 3 ? ' 等' : '') + ' · 删了这些双链会断</div>' : '') +
              '<span class="mgopen">点开看全文 ›</span></div>';
          });
          if (op.ids.length > 4) h += '<div class="mgi more">… 这条操作里还有 ' + (op.ids.length - 4) + ' 条</div>';
        }
      });
      h += '</div>';
    }
    h += '<div class="mgbtns">';
    if (m.state === 'done') {
      h += '<div class="mgdone">已执行 · 共 ' + (m.result || 0) + ' 项</div>' +
        '<div class="mgb undo" data-act="undo"><span>撤销</span></div>';
    } else if (m.state === 'dropped') {
      h += '<div class="mgdone">已放弃</div>';
    } else {
      h += '<div class="mgb" data-act="drop" data-i="' + i + '">先不动</div>' +
        '<div class="mgb go' + (c.total ? '' : ' off') + '" data-act="go" data-i="' + i + '">执行 ' + c.total + ' 项</div>';
    }
    h += '</div></div>';
    return h;
  }

  function msgHtml(m, i){
    if (m.r === 'u') return '<div class="mgm u"><div class="mbb">' + esc(m.t) + '</div></div>';
    var h = '<div class="mgm a"><div class="mbb">';
    if (m.steps && m.steps.length) {
      h += '<div class="mgtrace">' + m.steps.map(function(st){
        return '<div class="mgtr ' + st.cls + '"><span class="dot"></span><span class="tx">' + esc(st.tx) + '</span>' +
          (st.ms ? '<span class="ms">' + (st.ms / 1000).toFixed(1) + 's</span>' : '') + '</div>';
      }).join('') + '</div>';
    }
    if (m.think) h += '<div class="mgthink">' + esc(m.think) + '</div>';
    if (m.warn) h += '<div class="mgwarn">' + esc(m.warn) + '</div>';
    if (m.err) h += '<div class="mgerr">' + esc(m.err) + '</div>';
    else if (m.plan) h += planHtml(m, i);
    else h += '<div class="mgt">' + (m.stage ? esc(m.stage) : (m.t ? esc(m.t) : '正在想…')) + '</div>';
    h += '</div></div>';
    return h;
  }

  function renderMsgs(){
    var box = $('mgMsgs');
    if (!box) return;
    var sc = $('mgScroll');
    var keepTop = sc ? sc.scrollTop : 0;
    if (!msgs.length) {
      box.innerHTML = '<div class="mgempty">让小斑帮你整理笔记。<br>你说一句，它先出个计划，你点头才动。</div>' +
        '<div class="mgquick">' + QUICK.map(function(q, i){
          return '<span class="qchip" data-q="' + i + '">' + esc(q) + '</span>';
        }).join('') + '</div>';
      return;
    }
    box.innerHTML = msgs.map(msgHtml).join('');
    if (sc) sc.scrollTop = keepTop;
  }

  /** 本地能认出来的范围就先自己定：省一轮请求，也快好几秒 */
  function send(text){
    text = String(text || '').trim();
    if (!text || busy) return;
    var c = App.AI.cfg();
    if (!c.url || !c.key || !c.model) { toast('先配一下 AI 连接（抽屉 → AI 连接）'); return; }
    busy = true;
    $('mgSend').className = 'busy';
    $('mgIn').value = '';

    msgs.push({ r: 'u', t: text });
    var cur = { r: 'a', t: '', think: '', steps: [], userText: text };
    msgs.push(cur);
    renderMsgs();
    scrollBottom();

    /* 句子里已经带了 #标签 / 时间 / 能对上的关键词，本地就能定范围，
       没必要再花一轮把整个目录发给模型猜。笔记特别多（>300 条）才让它挑。 */
    var sc = pinned || localScope(text);
    if (sc.how) {
      addStep(cur, '范围本地就认出来了：' + sc.label + '（没再多花一轮）', 'ok');
      sc.why = '按' + sc.how;
      renderMsgs(); scrollBottom();
      runPlan(cur, text, sc);
    } else if (S.items.length > 300) {
      addStep(cur, '笔记有点多，先让它挑出这次看哪块');
      renderMsgs(); scrollBottom();
      askScope(cur, text, function(s2){ runPlan(cur, text, s2); });
    } else {
      addStep(cur, '这句话没指范围，这次看全部');
      renderMsgs(); scrollBottom();
      runPlan(cur, text, { tags: [], days: 0, kws: [], label: '全部' });
    }
  }

  /** 本地认错了范围？让 AI 重新挑一遍，重跑同一条指令 */
  function rescope(i){
    var m = msgs[i];
    if (!m || !m.plan || busy) return;
    pinned = null; paintPin();
    busy = true;
    $('mgSend').className = 'busy';
    m.plan = null; m.state = ''; m.err = ''; m.warn = ''; m.think = '';
    m.steps = []; m.range = ''; m.count = ''; m.brief = ''; m.ms = 0;
    m.stage = '让它重新看一眼该整理哪块…';
    renderMsgs(); scrollBottom();
    askScope(m, m.userText || '', function(s2){
      m.stage = '';
      runPlan(m, m.userText || '', s2);
    });
  }

  function runPlan(cur, text, sc){
    var c = App.AI.cfg();
    var nl = noteLines(sc);
    if (!nl.lines.length) {                       // 它挑的范围里一条都没有，退回全量
      sc = { tags: [], days: 0, kws: [], label: '全部' };
      nl = noteLines(sc);
    }
    cur.range = nl.label;
    cur.count = nl.lines.length + ' / ' + nl.total;
    cur.brief = nl.brief;
    addStep(cur, '范围：' + nl.label + ' · ' + nl.lines.length + ' / ' + nl.total + ' 条 · ' + charText(nl.chars) +
      (nl.cut ? '（还有 ' + nl.cut + ' 条更早的没带上）' : ''));
    renderMsgs();
    scrollBottom();
    var history = [];
    var old = msgs.slice(0, msgs.length - 2).filter(function(m){ return m.r === 'u' || m.plan; });
    old = old.slice(-HIST);
    old.forEach(function(m){
      if (m.r === 'u') history.push({ role: 'user', content: '用户指令：' + m.t });
      else history.push({ role: 'assistant', content: JSON.stringify({ summary: m.plan.summary || '', ops: [] }) });
    });

    var sys = (App.Profile.forPrompt() || '') + sysRules() + '\n\n' + tagHint();
    var user = '用户指令：' + text + '\n\n' +
      '本次范围：' + nl.label + '（全部笔记 ' + nl.total + ' 条，这次挑了 ' + nl.lines.length + ' 条给你' +
      (nl.cut ? '，还有 ' + nl.cut + ' 条更早的没带上' : '') + '）。\n\n' +
      (history.length ? '（下面的编号是这一轮重新排的，别沿用上一轮的编号）\n\n' : '') +
      '当前笔记（编号就是 n 用的）：\n' + (nl.lines.join('\n') || '（一条笔记都没有）');

    var messages = [{ role: 'system', content: sys }].concat(history).concat([{ role: 'user', content: user }]);
    addStep(cur, '发给 ' + (S.ai.prov || '') + (c.model ? ' · ' + c.model : '') +
      ' · ' + (history.length ? '带 ' + history.length + ' 条上下文' : '单轮'));
    renderMsgs();
    scrollBottom();
    var acc = '', t0 = Date.now();

    App.AI.streamMsgs(messages, 0, {
      think: function(all){
        cur.think = all;
        renderMsgs();
        scrollBottom();
      },
      chunk: function(all){
        acc = all;
        if (!cur._chunked) { cur._chunked = true; addStep(cur, '模型开始写…'); renderMsgs(); scrollBottom(); }
      },
      done: function(err, full, ms, meta){
        var text2 = full || acc;
        var cost = ms || (Date.now() - t0);
        if (err) {
          busy = false; $('mgSend').className = '';
          addStep(cur, '请求失败', 'bad', cost);
          cur.err = err; renderMsgs(); scrollBottom(); return;
        }
        addStep(cur, '收到回复 · ' + charText(text2.length), 'ok', cost);
        var raw = parseJson(text2);
        if (!raw) {
          busy = false; $('mgSend').className = '';
          addStep(cur, '解析失败：不是合法 JSON', 'bad');
          cur.err = 'AI 没给出能用的计划（不是合法 JSON）' +
            (meta && meta.finish === 'length' ? '：输出被 max_tokens 截断了，去 AI 连接调大最大输出' : '') +
            '\n\n它原本说的是：\n' + text2.slice(0, 400);
          renderMsgs(); scrollBottom(); return;
        }
        var res = check(raw, nl.map);
        addStep(cur, '校验计划：' + res.ops.length + ' 项可用' + (res.bad ? '，' + res.bad + ' 项丢弃' : ''),
          res.bad ? 'warn' : '');

        /* 要改长笔记的话，第一轮它只看到摘要 —— 得把全文再发一次 */
        var needFull = [];
        res.ops.forEach(function(op){
          if (op.op !== 'edit' || op.text === undefined) return;
          var it = App.Store.get(op.ids[0]);
          if (!it) return;
          var len = (it.text || '').length;
          if (len > 160 && len <= 6000) needFull.push(op);
        });
        if (needFull.length) {
          addStep(cur, '有 ' + needFull.length + ' 条长笔记，先把全文补给它');
          cur.stage = '按全文重写 ' + needFull.length + ' 条…';
          renderMsgs(); scrollBottom();
          stage2(cur, res, nl.map, text, needFull, ms, meta, raw.summary);
          return;
        }
        finishPlan(cur, res, nl.map, raw.summary, ms, meta);
      }
    });
  }

  /* 第二轮：把要改的笔记全文发过去，让它照着全文重写 */
  function stage2(cur, res, map, userText, needList, ms0, meta0, summary){
    var parts = needList.map(function(op, i){
      var it = App.Store.get(op.ids[0]) || {};
      var ask = [];
      if (op.type !== undefined) ask.push('分类改成「' + op.type + '」');
      if (op.tags !== undefined) ask.push('标签改成 ' + (op.tags.map(function(t){ return '#' + t; }).join(' ') || '全去掉'));
      return '第' + (i + 1) + '条 · 原文（' + (it.text || '').length + ' 字）：\n' + (it.text || '') +
        (ask.length ? '\n要做的改动：' + ask.join('；') : '');
    });

    var sys = (App.Profile.forPrompt() || '') +
      '用户在让你整理笔记。上一轮你已经列好计划，但有几条要改写的是长笔记，你当时只看得到摘要。\n' +
      '现在把这几条的完整原文给你。请严格基于全文重写，不能丢信息、不能省略、不能写「同上」「保持原文」。\n' +
      '只输出一个 JSON 对象，不要解释、不要代码块：{"ops":[{"op":"edit","n":1,"text":"完整的新正文"}]}\n' +
      'n 是下面「第几条」的序号，只输出你确实要改的那些条。';
    var user = '用户最初的要求：' + userText + '\n\n' + parts.join('\n\n');

    var t2 = Date.now();
    addStep(cur, '全文发给模型（' + charText(parts.join('').length) + '）');
    renderMsgs();
    App.AI.streamMsgs([{ role: 'system', content: sys }, { role: 'user', content: user }], 0, {
      chunk: function(){},
      done: function(err, full){
        var okCount = 0;
        if (!err) {
          var raw = parseJson(full || '');
          if (raw && raw.ops) {
            raw.ops.forEach(function(o){
              var k = parseInt(o.n, 10);
              if (!(k >= 1 && k <= needList.length)) return;
              var t = String(o.text || '').trim();
              if (!t) return;
              needList[k - 1].text = t.slice(0, App.ManagePlan.CFG.text);
              needList[k - 1]._full = true;
              okCount++;
            });
          }
        }
        if (okCount) addStep(cur, '按全文重写好了 ' + okCount + ' 条', 'ok', Date.now() - t2);
        else addStep(cur, '补全文失败' + (err ? '：' + err.split('\n')[0] : ''), 'bad', Date.now() - t2);
        if (!okCount && !err) cur.warn = '补全文失败，改写结果可能丢内容，执行前看一下预览';
        else if (err) cur.warn = '补全文没成功（' + err.split('\n')[0] + '），改写结果可能丢内容';
        finishPlan(cur, res, map, summary, ms0, meta0);
      }
    });
  }

  function finishPlan(cur, res, map, summary, ms, meta){
    var c = countOps(res.ops);
    busy = false;
    $('mgSend').className = '';
    cur.stage = '';
    cur.plan = { summary: summary || '', ops: res.ops, bad: res.bad, map: map };
    cur.state = c.total ? 'planned' : 'dropped';
    if (!c.total && !summary) cur.plan.summary = '这条指令没落到具体笔记上';
    cur.ms = ms;
    renderMsgs();
    scrollBottom();
  }

  function execMsg(i){
    var m = msgs[i];
    if (!m || m.state !== 'planned') return;
    var c = countOps(pickOps(m.plan.ops));
    if (!c.total) { toast('一项都没选'); return; }
    var total = S.items.length;
    var risky = c.del >= 5 || (total > 0 && c.del / total >= 0.2);
    var broken = 0;
    pickOps(m.plan.ops).forEach(function(op){
      if (op.op !== 'del') return;
      App.ManagePlan.liveIds(op).forEach(function(id){ if (App.Link.backlinks(id).length) broken++; });
    });
    var btn = document.querySelector('[data-act="go"][data-i="' + i + '"]');
    if (risky && !m._confirmed) {
      m._confirmed = true;
      if (btn) { btn.innerHTML = '真的删 ' + c.del + ' 条？再点一次'; btn.className = 'mgb go danger'; }
      toast('这次要删 ' + c.del + ' 条（占 ' + Math.round(c.del / Math.max(total, 1) * 100) + '%）' +
        (broken ? '，其中 ' + broken + ' 条被别的笔记引用着' : '') + '，再点一次确认');
      return;
    }
    snapshot();
    var res = applyOps(pickOps(m.plan.ops));
    if (res && res.ok === false) { addStep(m, '没写成：' + (res.error || '未知错误'), 'bad'); renderMsgs(); toast('没改成：' + (res.error || '未知错误')); return; }
    addStep(m, '已写入：' + sumText(c), 'ok');
    m.state = 'done';
    m.result = c.total;
    renderMsgs();
    App.Drawer.render();
    toast('改好了：' + sumText(c) + (broken ? '（断了 ' + broken + ' 条链）' : ''));
  }

  function sumText(c){
    return (c.add ? '+' + c.add + ' ' : '') + (c.edit ? '~' + c.edit + ' ' : '') +
      (c.merge ? '合' + c.merge + ' ' : '') + (c.split ? '拆' + c.split + ' ' : '') +
      (c.tag ? '标签' + c.tag + ' ' : '') + (c.link ? '↗' + c.link + ' ' : '') +
      (c.del ? '-' + c.del : '').trim();
  }

  /** 别处已经算好的操作，直接进计划预览（不用再跟 AI 聊一轮） */
  function preview(ops, summary){
    if (!ops || !ops.length) { toast('这次没有要改的东西'); return; }
    if (busy) { toast('正在生成，等它说完再开新的'); return; }
    msgs.push({ r: 'u', t: (summary || '') });
    var cur = { r: 'a', t: '', think: '', steps: [], userText: '' };
    addStep(cur, '现成计划 · ' + (summary || ''), 'ok');
    cur.plan = { summary: summary || '', ops: ops, bad: 0, map: [] };
    cur.state = countOps(ops).total ? 'planned' : 'dropped';
    msgs.push(cur);
    openPanel();
  }

  function newChat(){
    if (busy) { toast('正在生成，等它说完再开新的'); return; }
    pinned = null; paintPin();
    msgs = [];
    renderMsgs();
    try { $('mgIn').focus(); } catch(e) {}
  }

  /* ---------- 悬浮球：按住拖动换位置，位置存 ui.json ---------- */
  var fabDrag = null;
  var FAB = 44;

  function placeFab(x, y){
    var f = $('fab'); if (!f) return;
    f.style.left = x + 'px'; f.style.top = y + 'px';
    f.style.right = 'auto'; f.style.bottom = 'auto';
  }

  function saveFabPos(){
    var f = $('fab'); if (!f) return;
    var r = f.getBoundingClientRect();
    var ui = App.Store.readJson('ui.json', {});
    if (!ui || typeof ui !== 'object') ui = {};
    ui.fab = { x: Math.round(r.left), y: Math.round(r.top) };
    App.Store.writeJson('ui.json', ui);
  }

  function fabInit(){
    var f = $('fab'); if (!f) return;
    var vw = window.innerWidth || 360, vh = window.innerHeight || 640;
    var ui = App.Store.readJson('ui.json', null);
    if (ui && ui.fab && typeof ui.fab.x === 'number' && typeof ui.fab.y === 'number') {
      placeFab(
        Math.max(6, Math.min(vw - FAB - 6, ui.fab.x)),
        Math.max(6, Math.min(vh - FAB - 6, ui.fab.y))
      );
      f.setAttribute('data-moved', '1');
    }
    /* 兜底：有些面板里球能看见却收不到 touchend，click 还会来 */
    f.addEventListener('click', function(e){
      if (fabDrag && fabDrag.moved) return;
      openFabOnce('click');
    });
    f.addEventListener('touchstart', function(e){
      if (e.touches.length !== 1) return;
      var r = f.getBoundingClientRect();
      var t = e.touches[0];
      fabDrag = { sx: t.clientX, sy: t.clientY, ox: r.left, oy: r.top, moved: false };
    }, {passive: true});
    f.addEventListener('touchmove', function(e){
      if (!fabDrag) return;
      var t = e.touches[0];
      var dx = t.clientX - fabDrag.sx, dy = t.clientY - fabDrag.sy;
      if (!fabDrag.moved && Math.abs(dx) + Math.abs(dy) < 10) return;   // 手抖不算拖
      fabDrag.moved = true;
      f.className = 'drag';
      var vw2 = window.innerWidth || 360, vh2 = window.innerHeight || 640;
      placeFab(
        Math.max(6, Math.min(vw2 - FAB - 6, fabDrag.ox + dx)),
        Math.max(6, Math.min(vh2 - FAB - 6, fabDrag.oy + dy))
      );
      if (e.cancelable) e.preventDefault();
    }, {passive: false});
    f.addEventListener('touchend', function(e){
      if (!fabDrag) return;
      var moved = fabDrag.moved;
      fabDrag = null;
      if (!moved) {
        /* 拦掉这次触摸补发的 mousedown/click，不然它会把面板里刚聚焦的输入框 blur 掉 */
        if (e.cancelable) e.preventDefault();
        openFabOnce('touchend');
        return;
      }
      f.className = '';
      f.setAttribute('data-moved', '1');
      saveFabPos();
      toast('球挪这了，记下了');
    });
  }

  /* 悬浮球点一下：优先开「问」的对话面板（22-chatui），它不在才退回 AI 管理 */
  function openFab(){
    try { if (App.ChatUI && App.ChatUI.open) { App.ChatUI.open(); return; } } catch(e) {
      try { console.log('[fab] ChatUI.open 报错 ' + e); } catch(e2) {}
    }
    openPanel();
  }

  /* touch 和 click 两条路都会走到这里，600ms 内只开一次（WebView 点完会补发 click） */
  var fabLast = 0;
  function openFabOnce(why){
    var now = Date.now();
    if (now - fabLast < 600) return;
    fabLast = now;
    try { console.log('[fab] ' + why + ' ChatUI=' + (!!(App.ChatUI && App.ChatUI.open))); } catch(e) {}
    openFab();
  }

  function init(){
    fabInit();
    /* 顶部「问」：关掉自己，切回 22-chatui 的对话面板 */
    if ($('mgSeg')) $('mgSeg').onclick = function(ev){
      var b = ev.target.closest ? ev.target.closest('[data-tk]') : null;
      if (!b || b.getAttribute('data-tk') !== 'ask') return;
      closePanel();
      try { if (App.ChatUI) App.ChatUI.open(); } catch(e) {}
    };
    /* 键盘弹起（11-kb 派的事件）时，消息区滚到最新一条，别让输入条压着看不见的话 */
    try {
      document.addEventListener('xbkb', function(e){
        var h = e && e.detail ? e.detail.h : 0;
        if (h > 0 && App.isOpen('mgview')) scrollBottom();
      });
    } catch(e) {}
    if ($('mgPinX')) $('mgPinX').onclick = function(){ pinned = null; paintPin(); };
    if ($('mgNew')) $('mgNew').onclick = newChat;
    if ($('mgHistBtn')) $('mgHistBtn').onclick = function(){ try { App.ChatUI.histOpen(); } catch(e) {} };  // 顶栏「历史」就地弹，不切到「问」（v3.52.0）
    if ($('mgClose')) $('mgClose').onclick = closePanel;
    if ($('mgSend')) $('mgSend').onclick = function(){ send($('mgIn').value); };
    if ($('mgIn')) {
      $('mgIn').onkeydown = function(ev){
        if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); send($('mgIn').value); }
      };
      /* 写长了往上长，别把第二行切掉 */
      $('mgIn').oninput = function(){
        this.style.height = 'auto';
        this.style.height = Math.min(96, Math.max(40, this.scrollHeight)) + 'px';
      };
    }
    if ($('mgMsgs')) {
      $('mgMsgs').onclick = function(ev){
        var t = ev.target;
        var q = t.closest ? t.closest('[data-q]') : null;
        if (q) { send(QUICK[parseInt(q.getAttribute('data-q'), 10)] || ''); return; }
        /* 对照展开：要抢在 data-np 前面，不然点一下就跳去笔记详情了 */
        var df = t.closest ? t.closest('[data-df]') : null;
        if (df) {
          var dpb = df.closest('.mgplan');
          var dmi = dpb ? parseInt(dpb.getAttribute('data-i'), 10) : -1;
          var dmm = msgs[dmi];
          var doi = parseInt(df.getAttribute('data-df'), 10);
          var dop = (dmm && dmm.plan) ? dmm.plan.ops[doi] : null;
          if (dop) { dop._df = !dop._df; renderMsgs(); }
          ev.stopPropagation();
          return;
        }
        /* 勾选圈也要抢在 data-np 前面：整行都带 data-np，晚一步就成了打开笔记 */
        var tg = t.closest ? t.closest('[data-tg]') : null;
        if (tg) {
          var pb = tg.closest('.mgplan');
          var mi = pb ? parseInt(pb.getAttribute('data-i'), 10) : -1;
          var op = (msgs[mi] && msgs[mi].plan)
            ? msgs[mi].plan.ops[parseInt(tg.getAttribute('data-tg'), 10)] : null;
          if (op) {
            var gid = tg.getAttribute('data-gid');
            if (gid) {                               // 删除行：只切这一条
              if (op.on === false) { op.on = true; op.off = {}; }
              op.off = op.off || {};
              if (op.off[gid]) delete op.off[gid]; else op.off[gid] = 1;
            } else {                                 // 其它项：整项开关
              op.on = (op.on === false);
            }
            renderMsgs();
          }
          ev.stopPropagation();
          return;
        }
        var np = t.closest ? t.closest('[data-np]') : null;
        if (np) { App.Link.open(np.getAttribute('data-np')); return; }
        var el = t.closest ? t.closest('[data-act]') : null;
        if (!el) return;
        var act = el.getAttribute('data-act');
        if (act === 'all' || act === 'none') {
          var mi2 = parseInt(el.getAttribute('data-i'), 10);
          var mm = msgs[mi2];
          if (mm && mm.plan) {
            mm.plan.ops.forEach(function(o){
              o.on = (act === 'all');
              if (act === 'all' && o.off) o.off = {};
            });
            renderMsgs();
          }
          return;
        }
        if (act === 'go') execMsg(parseInt(el.getAttribute('data-i'), 10));
        else if (act === 'rescope') rescope(parseInt(el.getAttribute('data-i'), 10));
        else if (act === 'drop') {
          var i = parseInt(el.getAttribute('data-i'), 10);
          if (msgs[i]) { msgs[i].state = 'dropped'; renderMsgs(); }
        } else if (act === 'undo') undoLast();
      };
    }
  }

  App.Manage = {
    init: init, open: openPanel, openWith: openWith, close: closePanel, undo: undoLast, send: send, newChat: newChat,
    scrollBottom: scrollBottom,
    _pinned: function(){ return pinned; }, _applyScope: applyScope,
    _fab: function(){ return FAB; },
    _parse: parseJson, _check: check, _noteLines: noteLines, _apply: applyOps,
    _preview: preview, _joinNotes: joinNotes,
    _count: countOps, _pick: pickOps, _snapshot: snapshot, _stage2: stage2, _finish: finishPlan,
    _scope: scopeOf, _applyScope: applyScope, _localScope: localScope, _rescope: rescope, _tagDiff: tagDiff,
    _planHtml: planHtml,
    _msgs: function(){ return msgs; }
  };
})(window.App = window.App || {});
