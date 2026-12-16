/* BanNote · 27-link —— 双链
   写法：[[短标题|笔记id]]
   · 卡片菜单「复制双链链接」生成，粘进别的笔记就成一条双向链接
   · 正文里渲染成 chip，点了弹窗看那条笔记，弹窗里能跳过去
   · 反向链接每次现算，不落盘（quote 一条不存在的 id 显示成红字）
   出口：App.Link.{short,token,parse,html,plain,backlinks,open} */
(function(App){
  'use strict';
  var S = App.State;
  var $ = App.$, esc = App.esc, toast = App.toast, fmtDate = App.fmtDate;

  /* 双链正则的正版在 09-index，别在这儿另写一份（两份会慢慢对不上） */
  var RE = (App.Index && App.Index.RE) || /\[\[([^\]|\n]{1,40})\|([a-z0-9]{2,24})\]\]/g;

  function find(id){
    for (var i = 0; i < S.items.length; i++) if (S.items[i].id === id) return S.items[i];
    return null;
  }

  function short(it){
    var t = String((it && it.text) || '').replace(/\s+/g, ' ').trim();
    if (!t) return (it && it.imgs && it.imgs.length) ? '（图片笔记）' : '（空笔记）';
    return t.length > 14 ? t.slice(0, 14) + '…' : t;
  }

  function token(it){ return it ? '[[' + short(it) + '|' + it.id + ']]' : ''; }

  function parse(text){
    var s = String(text || ''), out = [], m;
    RE.lastIndex = 0;
    while ((m = RE.exec(s))) {
      out.push({ start: m.index, end: m.index + m[0].length, title: m[1], id: m[2], ok: !!find(m[2]) });
    }
    return out;
  }

  /* 已转义的 HTML 里再认 URL，别二次转义 */
  function linkifyUrls(h){
    return h.replace(/https?:\/\/[^\s<"]+/g, function(u){
      return '<a href="#" data-u="' + u + '">' + u + '</a>';
    });
  }

  function html(text){
    var s = String(text || ''), parts = [], last = 0;
    parse(s).forEach(function(l){
      parts.push(esc(s.slice(last, l.start)));
      var t = find(l.id);   // 目标还在就用它现在的正文，改过的也能跟上
      parts.push('<span class="nlink' + (t ? '' : ' dead') + '" data-lk="' + esc(l.id) + '">' +
        esc(t ? short(t) : l.title) + '</span>');
      last = l.end;
    });
    parts.push(esc(s.slice(last)));
    return linkifyUrls(parts.join(''));
  }

  /* 给 AI / 分享图用：[[标题|id]] → 【标题】 */
  function plain(text){
    return String(text || '').replace(RE, function(m, title){ return '【' + title + '】'; });
  }

  /* 笔记正文渲染：先按 Markdown 排版，再把双链换成 chip，最后补裸链接
     （双链先换成 \u0001n\u0002 占位，免得被 Markdown 的转义和格式规则搅乱） */
  function mdHtml(text){
    var s = String(text || '');
    if (!App.MD) return html(s);
    var keep = [];
    s = s.replace(RE, function(m, title, id){
      keep.push({ title: title, id: id });
      return '\u0001' + (keep.length - 1) + '\u0002';
    });
    var h = App.MD.html(s);
    h = h.replace(/\u0001(\d+)\u0002/g, function(m, i){
      var l = keep[+i];
      if (!l) return m;
      var t = find(l.id);
      return '<span class="nlink' + (t ? '' : ' dead') + '" data-lk="' + esc(l.id) + '">' +
        esc(t ? short(t) : l.title) + '</span>';
    });
    /* 裸链接补成可点：先把已经生成的 <a>…</a> 整段摘走，
       免得里面的文字又被包一层（嵌套 <a> 非法，点击也会乱）。
       以前用 (?<![="'>]) 想跳过它们，结果连「段落开头就是链接」也一起跳过了。 */
    var as = [];
    h = h.replace(/<a\b[^>]*>[\s\S]*?<\/a>/g, function(m){
      as.push(m); return '\u0003' + (as.length - 1) + '\u0004';
    });
    h = h.replace(/(?<![="'])(https?:\/\/[^\s<"）)】。，、！？；：”’]+)/g, function(u){
      return '<a href="#" data-u="' + u + '" onclick="return App.openLink(this.getAttribute(\'data-u\'))">' + u + '</a>';
    });
    return h.replace(/\u0003(\d+)\u0004/g, function(m, i){ return as[+i] || ''; });
  }

  function backlinks(id){
    var out = [];
    S.items.forEach(function(it){
      if (it.id === id) return;
      var ls = parse(it.text);
      for (var i = 0; i < ls.length; i++) { if (ls[i].id === id) { out.push(it); return; } }
    });
    return out;
  }

  function closePop(){ $('notepop').className = ''; }

  function open(id){
    var it = find(id);
    if (!it) { toast('那条笔记已经不在了'); return; }
    var meta = fmtDate(it.ts) + ' · ' + it.type;
    if (it.tags && it.tags.length) meta += '  ' + it.tags.map(function(t){ return '#' + t; }).join(' ');
    $('npMeta').textContent = meta;
    var np = $('npText');
    np.className = 'nptext note-md';
    np.innerHTML = App.Link.mdHtml(it.text || '（没有文字）');
    if (App.Gloss) App.Gloss.mark(np);
    var box = $('npImgs');
    if (box) {
      box.innerHTML = (it.imgs || []).map(function(p){
        return '<img src="file://' + S.baseDir + '/' + p + '">';
      }).join('');
      box.style.display = (it.imgs || []).length ? 'flex' : 'none';
    }
    $('npGo').setAttribute('data-id', id);
    if (App.Rel) {
      App.Rel.render(id);
      var rl = $('npRel');
      if (rl) rl.className = 'nprel on';
      var th = $('npTheme');
      if (th) th.className = (it.type === App.Rel.THEME) ? 'nptheme hide' : 'nptheme';
    }
    $('notepop').className = 'on';
  }

  function go(id){
    closePop();
    var mg = $('mgview');
    if (mg && App.isOpen('mgview')) App.hidePanel('mgview');   // 从 AI 管理里点过来的，先退出那层
    if (!App.List.focus(id)) { App.List.reset(); App.List.render(); App.List.focus(id); }
  }

  function init(){
    var m = $('notepop');
    if (!m) return;
    $('npClose').onclick = closePop;
    $('notepop').querySelector('.mask').onclick = closePop;
    $('npGo').onclick = function(){ go($('npGo').getAttribute('data-id')); };
    /* 弹窗里的正文也能点：双链 chip 再开一层，普通链接复制 */
    $('npText').addEventListener('click', function(ev){
      var lk = ev.target.closest ? ev.target.closest('[data-lk]') : null;
      if (lk) {
        ev.stopPropagation();
        var id = lk.getAttribute('data-lk');
        if (id !== $('npGo').getAttribute('data-id')) open(id);
        return;
      }
      var a = ev.target.closest ? ev.target.closest('a') : null;
      if (a) {
        ev.preventDefault();
        XB.copy(a.getAttribute('data-u'));
        toast('链接已复制');
      }
    });
  }

  App.Link = {
    init: init, short: short, token: token, parse: parse, html: html, mdHtml: mdHtml, plain: plain,
    backlinks: backlinks, open: open, close: closePop, find: find
  };
})(window.App = window.App || {});
