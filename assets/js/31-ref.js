/* BanNote · 31-ref —— 编辑器里「引一条笔记」
   为什么要有：手机上打 [[ 又慢又记不住标题，主题页就没法用。
   现在点底栏的 [[ → 底部升一条小面板 → 搜/点 → 直接插进正文，能连着点。
   只负责「挑 + 插」，正文还是编辑器自己的 #ta。
   出口：App.Ref.{init,open,close,token,filter,insertText} */
(function(App){
  'use strict';
  var S = App.State;
  var $ = App.$, esc = App.esc, toast = App.toast;

  var at = 0;          // 打开时记下的光标位置（blur 之后 selectionStart 会跑）
  var curId = '';      // 正在编辑的那条，别让人引用自己
  var done = 0;

  function token(it){
    var label = (App.Rel ? App.Rel.title(it) : '') || App.Link.short(it);
    return '[[' + label + '|' + it.id + ']]';
  }

  /* 搜索：内容和标签都算，空词就是最近 */
  function filter(kw, items, excludeId){
    var k = String(kw || '').trim().toLowerCase().replace(/^#+/, '');
    var out = [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (!it || it.id === excludeId) continue;
      if (k) {
        var hay = (it.text + ' ' + (it.tags || []).join(' ')).toLowerCase();
        if (hay.indexOf(k) < 0) continue;
      }
      out.push(it);
    }
    out.sort(function(a, b){ return b.ts - a.ts; });
    return out;
  }

  function insertText(text, pos, tok){
    var s = String(text || '');
    pos = Math.max(0, Math.min(pos, s.length));
    return { text: s.slice(0, pos) + tok + s.slice(pos), pos: pos + tok.length };
  }

  function usedIds(){
    var set = {};
    App.Link.parse($('ta').value).forEach(function(l){ set[l.id] = 1; });
    return set;
  }

  function render(){
    var box = $('rfList');
    if (!box) return;
    var list = filter($('rfQ').value, S.items, curId).slice(0, 40);
    var used = usedIds();
    if (!list.length) {
      box.innerHTML = '<div class="rfi rfnone">没找到。换个词，或者先把它写下来。</div>';
    } else {
      box.innerHTML = list.map(function(it){
        var d = new Date(it.ts);
        var day = (d.getMonth() + 1) + '-' + (d.getDate() < 10 ? '0' : '') + d.getDate();
        return '<div class="rfi" data-rf="' + esc(it.id) + '">' +
          '<span class="rft">' + esc(App.Link.short(it)) + '</span>' +
          (used[it.id] ? '<span class="rfok">已引</span>' : '<span class="rfd">' + day + '</span>') +
          '</div>';
      }).join('');
    }
    $('rfHint').textContent = done
      ? '已插入 ' + done + ' 条，继续点或点「好了」'
      : '点一下插进正文，可以连着点几条';
  }

  function open(){
    var ta = $('ta');
    if (!ta) return;
    at = (typeof ta.selectionStart === 'number') ? ta.selectionStart : ta.value.length;
    curId = App.Composer && App.Composer.editingId ? (App.Composer.editingId() || '') : '';
    done = 0;
    $('rfQ').value = '';
    render();
    $('refpick').className = 'on';
    $('rfQ').focus();
  }

  function close(){
    var p = $('refpick');
    if (p) p.className = '';
    var ta = $('ta');
    if (!ta) return;
    try { ta.focus(); ta.setSelectionRange(at, at); } catch(e) {}
  }

  function insert(id){
    var it = null;
    for (var i = 0; i < S.items.length; i++) if (S.items[i].id === id) { it = S.items[i]; break; }
    if (!it) return false;
    var ta = $('ta');
    var tok = token(it);
    if (ta.value.indexOf(tok) >= 0) { toast('这条已经引过了'); return false; }
    var r = insertText(ta.value, at, tok);
    ta.value = r.text;
    at = r.pos;
    done++;
    render();
    return true;
  }

  function init(){
    var btn = $('addRef');
    if (btn) btn.onclick = function(ev){
      if (ev && ev.stopPropagation) ev.stopPropagation();
      if ($('refpick').className === 'on') close(); else open();
    };
    if ($('rfDone')) $('rfDone').onclick = close;
    if ($('rfQ')) $('rfQ').oninput = function(){
      /* 打字的时候正文不用跟着变，只重画列表 */
      var box = $('rfList');
      if (!box) return;
      var used = usedIds();
      var list = filter($('rfQ').value, S.items, curId).slice(0, 40);
      box.innerHTML = list.length ? list.map(function(it){
        var d = new Date(it.ts);
        var day = (d.getMonth() + 1) + '-' + (d.getDate() < 10 ? '0' : '') + d.getDate();
        return '<div class="rfi" data-rf="' + esc(it.id) + '">' +
          '<span class="rft">' + esc(App.Link.short(it)) + '</span>' +
          (used[it.id] ? '<span class="rfok">已引</span>' : '<span class="rfd">' + day + '</span>') +
          '</div>';
      }).join('') : '<div class="rfi rfnone">没找到。换个词，或者先把它写下来。</div>';
    };
    if ($('rfList')) $('rfList').onclick = function(ev){
      var el = ev.target.closest ? ev.target.closest('[data-rf]') : null;
      if (!el) return;
      insert(el.getAttribute('data-rf'));
    };
  }

  App.Ref = { init: init, open: open, close: close, token: token, insert: insert,
    filter: filter, insertText: insertText, _state: function(){ return { at: at, curId: curId, done: done }; } };
})(window.App = window.App || {});
