/* BanNote · 28-md —— 轻量 Markdown（零依赖）
   两个用途：
   · App.MD.html(text, citeFn)  → 报告页 HTML（全部转义后再拼标签，不吃注入）
   · App.MD.blocks(text)        → 结构化块，画分享长图时按块排版
   支持的：标题 #/##/###、粗体 **x**、斜体 *x*、行内代码 `x`、代码块 ```、
   无序列表（减号 星号 加号）、有序列表、引用、分隔线、链接 [a](http...)、图片 ![a](http...)
   不支持的（故意不做）：表格、嵌套列表、脚注、HTML 透传。 */
(function(App){
  'use strict';
  var esc = App.esc;

  function inline(s, citeFn){
    if (citeFn) {
      s = s.replace(/\*\*(\d{1,3})\*\*/g, citeFn);
      s = s.replace(/\[(\d{1,3})\]/g, citeFn);
    }
    s = s.replace(/!\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/g,
      '<img class="mdimg" src="$2" alt="$1">');
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
      '<a href="#" data-u="$2" onclick="return App.openLink(this.getAttribute(\'data-u\'))">$1</a>');
    s = s.replace(/`([^`\n]+)`/g, '<code>$1</code>');
    s = s.replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>');
    s = s.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<i>$2</i>');
    return s;
  }

  /** 切成块：{t:'h',n:1..4,text} {t:'p',text} {t:'li',text,bullet} {t:'q',text} {t:'code',text} {t:'hr'} */
  function blocks(text){
    var lines = String(text || '').replace(/\r/g, '').split('\n');
    var out = [], code = null, m;
    lines.forEach(function(raw){
      if (code !== null) {
        if (/^\s*```/.test(raw)) { out.push({ t: 'code', text: code.join('\n') }); code = null; }
        else code.push(raw);
        return;
      }
      if (/^\s*```/.test(raw)) { code = []; return; }
      var l = raw.replace(/\s+$/, '');
      if (!l.trim()) { out.push({ t: 'p', text: '' }); return; }
      var s = l.trim();
      if ((m = s.match(/^(#{1,4})\s+(.*)$/))) { out.push({ t: 'h', n: m[1].length, text: m[2] }); return; }
      if (/^(-{3,}|\*{3,}|_{3,})$/.test(s)) { out.push({ t: 'hr' }); return; }
      if ((m = s.match(/^>\s?(.*)$/))) { out.push({ t: 'q', text: m[1] }); return; }
      if ((m = s.match(/^[-*+]\s+(.*)$/))) { out.push({ t: 'li', text: m[1], bullet: '•' }); return; }
      if ((m = s.match(/^(\d{1,2})[.)]\s+(.*)$/))) { out.push({ t: 'li', text: m[2], bullet: m[1] + '.' }); return; }
      out.push({ t: 'p', text: s });
    });
    if (code && code.length) out.push({ t: 'code', text: code.join('\n') });
    return out;
  }

  function html(text, citeFn){
    var bs = blocks(text), h = '', inList = false;
    bs.forEach(function(b){
      if (b.t === 'li') {
        if (!inList) { h += '<ul>'; inList = true; }
        h += '<li>' + inline(esc(b.text), citeFn) + '</li>';
        return;
      }
      if (inList) { h += '</ul>'; inList = false; }
      if (b.t === 'h') { h += '<div class="mdh md' + b.n + '">' + inline(esc(b.text), citeFn) + '</div>'; return; }
      if (b.t === 'q') { h += '<div class="mdq">' + inline(esc(b.text), citeFn) + '</div>'; return; }
      if (b.t === 'hr') { h += '<div class="mdhr"></div>'; return; }
      if (b.t === 'code') { h += '<pre class="mdcode">' + esc(b.text) + '</pre>'; return; }
      if (b.text) h += '<p class="mdp">' + inline(esc(b.text), citeFn) + '</p>';
    });
    if (inList) h += '</ul>';
    return h;
  }

  /* canvas 用：去掉标记只留文字（图片 alt 留字） */
  function plain(text){
    return blocks(text).map(function(b){
      if (b.t === 'hr') return '';
      var t = String(b.text || '')
        .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1$2')
        .replace(/\[(\d{1,3})\]/g, '〔$1〕');
      return b.t === 'li' ? (b.bullet + ' ' + t) : t;
    }).filter(function(x){ return x !== ''; }).join('\n');
  }

  App.MD = { html: html, blocks: blocks, inline: inline, plain: plain };
})(window.App = window.App || {});
