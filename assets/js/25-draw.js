/* BanNote · 25-draw —— canvas 公共件
   分享长图（笔记 / 洞察）共用的绘制零件，谁也别再抄一份。 */
(function(App){
  'use strict';
  function roundRect(ctx, x, y, w, h, r){
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function wrapText(ctx, text, maxW){
    var out = [];
    String(text || '').split('\n').forEach(function(p){
      if (!p) { out.push(''); return; }
      var line = '';
      for (var i = 0; i < p.length; i++) {
        var t = line + p[i];
        if (ctx.measureText(t).width > maxW && line) { out.push(line); line = p[i]; }
        else line = t;
      }
      out.push(line);
    });
    return out;
  }

  function zebraBand(ctx, W, y, h, color){
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, y, W, h);
    ctx.clip();
    ctx.strokeStyle = color;
    ctx.lineWidth = h * 0.52;
    for (var i = -h; i < W + h; i += h * 1.75) {
      ctx.beginPath();
      ctx.moveTo(i, y + h);
      ctx.lineTo(i + h * 0.62, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  App.Draw = { roundRect: roundRect, wrapText: wrapText, zebraBand: zebraBand };
})(window.App = window.App || {});
