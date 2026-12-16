/* BanNote · 17-typesui —— 分类管理页
   只管界面：列表、改名、换色、删除、转发收件箱开关。数据全走 App.Types。 */
(function(App){
  'use strict';
  var $ = App.$, esc = App.esc, toast = App.toast;
  var showPanel = App.showPanel, hidePanel = App.hidePanel;

  var edit = null;        // { n, c, isNew }
  var armDel = false;

  function open(){
    renderList();
    showPanel('typeview');
    App.Drawer.close();
  }
  function close(){ hidePanel('typeview'); hidePanel('typeedit'); }
  function refresh(){
    if (App.isOpen('typeview')) renderList();
  }

  function renderList(){
    var L = App.Types.list();
    var def = App.Types.def(), inbox = App.Types.inbox();
    var h = L.map(function(x){
      return '<div class="trow" data-tn="' + esc(x.n) + '">' +
        '<i class="tdot" style="background:' + esc(x.c) + '"></i>' +
        '<span class="tname">' + esc(x.n) + '</span>' +
        (x.n === def ? '<b class="tbadge">默认</b>' : '') +
        (x.n === inbox ? '<b class="tbadge in">收件箱</b>' : '') +
        '<span class="grow"></span><span class="tn">' + App.Types.count(x.n) + '</span></div>';
    }).join('');

    var un = App.Types.unknown();
    if (un.length) {
      h += '<div class="aisec">笔记里还有这些旧分类（点一下收进列表）</div>';
      h += un.map(function(x){
        return '<div class="trow ghost" data-un="' + esc(x.n) + '">' +
          '<i class="tdot"></i><span class="tname">' + esc(x.n) + '</span>' +
          '<span class="grow"></span><span class="tn">' + x.count + '</span></div>';
      }).join('');
    }
    $('tyList').innerHTML = h;

    $('tyInboxSw').className = 'tsw' + (inbox ? ' on' : '');
    $('tyInboxName').textContent = inbox ? '「' + inbox + '」' : '不启用';
  }

  /* ---------- 新建 / 编辑 ---------- */
  function renderColors(){
    $('teColors').innerHTML = App.Types.palette().map(function(c){
      var on = c.toLowerCase() === String(edit.c || '').toLowerCase();
      return '<span class="sw' + (on ? ' on' : '') + '" data-c="' + c + '" style="background:' + c + '"></span>';
    }).join('');
  }

  function openEdit(name){
    var x = name ? App.Types.get(name) : null;
    edit = { n: x ? x.n : '', c: x ? x.c : App.Types.palette()[0], isNew: !x };
    armDel = false;
    $('teTitle').textContent = x ? '编辑分类' : '新建分类';
    $('teName').value = x ? x.n : '';
    $('teDelRow').style.display = x ? 'flex' : 'none';
    $('teDel').textContent = '删除这个分类';
    $('teDefRow').style.display = x ? 'flex' : 'none';
    $('teMove').style.display = x ? 'flex' : 'none';
    $('teDefVal').textContent = (x && x.n === App.Types.def()) ? '✓ 是默认' : '设成默认';
    $('teHint').textContent = x
      ? '改名字会把笔记一起改过去；改成已有的名字就是合并。'
      : '名字最多 12 个字。新笔记默认落在「' + App.Types.def() + '」，想换默认在编辑里点。';
    renderColors();
    showPanel('typeedit');
    setTimeout(function(){ try { $('teName').focus(); } catch(e) {} }, 120);
  }
  function closeEdit(){ hidePanel('typeedit'); edit = null; }

  function save(){
    if (!edit) return;
    var name = $('teName').value;
    if (edit.isNew) {
      var r = App.Types.add(name, edit.c);
      if (r.err) { toast(r.err); return; }
      toast('加好了');
    } else {
      var r2 = { ok: true, moved: 0, merged: false };
      if (String(name).trim() !== edit.n) {
        r2 = App.Types.rename(edit.n, name);
        if (r2.err) { toast(r2.err); return; }
      }
      App.Types.setColor(r2.n || edit.n, edit.c);
      if (r2.merged) toast('合并了' + (r2.moved ? '，' + r2.moved + ' 条笔记跟着改' : ''));
      else if (r2.moved) toast('改了，' + r2.moved + ' 条笔记跟着改');
      else toast('改好了');
    }
    closeEdit();
    renderList();
  }

  function del(){
    if (!edit || edit.isNew) return;
    var n = edit.n, c = App.Types.count(n);
    if (!armDel) {
      armDel = true;
      var left = App.Types.list().filter(function(a){ return a.n !== n; });
      var to = App.Types.def() !== n ? App.Types.def() : (left[0] ? left[0].n : '');
      $('teDel').textContent = c
        ? '真的删？' + c + ' 条会转到「' + to + '」'
        : '真的删？';
      return;
    }
    var r = App.Types.remove(n);
    if (r.err) { toast(r.err); return; }
    toast('删了' + (r.moved ? '，' + r.moved + ' 条转到「' + r.to + '」' : ''));
    closeEdit();
    renderList();
  }

  function init(){
    $('tyClose').onclick = close;
    $('tyAdd').onclick = function(){ openEdit(''); };
    $('teClose').onclick = closeEdit;
    $('teSave').onclick = save;
    $('teDel').onclick = del;
    $('teName').onkeydown = function(ev){ if (ev.key === 'Enter') { ev.preventDefault(); save(); } };

    $('tyList').onclick = function(ev){
      var row = ev.target.closest ? ev.target.closest('.trow') : null;
      if (!row) return;
      var tn = row.getAttribute('data-tn');
      var un = row.getAttribute('data-un');
      if (tn) openEdit(tn);
      else if (un) openEdit(un);
    };

    if (App.Sort) App.Sort.bind($('tyList'), {
      row: '.trow[data-tn]', key: 'data-tn', hold: 420,
      onDrop: function(order){ App.Types.reorder(order); renderList(); }
    });

    $('tyInboxRow').onclick = function(){
      var on = !!App.Types.inbox();
      var r = App.Types.setInbox(on ? '' : '收件箱');
      if (r.err) { toast(r.err); return; }
      toast(on ? '关掉了，转发会回到编辑器' : '开着：转发直接进「' + r.n + '」');
      renderList();
    };

    $('teColors').onclick = function(ev){
      var sw = ev.target.closest ? ev.target.closest('.sw') : null;
      if (!sw || !edit) return;
      edit.c = sw.getAttribute('data-c');
      renderColors();
    };

    $('teMove').onclick = function(ev){
      var el = ev.target.closest ? ev.target.closest('[data-dir]') : null;
      if (!el || !edit || edit.isNew) return;
      var r = App.Types.move(edit.n, parseInt(el.getAttribute('data-dir'), 10));
      if (r.err) { if (r.err) toast(r.err); return; }
      renderList();
    };

    $('teDefRow').onclick = function(){
      if (!edit || edit.isNew) return;
      var r = App.Types.setDef(edit.n);
      if (r.err) { toast(r.err); return; }
      toast('新笔记默认进「' + edit.n + '」');
      $('teDefVal').textContent = '✓ 是默认';
      renderList();
    };
  }

  App.TypesView = { init: init, open: open, close: close, refresh: refresh };
})(window.App = window.App || {});
