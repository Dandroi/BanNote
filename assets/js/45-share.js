/* BanNote · 45-share —— 分享预览弹窗 + 笔记成长图
   一个弹窗服务两种图：谁调 open() 谁负责提供重绘函数，不再靠全局 kind 分叉。 */
(function(App){
  'use strict';
  var S = App.State;
  var $ = App.$, esc = App.esc, toast = App.toast, dayKey = App.dayKey, fmtDate = App.fmtDate;
  var wrapText = App.Draw.wrapText, zebraBand = App.Draw.zebraBand, roundRect = App.Draw.roundRect;

  var shareDataUrl = '';
  var shareTheme = 'dark';
  var shareItem = null;
  var redraw = null;          // 换主题时由调用方重画自己那张图
  var THEMES = {
    dark: {
      bg: '#0d1017', foot: '#11151e', text: '#e9edf5', date: '#7d879c',
      tagBg: 'rgba(255,158,196,0.14)', tagTx: '#ffc0d8',
      brand: '#ff9ec4', meta: '#6b7488', note: 'rgba(255,158,196,0.55)',
      line: 'rgba(255,158,196,0.22)', zebra: 'rgba(255,158,196,0.42)',
      cell: 'rgba(255,158,196,0.16)', cellOn: '#ff9ec4', dot: '#ff9ec4'
    },
    light: {
      bg: '#fbf9f7', foot: '#f3efec', text: '#22262d', date: '#9aa0ab',
      tagBg: 'rgba(226,85,127,0.10)', tagTx: '#d4487a',
      brand: '#d4487a', meta: '#9aa0ab', note: 'rgba(212,72,122,0.55)',
      line: 'rgba(212,72,122,0.16)', zebra: 'rgba(212,72,122,0.24)',
      cell: 'rgba(212,72,122,0.13)', cellOn: '#d4487a', dot: '#d4487a'
    }
  };

  // 统一入口：url + 换主题时重画自己的函数
  function openShareView(url, redrawFn){
    shareDataUrl = url;
    redraw = redrawFn || null;
    $('svimg').setAttribute('src', url);
    $('shareview').className = 'on';
  }

  function shareNote(it){
    shareItem = it;
    shareTheme = shareTheme || 'dark';
    drawShare(it, shareTheme);
  }

  function drawShare(it, themeName){
    try {
      var T = THEMES[themeName] || THEMES.dark;
      var W = 1080, PAD = 80, FS = 40, LH = 66;
      var BAND = 26;
      var cv = document.createElement('canvas');
      var ctx = cv.getContext('2d');
      ctx.font = FS + 'px sans-serif';
      var body = it.text ? App.Link.plain(it.text)
        : ((it.audios && it.audios.length) ? '（一条语音）' : '（一条笔记）');
      var lines = wrapText(ctx, body, W - PAD * 2);
      var tagsH = (it.tags && it.tags.length) ? 84 : 0;
      var FOOT = 168;
      var top = BAND + 104;
      var H = top + 96 + tagsH + lines.length * LH + 48 + FOOT;
      cv.width = W; cv.height = H;
      ctx = cv.getContext('2d');

      ctx.fillStyle = T.bg;
      ctx.fillRect(0, 0, W, H);

      // 只在顶部一条斑马带
      zebraBand(ctx, W, 0, BAND, T.zebra);

      // 头：粉点 + 完整日期
      var y = top;
      ctx.fillStyle = T.dot;
      ctx.beginPath();
      ctx.arc(PAD + 6, y - 9, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = T.date;
      ctx.font = '28px sans-serif';
      ctx.fillText(fmtDate(it.ts), PAD + 28, y);
      y += 96;

      if (it.tags && it.tags.length) {
        var x = PAD;
        ctx.font = '28px sans-serif';
        it.tags.forEach(function(t){
          var label = '#' + t;
          var w = ctx.measureText(label).width + 40;
          if (x + w > W - PAD) { x = PAD; y += 62; }
          roundRect(ctx, x, y - 32, w, 50, 14);
          ctx.fillStyle = T.tagBg;
          ctx.fill();
          ctx.fillStyle = T.tagTx;
          ctx.fillText(label, x + 20, y + 2);
          x += w + 12;
        });
        y += 84;
      }

      ctx.fillStyle = T.text;
      ctx.font = FS + 'px sans-serif';
      lines.forEach(function(line){
        ctx.fillText(line, PAD, y);
        y += LH;
      });

      var fy0 = H - FOOT;
      ctx.fillStyle = T.foot;
      ctx.fillRect(0, fy0, W, FOOT);
      ctx.fillStyle = T.line;
      ctx.fillRect(0, fy0, W, 2);

      ctx.fillStyle = T.brand;
      ctx.font = '600 38px sans-serif';
      ctx.fillText('BanNote', PAD, fy0 + 74);
      ctx.fillStyle = T.meta;
      ctx.font = '26px sans-serif';
      ctx.fillText(S.items.length + ' MEMOS · ' + App.Store.days() + ' DAYS', PAD, fy0 + 116);

      var gx = W - PAD - 5 * 30, gy = fy0 + 34;
      for (var r2 = 0; r2 < 4; r2++) {
        for (var c2 = 0; c2 < 5; c2++) {
          ctx.fillStyle = (r2 === 3 && c2 === 2) ? T.cellOn : T.cell;
          ctx.fillRect(gx + c2 * 30, gy + r2 * 30, 20, 20);
        }
      }

      openShareView(cv.toDataURL('image/png'), function(){
        shareTheme = (shareTheme === 'dark') ? 'light' : 'dark';
        drawShare(it, shareTheme);
      });
    } catch(e) {
      toast('生成失败：' + e.message);
    }
  }

  function init(){
    $('svClose').onclick = function(){ $('shareview').className = ''; };
    $('svTheme').onclick = function(){ if (redraw) redraw(); };
    $('svSave').onclick = function(){
      try { XB.saveImage(shareDataUrl); } catch(e) { toast('保存失败'); }
    };
    $('svShare').onclick = function(){
      try { XB.shareImage(shareDataUrl); } catch(e) { toast('分享失败'); }
    };
  }

  App.Share = { init: init, note: shareNote, open: openShareView,
    _themes: function(){ return THEMES; }, _setTheme: function(k){ shareTheme = k; } };
})(window.App = window.App || {});
