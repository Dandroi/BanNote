/* BanNote · 34-draft —— 编辑器草稿的落盘
   只管「读 / 存 / 清 / 时间文案」，不碰界面、不碰笔记库；35-composer 调它。
   一个目标一份草稿：写新笔记 key 是 '@new'，改某条笔记 key 是那条的 id。
   文件 files/draft.json：{v:1, d:{key:{t,ty,tags,imgs,audios,tin,mt}}}
   规矩：空草稿不落盘（正文空 + 没图没语音 + 没半截标签 = 直接删掉）。 */
(function(App){
  'use strict';

  var FILE = 'draft.json';
  var MAX = 8;                        // 最多留 8 份（新笔记 + 7 条改到一半的）
  var TTL = 7 * 24 * 60 * 60 * 1000;  // 一周没碰就扔
  var NEW = '@new';

  function read(){
    var o = null;
    try { o = App.Store.readJson(FILE, null); } catch(e) { o = null; }
    if (!o || o.v !== 1 || !o.d || typeof o.d !== 'object') return { v: 1, d: {} };
    return o;
  }
  function write(o){
    try { App.Store.writeJson(FILE, o); } catch(e) {}
  }

  /* 只认正文 / 图 / 语音 / 没回车确认的半截标签；只挑了分类或标签不算写了东西 */
  function empty(d){
    if (!d) return true;
    if (String(d.t || '').trim()) return false;
    if ((d.imgs || []).length) return false;
    if ((d.audios || []).length) return false;
    if (String(d.tin || '').trim()) return false;
    return true;
  }

  function keep(o, now){
    var d = o.d, keys = Object.keys(d);
    keys = keys.filter(function(k){
      var x = d[k];
      if (!x || typeof x !== 'object') return false;
      if (empty(x)) return false;
      if (now - (x.mt || 0) > TTL) return false;
      return true;
    });
    keys.sort(function(a, b){ return (d[b].mt || 0) - (d[a].mt || 0); });
    var out = {};
    keys.slice(0, MAX).forEach(function(k){ out[k] = d[k]; });
    o.d = out;
    return o;
  }

  function save(key, snap){
    if (!key) return;
    var o = read();
    if (empty(snap)) { delete o.d[key]; }
    else { o.d[key] = snap; if (!snap.mt) snap.mt = Date.now(); }
    write(keep(o, Date.now()));
  }

  function get(key){
    if (!key) return null;
    var o = read(), x = o.d[key];
    if (!x) return null;
    if (Date.now() - (x.mt || 0) > TTL) return null;
    if (empty(x)) return null;
    return x;
  }

  function drop(key){
    if (!key) return;
    var o = read();
    if (!(key in o.d)) return;
    delete o.d[key];
    write(o);
  }

  /* 笔记被删了，改它的草稿也没意义；ids 是「现在还存在的 id」表 */
  function prune(ids){
    if (!ids) return;
    var o = read(), changed = false;
    Object.keys(o.d).forEach(function(k){
      if (k === NEW) return;
      if (!ids[k]) { delete o.d[k]; changed = true; }
    });
    if (changed) write(o);
  }

  function ago(ms, now){
    now = now || Date.now();
    var s = Math.max(0, Math.round((now - (ms || 0)) / 1000));
    if (s < 60) return '刚刚';
    if (s < 3600) return Math.floor(s / 60) + ' 分钟前';
    if (s < 86400) return Math.floor(s / 3600) + ' 小时前';
    return Math.floor(s / 86400) + ' 天前';
  }

  /* 导入备份用：备份里有、本地没有的草稿补进来；同一个目标以本地为准（别盖掉正在写的）。
     补完照规矩过一遍 keep()：空草稿不留、超过一周扔、最多 8 份。 */
  function mergeFrom(src){
    if (!src || src.v !== 1 || !src.d || typeof src.d !== 'object') return 0;
    var o = read(), added = {};
    Object.keys(src.d).forEach(function(k){
      var x = src.d[k];
      if (!x || typeof x !== 'object') return;
      if (o.d[k]) return;
      if (empty(x)) return;
      o.d[k] = x; added[k] = 1;
    });
    if (!Object.keys(added).length) return 0;
    var kept = keep(o, Date.now());
    write(kept);
    /* 返回真正留下几份：补进来的可能因为过期 / 超出 8 份被 keep() 扔掉 */
    return Object.keys(added).filter(function(k){ return kept.d[k]; }).length;
  }

  App.Draft = {
    NEW: NEW, FILE: FILE,
    read: read, save: save, get: get, drop: drop, prune: prune,
    empty: empty, ago: ago, mergeFrom: mergeFrom
  };
})(window.App = window.App || {});
