/* BanNote · 16-profile —— 我的资料
   给 AI 洞察提供「分析的是谁」：称呼、性别、生日、一句补充。
   只读写 profile.json，不碰笔记。别的模块要用的就两个：forPrompt() / summary()。 */
(function(App){
  'use strict';
  var S = App.State;
  var $ = App.$, esc = App.esc, toast = App.toast;
  var showPanel = App.showPanel, hidePanel = App.hidePanel;

  var GENDERS = ['男', '女', '其他'];
  var DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

  var MAX_FACT = 80;      // 单条事实最多多少字
  var MAX_FACTS = 40;     // 最多记多少条

  function blank(){
    return { name: '', gender: '', birth: '', about: '', facts: [] };
  }

  function normFact(s){
    var t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    return t ? t.slice(0, MAX_FACT) : '';
  }

  function load(){
    var o = App.Store.readJson('profile.json', null);
    var p = blank();
    if (o && typeof o === 'object') {
      p.name = String(o.name || '').trim().slice(0, 20);
      p.gender = GENDERS.indexOf(o.gender) >= 0 ? o.gender : '';
      p.birth = DATE_RE.test(o.birth || '') ? o.birth : '';
      p.about = String(o.about || '').trim().slice(0, 200);
    p.facts = (Array.isArray(o.facts) ? o.facts : []).map(normFact).filter(Boolean).slice(0, MAX_FACTS);
    }
    S.profile = p;
    return p;
  }

  function get(){ if (!S.profile) load(); return S.profile; }

  function save(){ App.Store.writeJson('profile.json', get()); }

  function isEmpty(){
    var p = get();
    return !p.name && !p.gender && !p.birth && !p.about && !(p.facts && p.facts.length);
  }

  function ageOf(birth){
    var m = DATE_RE.exec(birth || '');
    if (!m) return null;
    var b = new Date(+m[1], +m[2] - 1, +m[3]);
    if (isNaN(b.getTime())) return null;
    var now = new Date();
    var y = now.getFullYear() - b.getFullYear();
    var md = now.getMonth() - b.getMonth();
    if (md < 0 || (md === 0 && now.getDate() < b.getDate())) y--;
    return (y >= 0 && y < 130) ? y : null;
  }

  function desc(){
    var p = get(), a = ageOf(p.birth), parts = [];
    if (p.name) parts.push(p.name);
    if (p.gender) parts.push(p.gender);
    if (a != null) parts.push(a + ' 岁');
    return parts.join(' · ');
  }

  // 洞察页那一行摘要：航航 · 男 · 24 岁（2002-06-16）
  function summary(){
    var p = get(), s = desc();
    if (!s) return '';
    return s + (p.birth ? '（' + p.birth + '）' : '');
  }

  // 交给 AI 的分析对象设定；什么都没填就返回空串
  function forPrompt(){
    var p = get();
    if (isEmpty()) return '';
    var a = ageOf(p.birth), who = [];
    if (p.name) who.push('名叫「' + p.name + '」');
    if (p.gender) who.push('性别' + p.gender);
    if (p.birth) who.push('出生于 ' + p.birth + (a != null ? '（' + a + ' 岁）' : ''));
    var s = '【分析对象】这些笔记都是' +
      (who.length ? who.join('、') : '一位用户') +
      '自己写的。' +
      (p.name
        ? '报告里请用「' + p.name + '」来称呼他，别通篇只写「你」「这个人」「用户」；'
        : '报告里请直接用「你」称呼他；') +
      '不要编造资料里没有的身份信息';
    if (p.about) s += '。他自己补充的：' + p.about;
    s += '。\n';
    if (p.facts && p.facts.length) {
      s += '【关于他的其他情况】\n' + p.facts.map(function(t){ return '- ' + t; }).join('\n') + '\n';
    }
    return s;
  }

  /* 更短的一段，给单条处理 / 问 AI 用：不是「分析报告」，是「这个人是谁」 */
  function brief(){
    var p = get();
    if (isEmpty()) return '';
    var a = ageOf(p.birth), lines = [], who = [];
    if (p.name) who.push('叫「' + p.name + '」');
    if (p.gender) who.push(p.gender);
    if (a != null) who.push(a + ' 岁');
    if (who.length) lines.push(who.join('，'));
    if (p.about) lines.push(p.about);
    (p.facts || []).forEach(function(t){ lines.push(t); });
    if (!lines.length) return '';
    return '【关于用户】\n' + lines.map(function(t){ return '- ' + t; }).join('\n') +
      '\n（这些是他自己填的，可以据此理解他；没写的别编。）\n';
  }

  /* ---------- 记住的事实 ---------- */

  function facts(){ return (get().facts || []).slice(); }

  function addFacts(list){
    var p = get(), add = 0;
    (Array.isArray(list) ? list : [list]).forEach(function(x){
      var t = normFact(x);
      if (!t) return;
      if (p.facts.indexOf(t) >= 0) return;
      if (p.facts.length >= MAX_FACTS) return;
      p.facts.push(t); add++;
    });
    if (add) save();
    return add;
  }

  function delFact(i){
    var p = get();
    if (i < 0 || i >= p.facts.length) return false;
    p.facts.splice(i, 1);
    save();
    return true;
  }

  /* ---------- 面板 ---------- */

  function renderGenders(){
    var cur = $('pfGender').getAttribute('data-v') || '';
    $('pfGenderChips').innerHTML = GENDERS.map(function(g){
      return '<span class="chip' + (g === cur ? ' on' : '') + '" data-g="' + esc(g) + '">' + esc(g) + '</span>';
    }).join('');
  }

  function renderAge(){
    var a = ageOf($('pfBirth').value.trim());
    $('pfAge').textContent = (a != null) ? '现在 ' + a + ' 岁' : '';
  }

  function fill(){
    var p = get();
    $('pfName').value = p.name || '';
    $('pfGender').setAttribute('data-v', p.gender || '');
    renderGenders();
    $('pfBirth').value = p.birth || '';
    $('pfAbout').value = p.about || '';
    renderAge();
    renderFacts();
  }

  /* AI 记住的事实：一行一条，右边 × 删掉 */
  function renderFacts(){
    var box = $('pfFacts');
    if (!box) return;
    var F = facts();
    if (!F.length) {
      box.innerHTML = '<div class="aihint" style="margin:2px 0 6px">还没有。解梦、问 AI 时勾了「记住」，会出现在这里。</div>';
      return;
    }
    box.innerHTML = F.map(function(t, i){
      return '<div class="pfact"><span class="pfactt">' + esc(t) + '</span>' +
        '<span class="pfx" data-fi="' + i + '">×</span></div>';
    }).join('');
  }

  function addFactFromBox(){
    var el = $('pfFactIn');
    if (!el) return;
    var t = el.value.trim();
    if (!t) return;
    if ((get().facts || []).length >= MAX_FACTS) { toast('最多记 ' + MAX_FACTS + ' 条，先删几条'); return; }
    if (!addFacts(t)) { toast('这条已经记过了'); return; }
    el.value = '';
    renderFacts();
  }

  function collect(){
    var p = get();
    p.name = $('pfName').value.trim().slice(0, 20);
    p.gender = $('pfGender').getAttribute('data-v') || '';
    var b = $('pfBirth').value.trim();
    p.birth = DATE_RE.test(b) ? b : '';
    p.about = $('pfAbout').value.trim().slice(0, 200);
  }

  function open(){
    fill();
    showPanel('profileview');
    App.Drawer.close();
  }

  function close(){ hidePanel('profileview'); }

  function doSave(){
    collect();
    save();
    close();
    toast('存好了，下次洞察就按这个称呼你');    // 洞察页那行摘要、抽屉右上角的称呼跟着刷新
    if (App.Insight && App.Insight.refreshWho) App.Insight.refreshWho();
    if (App.Drawer && App.Drawer.render) App.Drawer.render();
    if (App.Settings && App.Settings.refresh) App.Settings.refresh();
  }

  function init(){
    load();
    $('pfClose').onclick = close;
    $('pfSave').onclick = doSave;
    $('pfBirth').oninput = renderAge;
    $('pfBirth').onchange = renderAge;
    if ($('pfFactAdd')) $('pfFactAdd').onclick = addFactFromBox;
    if ($('pfFacts')) $('pfFacts').onclick = function(ev){
      var el = ev.target.closest ? ev.target.closest('[data-fi]') : null;
      if (!el) return;
      if (delFact(+el.getAttribute('data-fi'))) { renderFacts(); toast('删了'); }
    };
    $('pfGenderChips').onclick = function(ev){
      var el = ev.target.closest ? ev.target.closest('.chip') : null;
      if (!el) return;
      var g = el.getAttribute('data-g');
      var cur = $('pfGender').getAttribute('data-v') || '';
      $('pfGender').setAttribute('data-v', (cur === g) ? '' : g);
      renderGenders();
    };
  }

  App.Profile = {
    init: init, open: open,
    reload: load,
    get: get, desc: desc, summary: summary, forPrompt: forPrompt, brief: brief,
    facts: facts, addFacts: addFacts, delFact: delFact, renderFacts: renderFacts
  };
})(window.App = window.App || {});
