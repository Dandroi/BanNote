/* BanNote · 64-manage-apply —— 执行 / 撤销快照
   只认校验过的 ops；改数据一律走 Store.batch，执行前留 undo.json。
   出口：App.ManageApply */
(function(App){
  'use strict';
  var S = App.State;
  var toast = App.toast;

  /* ---------- 执行 ---------- */
  /** 合并时没让 AI 重写正文，就按时间顺序原样拼起来（去掉整段重复的） */
  function joinNotes(list){
    var out = [], seen = {};
    (list || []).forEach(function(it){
      var t = String((it && it.text) || '').trim();
      if (!t) return;
      var k = t.replace(/\s+/g, '');
      if (seen[k]) return;
      seen[k] = 1;
      out.push(t);
    });
    return out.join('\n\n');
  }

  function applyOps(ops){
    var now = Date.now();
    /* 计划里用到的新分类：等批量成功之后再建，失败时不留半截副作用（v3.53.3 修） */
    var newTypes = [];
    ops.forEach(function(op){
      if (op.type && !App.Types.has(op.type) && newTypes.indexOf(op.type) < 0) newTypes.push(op.type);
    });
    var res = App.Store.batch(function(items){
      var next = items.slice();
      var delSet = {};
      ops.forEach(function(op){ if (op.op === 'del') App.ManagePlan.liveIds(op).forEach(function(id){ delSet[id] = 1; }); });
      ops.forEach(function(op){
        if (op.op === 'add') {
          next.push({
            id: App.uid(), ts: now, mt: now, type: op.type || App.Types.def(), text: op.text,
            tags: op.tags || [], imgs: [], audios: [], links: App.extractLinks(op.text),
            pin: false, src: 'ai'
          });
        } else if (op.op === 'link') {
          var src = null, dst = null;
          next.forEach(function(it){
            if (it.id === op.from) src = it;
            if (it.id === op.to) dst = it;
          });
          if (src && dst) {
            var tok = App.Link.token(dst);
            if ((src.text || '').indexOf(tok) < 0) {
              src.text = (src.text ? src.text.replace(/\s+$/, '') + '\n' : '') + tok;
              src.links = App.extractLinks(src.text);
              src.mt = now;
            }
          }
        } else if (op.op === 'edit') {
          next.forEach(function(it){
            if (op.ids.indexOf(it.id) < 0) return;
            if (op.text !== undefined) { it.text = op.text; it.links = App.extractLinks(op.text); }
            if (op.type !== undefined) it.type = op.type;
            if (op.tags !== undefined) it.tags = op.tags;
            it.mt = now;
          });
        } else if (op.op === 'tagadd' || op.op === 'tagdel') {
          next.forEach(function(it){
            if (op.ids.indexOf(it.id) < 0) return;
            if (op.op === 'tagadd') {
              it.tags = it.tags || [];
              op.tags.forEach(function(t){ if (it.tags.indexOf(t) < 0) it.tags.push(t); });
            } else {
              it.tags = (it.tags || []).filter(function(t){ return op.tags.indexOf(t) < 0; });
            }
            it.mt = now;
          });
        } else if (op.op === 'merge') {
          var keep = null;
          next.forEach(function(it){ if (it.id === op.ids[0]) keep = it; });
          if (!keep) return;
          var others = next.filter(function(it){ return op.ids.indexOf(it.id) > 0; });
          var all = [keep].concat(others);
          var imgs = [], audios = [];
          all.forEach(function(it){
            (it.imgs || []).forEach(function(x){ if (imgs.indexOf(x) < 0) imgs.push(x); });
            (it.audios || []).forEach(function(x){ audios.push(x); });
          });
          keep.text = (op.text !== undefined) ? op.text : joinNotes(all);
          keep.imgs = imgs;
          keep.audios = audios;
          if (op.type !== undefined) keep.type = op.type;
          if (op.tags !== undefined) {
            keep.tags = op.tags;
          } else {
            var mtg = [];
            all.forEach(function(it){ (it.tags || []).forEach(function(t){ if (mtg.indexOf(t) < 0) mtg.push(t); }); });
            keep.tags = mtg.slice(0, App.ManagePlan.CFG.tags);
          }
          keep.links = App.extractLinks(keep.text);
          keep.mt = now;
          others.forEach(function(it){ delSet[it.id] = 1; });
        } else if (op.op === 'split') {
          var ssrc = null;
          next.forEach(function(it){ if (it.id === op.ids[0]) ssrc = it; });
          if (!ssrc || !op.parts || op.parts.length < 2) return;
          var stok = App.Link.token(ssrc);
          var baseType = ssrc.type, baseTags = (ssrc.tags || []).slice();
          var p0 = op.parts[0];
          ssrc.text = p0.text;
          if (p0.type) ssrc.type = p0.type;
          if (p0.tags) ssrc.tags = p0.tags;
          ssrc.links = App.extractLinks(ssrc.text);
          ssrc.mt = now;
          for (var sp = 1; sp < op.parts.length; sp++){
            var one = op.parts[sp];
            var tx = one.text + (stok ? '\n\n↗ ' + stok : '');
            next.push({
              id: App.uid(), ts: now, mt: now, type: one.type || baseType,
              text: tx, tags: one.tags || baseTags.slice(), imgs: [], audios: [],
              links: App.extractLinks(tx), pin: false, src: 'ai'
            });
          }
        }
      });
      if (Object.keys(delSet).length) next = next.filter(function(it){ return !delSet[it.id]; });
      return next;
    });
    if (res && res.ok !== false && newTypes.length) {
      /* 批量成了才把新分类登记上；不能用 remove 回滚——它会把这分类的旧笔记搬走 */
      newTypes.forEach(function(n){ try { App.Types.add(n); } catch(e) {} });
    }
    return res;
  }

  function snapshot(){
    try {
      App.Store.writeJson('undo.json', { ts: Date.now(), n: S.items.length, lines: App.Store.allJson() });
    } catch(e) {}
  }

  function undoLast(){
    var u = App.Store.readJson('undo.json', null);
    if (!u || !u.lines) { toast('没有可撤销的改动'); return; }
    try { XB.rewrite(u.lines); } catch(e) { toast('撤销失败：' + e); return; }
    App.Store.init();
    App.Store.syncIndex();
    App.List.render();
    App.Drawer.render();
    App.Drawer.reloadMeta();
    App.Store.writeJson('undo.json', {});
    toast('已撤销，回到 ' + u.n + ' 条');
  }

  /* 过程记录：像工具调用日志，让用户看见它到底干了啥 */

  App.ManageApply = {
    joinNotes: joinNotes, applyOps: applyOps, snapshot: snapshot, undoLast: undoLast
  };
})(window.App = window.App || {});
