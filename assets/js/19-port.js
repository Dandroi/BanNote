/* BanNote · 19-port —— 导入 / 导出
   导入认两种 zip：
     · flomo 导出的（里面有 html）→ Java 解到 import/ → 这里解析 html → 图片搬进 img/ → Store.addMany
     · BanNote 自己导出的（根上有 memo.jsonl）→ 按 id 合并笔记 + 只搬引用到的附件 + 并 meta/profile/insights
   导出：Java 把数据目录里的笔记 / 图片 / 语音打成 zip 写到用户选的位置（不含 ai.json，key 不出去）
   界面借用设置页的 #portOut，不自己开面板；进度靠 Java 的两个回调 __onZip / __onExport。 */
(function(App){
  'use strict';
  var S = App.State;
  var $ = App.$, toast = App.toast, tagPath = App.Tags.path;
  var busy = false;

  function out(t, cls){
    var o = $('portOut');
    if (!o) return;
    o.className = 'aiout on' + (cls ? ' ' + cls : '');
    o.textContent = t;
  }

  /* ---------------- 解析（纯函数，便于测试） ---------------- */

  function ents(s){
    return String(s == null ? '' : s)
      .replace(/&nbsp;/g, ' ')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#x27;/g, "'")
      .replace(/&amp;/g, '&');
  }

  function htmlText(h){
    var s = String(h == null ? '' : h)
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<li[^>]*>/gi, '\n- ')
      .replace(/<\/(p|div|blockquote|h\d)>/gi, '\n')
      .replace(/<[^>]*>/g, '');
    s = ents(s);
    return s.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  function parseTs(s){
    var m = /(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(String(s || ''));
    if (!m) return 0;
    var d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
    return isNaN(d.getTime()) ? 0 : d.getTime();
  }

  var TAG_RE = /(^|\s)#([^\s#，。！？、,.!?;；:：()（）\[\]]{1,30})/g;

  function pullTags(text){
    var tags = [], m;
    TAG_RE.lastIndex = 0;
    while ((m = TAG_RE.exec(text))) {
      if (tags.indexOf(m[2]) < 0) tags.push(m[2]);
    }
    return tags;
  }

  function stripTags(text){
    return text.replace(TAG_RE, '$1').replace(/[ \t]{2,}/g, ' ').trim();
  }

  /** flomo 导出 html → [{ts, html, imgs, auds, tags}] */
  function parseFlomo(html){
    var res = [];
    var parts = String(html || '').split('<div class="memo"');
    for (var i = 1; i < parts.length; i++) {
      var p = parts[i];
      var mt = /class="time"[^>]*>([\s\S]*?)<\/div>/.exec(p);
      if (!mt) continue;
      var mc = /class="content"[^>]*>([\s\S]*?)<\/div>/.exec(p);
      var body = mc ? mc[1] : '';
      var imgs = [], auds = [], tags = [];
      p.replace(/<img[^>]+src="([^"]+)"/g, function(_, s){ imgs.push(ents(s)); return ''; });
      p.replace(/<audio[^>]+src="([^"]+)"/g, function(_, s){ auds.push(ents(s)); return ''; });
      // flomo 把标签放在 memo 的 data-tags 属性里（JSON 数组），比正文里抽准
      var mtag = /^\s*data-tags="([^"]*)"/.exec(p);
      if (mtag) {
        try {
          var arr = JSON.parse(ents(mtag[1]));
          if (arr && arr.length) tags = arr.filter(function(t){ return typeof t === 'string' && t; });
        } catch(e) {}
      }
      res.push({ ts: parseTs(mt[1]), html: body, imgs: imgs, auds: auds, tags: tags });
    }
    return res;
  }

  function fp(ts, text){ return ts + '|' + String(text || '').replace(/\s+/g, '').slice(0, 40); }

  function extOf(src, dflt){
    var m = /\.([a-z0-9]{2,5})(?:[?#]|$)/i.exec(String(src || ''));
    return m ? '.' + m[1].toLowerCase() : dflt;
  }

  /** 原始解析结果 → BanNote 条目 + 要搬的文件清单；dir 是 html 在 import/ 下的目录前缀 */
  function toItems(raw, dir){
    dir = dir || '';
    var exist = {}, seen = {}, items = [], moves = [], skipped = 0, remote = 0;
    S.items.forEach(function(it){ exist[fp(it.ts, it.text)] = 1; });
    raw.forEach(function(r){
      if (!r.ts) { skipped++; return; }
      var text = htmlText(r.html);
      var tags = (r.tags && r.tags.length ? r.tags : pullTags(text))
        .map(function(t){ return tagPath(t); }).filter(Boolean);
      text = stripTags(text);
      if (!text && !r.imgs.length && !r.auds.length) { skipped++; return; }
      var k = fp(r.ts, text);
      if (exist[k] || seen[k]) { skipped++; return; }
      seen[k] = 1;
      var it = {
        id: 'fl' + r.ts.toString(36) + Math.random().toString(36).slice(2, 6),
        ts: r.ts, mt: r.ts, type: App.Types.def(), text: text, tags: tags,
        imgs: [], audios: [], links: App.extractLinks(text), pin: false
      };
      r.imgs.forEach(function(src, idx){
        if (src.indexOf('file/') !== 0) { remote++; return; }
        var name = 'f' + r.ts + '-' + idx + extOf(src, '.jpg');
        moves.push({ f: 'import/' + dir + src, t: 'img/' + name });
        it.imgs.push('img/' + name);
      });
      r.auds.forEach(function(src, idx){
        if (src.indexOf('file/') !== 0) { remote++; return; }
        var name = 'r' + r.ts + '-' + idx + extOf(src, '.m4a');
        moves.push({ f: 'import/' + dir + src, t: 'audio/' + name });
        it.audios.push({ p: 'audio/' + name, ms: 0 });
      });
      items.push(it);
    });
    return { items: items, moves: moves, skipped: skipped, remote: remote };
  }

  /* ---------------- 导入 ---------------- */

  function importZip(){
    if (busy) { toast('上一个还在跑，等它完'); return; }
    busy = true;
    out('选一个备份 zip\n· BanNote 自己导出的（BanNote-backup-日期-时间）\n· flomo 导出的压缩包\n两种都认。');
    try { XB.pickZip(); }
    catch(e) { busy = false; out('打不开文件选择器：' + e, 'err'); }
  }

  function doImport(htmlName){
    var html = '';
    try { html = XB.readRel('import/' + htmlName); } catch(e) {}
    if (!html) { busy = false; out('读不到 import/' + htmlName, 'err'); return; }

    var raw = parseFlomo(html);
    if (!raw.length) {
      busy = false;
      out('这个 html 里没解析出笔记。\n如果 flomo 改了导出格式，把 zip 发我看看。', 'err');
      return;
    }

    var res = toItems(raw, htmlName.replace(/[^\/]*$/, ''));
    var moved = 0;
    if (res.moves.length) {
      try { moved = XB.moveFiles(JSON.stringify(res.moves)) | 0; } catch(e) { moved = 0; }
    }
    if (res.items.length) App.Store.addMany(res.items);
    try { XB.clearDir('import'); } catch(e) {}

    var lines = [];
    lines.push(res.items.length ? '✓ 导入完成' : '这次没有新笔记');
    lines.push('解析到 ' + raw.length + ' 条，新增 ' + res.items.length + ' 条，跳过重复/空 ' + res.skipped + ' 条');
    if (res.moves.length) lines.push('图片和语音：搬了 ' + moved + ' / ' + res.moves.length + ' 个文件');
    if (res.remote) lines.push('有 ' + res.remote + ' 个远程附件没搬（只搬了 zip 里的本地文件）');
    out(lines.join('\n'), res.items.length ? 'ok' : '');
    busy = false;
    if (res.items.length) toast('导入了 ' + res.items.length + ' 条');
  }

  /* ---------------- BanNote 自家备份恢复 ---------------- */

  /** 'a/memo.jsonl' → 'a/'，'memo.jsonl' → '' */
  function dirOf(name){
    var i = String(name || '').lastIndexOf('/');
    return i >= 0 ? name.slice(0, i + 1) : '';
  }

  function jread(rel, dflt){
    try { var s = XB.readRel(rel); return s ? JSON.parse(s) : dflt; }
    catch(e) { return dflt; }
  }

  /** 附件路径只认数据目录里的 img/ audio/，防止备份包带 ../ 之类 */
  function relOk(p){
    return typeof p === 'string' && /^(img|audio)\/[^\/]+$/.test(p) && p.indexOf('..') < 0;
  }

  /** memo.jsonl 文本 → 新条目（已经有同 id 的跳过，重复导入是幂等的） */
  function banItems(raw){
    var have = {};
    S.items.forEach(function(it){ have[it.id] = 1; });
    var seen = {}, items = [], skipped = 0, bad = 0;
    String(raw || '').split('\n').forEach(function(line){
      line = line.trim(); if (!line) return;
      var o;
      try { o = JSON.parse(line); } catch(e) { bad++; return; }
      if (!o || typeof o.id !== 'string' || !o.id) { bad++; return; }
      if (have[o.id] || seen[o.id]) { skipped++; return; }
      seen[o.id] = 1;
      var ts = +o.ts || 0;
      items.push({
        id: o.id,
        ts: ts || Date.now(),
        mt: +o.mt || ts || Date.now(),
        type: String(o.type || '').trim() || App.Types.def(),
        text: String(o.text || ''),
        tags: (Array.isArray(o.tags) ? o.tags : []).map(tagPath).filter(Boolean)
          .filter(function(t, i, a){ return a.indexOf(t) === i; }),
        imgs: (Array.isArray(o.imgs) ? o.imgs : []).filter(relOk),
        audios: (Array.isArray(o.audios) ? o.audios : []).filter(function(a){ return a && relOk(a.p); })
          .map(function(a){ return { p: a.p, ms: +a.ms || 0 }; }),
        links: Array.isArray(o.links) ? o.links : [],
        pin: !!o.pin
      });
    });
    return { items: items, skipped: skipped, bad: bad };
  }

  /** 备份里哪些附件要搬：只搬新条目引用到的，孤儿文件不进数据目录 */
  function planFiles(name, items){
    var dir = dirOf(name), want = {}, seen = {};
    items.forEach(function(it){
      it.imgs.forEach(function(p){ want[p] = 1; });
      it.audios.forEach(function(a){ want[a.p] = 1; });
      if (it.id) want['article/' + it.id + '.txt'] = 1;   /* 抓下来的网页正文按笔记 id 命名 */
    });
    var moves = [], art = [];
    ['img', 'audio', 'article'].forEach(function(sub){
      var list = [];
      try { list = JSON.parse(XB.listFiles('import/' + dir + sub) || '[]'); } catch(e) { list = []; }
      if (!Array.isArray(list)) return;
      list.forEach(function(f){
        if (!f || f.d || !f.n) return;
        var rel = sub + '/' + f.n;
        if (!want[rel] || seen[rel]) return;
        seen[rel] = 1;
        (sub === 'article' ? art : moves).push({ f: 'import/' + dir + rel, t: rel });
      });
    });
    var miss = 0;
    Object.keys(want).forEach(function(p){
      if (p.indexOf('article/') === 0) return;        /* 正文不是每条都有，不算缺附件 */
      if (!seen[p]) miss++;
    });
    return { moves: moves, miss: miss, art: art };
  }

  /** 置顶标签：并集，不覆盖现有的 */
  function mergeMeta(dir){
    var src = jread('import/' + dir + 'meta.json', null);
    if (!src || !Array.isArray(src.pinned)) return 0;
    var cur = App.Store.readJson('meta.json', null) || {};
    var p = Array.isArray(cur.pinned) ? cur.pinned.slice() : [];
    var add = 0;
    src.pinned.forEach(function(t){
      if (typeof t === 'string' && t && p.indexOf(t) < 0) { p.push(t); add++; }
    });
    if (add) { cur.pinned = p; App.Store.writeJson('meta.json', cur); }
    return add;
  }

  /** 我的资料：本地是空的才用备份里的，别盖掉他已经填的 */
  function mergeProfile(dir){
    var src = jread('import/' + dir + 'profile.json', null);
    if (!src || typeof src !== 'object') return false;
    var cur = App.Store.readJson('profile.json', null);
    if (cur && (cur.name || cur.gender || cur.birth || cur.about)) return false;
    var p = {
      name: String(src.name || '').slice(0, 20),
      gender: ['男', '女', '其他'].indexOf(src.gender) >= 0 ? src.gender : '',
      birth: /^\d{4}-\d{2}-\d{2}$/.test(src.birth || '') ? src.birth : '',
      about: String(src.about || '').slice(0, 200)
    };
    if (!p.name && !p.gender && !p.birth && !p.about) return false;
    App.Store.writeJson('profile.json', p);
    return true;
  }

  /** 分类：备份里的分类名补进来（同名不动，默认/收件箱以本机为准） */
  function mergeTypes(dir){
    var src = jread('import/' + dir + 'types.json', null);
    if (!src || !Array.isArray(src.list)) return 0;
    var add = 0;
    src.list.forEach(function(x){
      if (!x || !x.n || App.Types.has(x.n)) return;
      if (App.Types.add(x.n, x.c).ok) add++;
    });
    return add;
  }

  /** AI 视角按 id 并、报告按 ts+视角 去重，最多留 30 份 */
  function mergeInsights(dir){
    var src = jread('import/' + dir + 'insights.json', null);
    if (!src || typeof src !== 'object') return { v: 0, r: 0 };
    var cur = App.Store.readJson('insights.json', null) || {};
    var views = Array.isArray(cur.views) ? cur.views : [];
    var ids = {};
    views.forEach(function(v){ if (v && v.id) ids[v.id] = 1; });
    var vAdd = 0;
    (Array.isArray(src.views) ? src.views : []).forEach(function(v){
      if (!v || !v.id || ids[v.id]) return;
      ids[v.id] = 1; views.push(v); vAdd++;
    });
    var runs = Array.isArray(cur.runs) ? cur.runs.slice() : [];
    var key = {};
    runs.forEach(function(r){ key[(r && r.ts) + '|' + (r && r.viewName)] = 1; });
    var rAdd = 0;
    (Array.isArray(src.runs) ? src.runs : []).forEach(function(r){
      if (!r || !r.ts || !r.text) return;
      var k = r.ts + '|' + r.viewName;
      if (key[k]) return;
      key[k] = 1; runs.push(r); rAdd++;
    });
    if (!vAdd && !rAdd) return { v: 0, r: 0 };
    runs.sort(function(a, b){ return (b.ts || 0) - (a.ts || 0); });
    cur.views = views;
    cur.runs = runs.slice(0, 30);
    App.Store.writeJson('insights.json', cur);
    return { v: vAdd, r: rAdd };
  }

  /** 调各模块自己的合并入口；模块没加载、备份里没这个文件、出错，都当没合并 */
  function mergeVia(mod, file, dir){
    var src = jread('import/' + dir + file, null);
    if (!src || !mod || typeof mod.mergeFrom !== 'function') return null;
    try { return mod.mergeFrom(src); } catch(e) { return null; }
  }

  function doImportBan(name){
    var raw = '';
    try { raw = XB.readRel('import/' + name); } catch(e) {}
    if (!raw) { busy = false; out('读不到 import/' + name, 'err'); return; }

    var dir = dirOf(name);
    // 先留一份现场，出问题还能捞回来
    var snap = false;
    try { XB.writeText('memo.before-import.jsonl', XB.load() || ''); snap = true; } catch(e) {}

    var res = banItems(raw);
    var plan = planFiles(name, res.items);
    var moved = 0;
    for (var i = 0; i < plan.moves.length; i += 300) {
      try { moved += XB.moveFiles(JSON.stringify(plan.moves.slice(i, i + 300))) | 0; } catch(e) {}
    }
    var artMoved = 0;
    for (var j = 0; j < plan.art.length; j += 300) {
      try { artMoved += XB.moveFiles(JSON.stringify(plan.art.slice(j, j + 300))) | 0; } catch(e) {}
    }
    if (res.items.length) App.Store.addMany(res.items);

    var metaAdd = mergeMeta(dir);
    var profSet = mergeProfile(dir);
    var ins = mergeInsights(dir);
    var typeAdd = mergeTypes(dir);
    /* v3.25.0 之前这几样只导出、不恢复；现在各模块自己合并，规矩留在模块里 */
    var prm = mergeVia(App.Prompts, 'prompts.json', dir) || 0;
    var drf = mergeVia(App.Draft, 'draft.json', dir) || 0;
    var cht = mergeVia(App.Chat, 'chats.json', dir) || 0;
    var dlg = mergeVia(App.Dialog, 'dialogs.json', dir) || 0;
    var stl = mergeVia(App.Settle, 'settle.json', dir) || { snaps: 0, propose: false };
    var fed = mergeVia(App.Feed, 'feed.json', dir) || { feeds: 0, items: 0, picks: false };
    var gls = mergeVia(App.Gloss, 'gloss.json', dir) || 0;
    try { XB.clearDir('import'); } catch(e) {}

    if (metaAdd) { try { App.Drawer.reloadMeta(); App.Drawer.render(); } catch(e) {} }
    if (profSet) { try { App.Profile.reload(); App.Drawer.render(); } catch(e) {} }

    var total = 0;
    raw.split('\n').forEach(function(x){ if (x.trim()) total++; });
    var lines = ['✓ BanNote 备份恢复完成'];
    lines.push('包里 ' + total + ' 行，新增 ' + res.items.length + ' 条，跳过已有 ' + res.skipped + ' 条' +
      (res.bad ? '，坏行 ' + res.bad : ''));
    if (plan.moves.length) {
      lines.push('图片语音：搬了 ' + moved + ' / ' + plan.moves.length + ' 个' + (plan.miss ? '，有 ' + plan.miss + ' 个找不到' : ''));
    } else if (plan.miss) {
      lines.push('有 ' + plan.miss + ' 个附件在这份包里找不到');
    }
    if (metaAdd) lines.push('置顶标签 +' + metaAdd);
    if (profSet) lines.push('我的资料：用备份里的补上了');
    if (typeAdd) lines.push('分类 +' + typeAdd);
    if (ins.v || ins.r) lines.push('AI：视角 +' + ins.v + '，报告 +' + ins.r);
    if (prm) lines.push('提示词 +' + prm);
    if (drf) lines.push('草稿 +' + drf + ' 份');
    if (cht) lines.push('对话记录 +' + cht + ' 份');
    if (stl.snaps) lines.push('主题页旧版 +' + stl.snaps + ' 份');
    if (stl.propose) lines.push('AI 推荐候选：用备份里更新的那份');
    if (fed.feeds) lines.push('信源 +' + fed.feeds);
    if (fed.items) lines.push('资讯条目 +' + fed.items);
    if (fed.picks) lines.push('今日精选：用备份里更新的那份');
    if (gls) lines.push('解释过的概念 +' + gls);
    if (artMoved) lines.push('网页正文：搬了 ' + artMoved + ' 篇');
    if (snap) lines.push('导入前的数据存成了 memo.before-import.jsonl');

    out(lines.join('\n'), res.items.length ? 'ok' : '');
    busy = false;
    if (res.items.length) toast('恢复了 ' + res.items.length + ' 条');
  }

  window.__onZip = function(ok, name, err, type){
    if (!ok) { busy = false; out('没导成：' + (err || '未知原因'), 'err'); return; }
    if (type === 'ban') {
      out('压缩包解开了：' + name + '\n这是 BanNote 自己的备份，正在合并…');
      setTimeout(function(){
        try { doImportBan(name); }
        catch(e) { busy = false; out('恢复出错：' + e, 'err'); }
      }, 40);
      return;
    }
    out('压缩包解开了：' + name + '\n正在解析…（条数多的话停一会儿）');
    setTimeout(function(){
      try { doImport(name); }
      catch(e) { busy = false; out('解析出错：' + e, 'err'); }
    }, 40);
  };

  /* ---------------- 导出 ---------------- */

  function exportZip(){
    if (busy) { toast('上一个还在跑，等它完'); return; }
    busy = true;
    out('选保存位置…\n会打包：笔记、图片、语音、提示词库、AI 沉淀、对话、信源、草稿、网页正文、主题设置。\nAI 的 Key 不在里面（避免泄露）。\n恢复时全部自动合并（本地已有的不覆盖），只有主题背景和界面设置不恢复。');
    try {
      App.Store.flush();            // 还没落盘的改动先写下去
      App.Store.flushIndex(true);   // 索引是打包内容之一，别带一份旧的
      XB.pickExport();
    }
    catch(e) { busy = false; out('打不开保存框：' + e, 'err'); }
  }

  window.__onExport = function(ok, msg){
    busy = false;
    if (ok) {
      out('✓ 导出好了\n文件名 BanNote-backup-日期-时间.zip\n放哪儿了你选的位置里。\n要恢复的时候把 zip 发我，我帮你装回去。', 'ok');
      toast('导出完成');
    } else {
      out('导出失败：' + (msg || '未知原因'), 'err');
    }
  };

  App.Port = {
    importBackup: importZip, importFlomo: importZip, exportZip: exportZip,
    // 下面几个给测试用
    parseFlomo: parseFlomo, toItems: toItems, htmlText: htmlText,
    parseTs: parseTs, pullTags: pullTags, stripTags: stripTags,
    _banItems: banItems, _planFiles: planFiles, _dirOf: dirOf, _relOk: relOk,
    _mergeMeta: mergeMeta, _mergeProfile: mergeProfile,
    _mergeInsights: mergeInsights, _mergeTypes: mergeTypes, _doImportBan: doImportBan
  };
})(window.App = window.App || {});
