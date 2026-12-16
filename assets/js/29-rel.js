/* BanNote · 29-rel —— 关联（上下文）与主题页
   三块全是现算的，不落盘、不加字段：
     · 被引用   = 别的笔记里 [[标题|id]] 指过来（同 Link.backlinks）
     · 提到过   = 别的笔记正文里出现了这条的首句，但没打双链 → 点了「连上」才写
     · 同标签   = tags 有交集，按修改时间倒序
   主题页 = 一条普通笔记（type = 主题页），正文里引用的碎片按双链现算，挂在卡片和详情下面。
   一条铁律：这里不自动改任何人的正文，只有点「连上」才写。
   出口：App.Rel.{THEME,isTheme,find,title,keys,mentions,sames,blocks,render,link,linkAll,cardExtra,asTheme,counts} */
(function(App){
  'use strict';
  var S = App.State;
  var $ = App.$, esc = App.esc, toast = App.toast;

  var THEME = '主题页';
  var MIN_KW = 6;    // 短于 6 个字全当噪音（「好的」「收到」撞一片）
  var MAX_KW = 16;

  function find(id){
    for (var i = 0; i < S.items.length; i++) if (S.items[i].id === id) return S.items[i];
    return null;
  }
  function isTheme(it){ return !!it && it.type === THEME; }

  /* 把一行文字洗成可比较的纯文字：双链、链接、md 符号都不算内容 */
  function clean(s){
    return String(s || '')
      .replace(/\[\[[^\]]*\]\]/g, ' ')
      .replace(/https?:\/\/\S+/g, ' ')
      .replace(/[#>*_`~]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /* 一条笔记的「标题候选」：首行 + 第一句，各截 16 字 */
  function title(it){
    var ks = keys(it);
    return ks.length ? ks[0] : '';
  }
  function keys(it){
    var t = String((it && it.text) || '');
    var out = [];
    function add(s){
      s = clean(s).replace(/^[，。！？；、,.!?;:：\s]+/, '').replace(/[，。！？；、,.!?;:：\s]+$/, '');
      if (s.length < MIN_KW) return;
      s = s.slice(0, MAX_KW).trim();
      if (s.length >= MIN_KW && out.indexOf(s) < 0) out.push(s);
    }
    var lines = t.split('\n').filter(function(x){ return clean(x); });
    if (lines.length) add(lines[0]);
    add(t.split(/[。！？；\n]/)[0]);
    if (!out.length) add(clean(t).slice(0, MAX_KW));
    return out.slice(0, 2);
  }

  /* 提到过（没连上）：别的笔记正文里有这条的首句，但没有双链指向它 */
  function mentions(id){
    var me = find(id); if (!me) return [];
    var ks = keys(me); if (!ks.length) return [];
    var out = [];
    S.items.forEach(function(o){
      if (o.id === id) return;
      var txt = String(o.text || '');
      if (!txt) return;
      var ls = App.Link.parse(txt);
      for (var i = 0; i < ls.length; i++) if (ls[i].id === id) return;   // 已经连上了
      for (var j = 0; j < ks.length; j++) {
        var p = txt.indexOf(ks[j]);
        if (p >= 0) { out.push({ it: o, kw: ks[j], at: p }); return; }
      }
    });
    out.sort(function(a, b){ return (b.it.mt || b.it.ts) - (a.it.mt || a.it.ts); });
    return out;
  }

  function sames(id, skip){
    var me = find(id); if (!me) return [];
    var tg = me.tags || [];
    if (!tg.length) return [];
    skip = skip || {};
    return S.items.filter(function(o){
      if (o.id === id || skip[o.id]) return false;
      return (o.tags || []).some(function(t){ return tg.indexOf(t) >= 0; });
    }).sort(function(a, b){ return (b.mt || b.ts) - (a.mt || a.ts); }).slice(0, 5);
  }

  function blocks(id){
    var backs = App.Link.backlinks(id);
    var ments = mentions(id);
    var skip = {};
    backs.forEach(function(x){ skip[x.id] = 1; });
    ments.forEach(function(x){ skip[x.it.id] = 1; });
    return { backs: backs, ments: ments, sames: sames(id, skip) };
  }

  function counts(id){
    var b = blocks(id);
    return { backs: b.backs.length, ments: b.ments.length, sames: b.sames.length };
  }

  function dayOf(it){
    var d = new Date(it.ts);
    return (d.getMonth() + 1) + '-' + (d.getDate() < 10 ? '0' : '') + d.getDate();
  }

  /* ---------- 详情弹窗里的关联区 ---------- */
  function row(o, act, sub){
    return '<div class="nri">' +
      '<span class="nrt" data-lk="' + esc(o.id) + '">' + esc(App.Link.short(o)) + '</span>' +
      (sub ? '<span class="nrd">' + esc(sub) + '</span>' : '') +
      (act || '') + '</div>';
  }

  function render(id){
    var box = $('npRel');
    if (!box) return;
    var b = blocks(id);
    var h = '';

    if (b.backs.length) {
      h += '<div class="nrh">被 ' + b.backs.length + ' 条引用</div>';
      b.backs.slice(0, 8).forEach(function(o){ h += row(o, '', dayOf(o)); });
    }
    if (b.ments.length) {
      h += '<div class="nrh">提到过 · ' + b.ments.length + ' 条没连上' +
        '<span class="nact" data-all="' + esc(id) + '">全连上</span></div>';
      b.ments.slice(0, 6).forEach(function(m){
        h += row(m.it, '<span class="nact" data-me="' + esc(id) + '" data-other="' + esc(m.it.id) + '">↗ 连上</span>', dayOf(m.it));
      });
    }
    if (b.sames.length) {
      h += '<div class="nrh">同标签 · ' + esc((b.sames[0].tags || []).filter(function(t){
        return (find(id).tags || []).indexOf(t) >= 0;
      })[0] || '') + '</div>';
      b.sames.forEach(function(o){ h += row(o, '', dayOf(o)); });
    }
    if (!h) h = '<div class="nrhint">还没有人引用它。往别的笔记里粘双链（卡片菜单 →「复制双链链接」），这里就会长出来。</div>';
    box.innerHTML = h;
  }

  /* ---------- 连上：把别的笔记里那一处文字改成双链 ---------- */
  function link(id, otherId){
    var me = find(id), o = find(otherId);
    if (!me || !o) return false;
    var hit = null;
    var m = mentions(id);
    for (var i = 0; i < m.length; i++) if (m[i].it.id === otherId) { hit = m[i]; break; }
    if (!hit) return false;
    var txt = String(o.text || '');
    var label = title(me) || App.Link.short(me);
    var nt = txt.slice(0, hit.at) + '[[' + label + '|' + me.id + ']]' + txt.slice(hit.at + hit.kw.length);
    App.Store.update(otherId, { text: nt });
    return true;
  }

  function linkAll(id){
    var m = mentions(id);
    var n = 0;
    m.forEach(function(x){ if (link(id, x.it.id)) n++; });
    if (n) toast('连上 ' + n + ' 条');
    else toast('没有可连的');
    return n;
  }

  /* ---------- 主题页：卡片下面自动挂碎片 ---------- */
  function refs(it){
    var out = [], seen = {};
    App.Link.parse(it.text).forEach(function(l){
      if (seen[l.id]) return;
      var o = find(l.id);
      if (!o) return;
      seen[l.id] = 1;
      out.push(o);
    });
    return out;
  }

  function cardExtra(it){
    if (!isTheme(it)) return '';
    var rs = refs(it);
    var mn = mentions(it.id).length;
    var h = '<div class="thblock">';
    h += '<div class="thhd">◇ 引用 ' + rs.length + ' 条' + (mn ? ' · 提到过 ' + mn : '') + '</div>';
    rs.slice(0, 8).forEach(function(o, i){
      h += '<div class="thli" data-lk="' + esc(o.id) + '">' +
        '<b>' + (i + 1) + '</b><span>' + esc(App.Link.short(o)) + '</span></div>';
    });
    if (!rs.length) h += '<div class="thnone">正文里打 [[ 就能挑笔记，引用的会列在这儿</div>';
    h += '</div>';
    return h;
  }

  /* ---------- 从一条碎片起一篇主题页 ---------- */
  function asTheme(id){
    var me = find(id);
    if (!me) return;
    App.Link.close();
    var head = title(me) || '新主题';
    App.Composer.open(null, '# ' + head + '\n\n', { type: THEME });
    setTimeout(function(){ toast('写你的综述，打 [[ 把碎片引进来'); }, 320);
  }

  /* ---------- 事件 ---------- */
  function onRelClick(ev){
    var t = ev.target;
    var all = t.closest ? t.closest('[data-all]') : null;
    if (all) { ev.stopPropagation(); linkAll(all.getAttribute('data-all')); render(all.getAttribute('data-all')); return; }
    var act = t.closest ? t.closest('[data-other]') : null;
    if (act) {
      ev.stopPropagation();
      var me = act.getAttribute('data-me'), other = act.getAttribute('data-other');
      if (link(me, other)) { render(me); toast('连上了'); }
      else toast('这条已经连不上，可能刚改过');
      return;
    }
    var lk = t.closest ? t.closest('[data-lk]') : null;
    if (lk) { ev.stopPropagation(); App.Link.open(lk.getAttribute('data-lk')); }
  }

  function init(){
    var box = $('npRel');
    if (box) box.addEventListener('click', onRelClick);
    var th = $('npTheme');
    if (th) th.onclick = function(){
      var id = $('npGo') ? $('npGo').getAttribute('data-id') : '';
      if (id) asTheme(id);
    };
  }

  App.Rel = {
    THEME: THEME, isTheme: isTheme, find: find, title: title, keys: keys,
    mentions: mentions, sames: sames, blocks: blocks, counts: counts,
    render: render, link: link, linkAll: linkAll, refs: refs,
    cardExtra: cardExtra, asTheme: asTheme, init: init
  };
})(window.App = window.App || {});
