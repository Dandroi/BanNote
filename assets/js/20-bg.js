/* BanNote · 20-bg —— 自定义背景图
   图存在 App 私有目录 bg/（Java copyToBg 压缩后写），状态存 ui.json 的 bg 字段。
   设置页顶部那块 #bgPrev 是实时预览：拖滑条先看它，不用退回列表。 */
(function(App){
  'use strict';
  var $ = App.$;

  var st = { img:'', op:70, blur:0, dim:30, card:'follow' };

  function num(v, d){ v = +v; return isFinite(v) ? v : d; }

  function load(){
    var ui = {};
    try { ui = App.Store.readJson('ui.json', {}) || {}; } catch(e) { ui = {}; }
    var b = ui.bg || {};
    st = {
      img : b.img || '',
      op  : num(b.op, 70),
      blur: num(b.blur, 0),
      dim : num(b.dim, 30),
      /* 老数据里可能存着 card:'img'（卡片铺图，v3.21.0 有、后来砍了）→ 退回半透 */
      card: (b.card === 'clear' || b.card === 'img') ? 'clear' : 'follow'
    };
  }

  var saveTimer = 0;
  function save(){
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function(){
      var ui = {};
      try { ui = App.Store.readJson('ui.json', {}) || {}; } catch(e) { ui = {}; }
      ui.bg = { img:st.img, op:st.op, blur:st.blur, dim:st.dim, card:st.card };
      try { App.Store.writeJson('ui.json', ui); } catch(e) {}
    }, 260);
  }

  /* 系统支不支持毛玻璃：不支持就不硬上，面板保持实色，免得又透出一堆字 */
  var _blurOk = null;
  function blurOk(){
    if (_blurOk !== null) return _blurOk;
    try {
      _blurOk = !!(window.CSS && CSS.supports &&
        (CSS.supports('backdrop-filter', 'blur(4px)') ||
         CSS.supports('-webkit-backdrop-filter', 'blur(4px)')));
    } catch(e) { _blurOk = false; }
    return _blurOk;
  }

  function fileUrl(rel){ return 'file://' + App.State.baseDir + '/' + rel; }

  /* 把当前参数刷到「整屏背景层」和「设置页里的预览块」 */
  function paint(root){
    if (!root) return;
    var pic, dim;
    if (root.id === 'bgpic') { pic = root; dim = root.querySelector('.bdim'); }
    else { pic = root.querySelector('.bpi'); dim = root.querySelector('.bpd'); }
    if (pic){
      if (st.img){
        pic.style.backgroundImage = 'url("' + fileUrl(st.img) + '")';
        pic.style.opacity = String(st.op / 100);
        pic.style.filter = st.blur ? ('blur(' + st.blur + 'px)') : '';
        pic.style.transform = st.blur ? 'scale(1.06)' : '';
      } else {
        pic.style.backgroundImage = '';
        pic.style.opacity = '0';
        pic.style.filter = '';
        pic.style.transform = '';
      }
    }
    if (dim) dim.style.background = 'rgba(var(--sh-rgb),' + (st.dim / 100 * 0.92).toFixed(3) + ')';
  }

  function apply(){
    var html = document.documentElement;

    paint($('bgpic'));                       // 整屏
    paint($('bgPrev'));                      // 设置页预览
    var prev = $('bgPrev');
    if (prev) prev.classList.toggle('bp-clear', st.card === 'clear');

    html.classList.toggle('bg-clear', st.card === 'clear');
    html.classList.toggle('bg-on', !!st.img);
    html.classList.toggle('bg-blur', !!st.img && blurOk());

    var sv = $('stBg');
    if (sv) sv.textContent = st.img ? '已设置' : '没设置';
  }

  function render(){
    $('bgOp').value = st.op;      $('bgOpV').textContent = st.op + '%';
    $('bgBlur').value = st.blur;  $('bgBlurV').textContent = st.blur;
    $('bgDim').value = st.dim;    $('bgDimV').textContent = st.dim + '%';
    Array.prototype.forEach.call($('bgCardMode').children, function(el){
      el.classList.toggle('on', el.getAttribute('data-cm') === st.card);
    });
    $('bgTune').classList.toggle('off', !st.img);
    $('bgDel').classList.toggle('off', !st.img);
  }

  /* Java 选完图回调：App.Bg.picked('bg/b123.jpg') */
  function picked(rel){
    if (!rel) return;
    st.img = rel;
    if (!st.op) st.op = 80;
    apply(); save(); render();
    App.toast('背景换好了');
  }

  function open(){ render(); App.showPanel('bgview'); }
  function close(){ App.hidePanel('bgview'); }

  function bindRange(id, key, fmt){
    var el = $(id), lab = $(id + 'V');
    el.addEventListener('input', function(){
      st[key] = num(el.value, st[key]);
      if (lab) lab.textContent = fmt(st[key]);
      apply(); save();
    });
  }

  function init(){
    load();
    apply();

    $('bgClose').onclick = close;
    $('bgPick').onclick = function(){ try { XB.pickPic('bg'); } catch(e) { App.toast('选图打不开'); } };
    $('bgDel').onclick = function(){
      if (!st.img) return;
      st.img = '';
      apply(); save(); render();
      App.toast('背景去掉了');
    };

    bindRange('bgOp', 'op', function(v){ return v + '%'; });
    bindRange('bgBlur', 'blur', function(v){ return String(v); });
    bindRange('bgDim', 'dim', function(v){ return v + '%'; });

    $('bgCardMode').addEventListener('click', function(ev){
      var el = ev.target.closest ? ev.target.closest('.chip') : null;
      if (!el) return;
      st.card = el.getAttribute('data-cm');
      apply(); save(); render();
    });
  }

  App.Bg = { init: init, open: open, close: close, apply: apply,
             picked: picked, get: function(){ return st; } };
})(window.App);
