/* BanNote · 40-audio —— 语音播放 + 录音
   录音状态机（idle/rec/paused/confirm）只在这个模块；录完直接交给 Store 存一条笔记。 */
(function(App){
  'use strict';
  var S = App.State;
  var $ = App.$, pad = App.pad, uid = App.uid, toast = App.toast;

  var playAudio = null, playEl = null, playTimer = null;
  var recTimer = null, recStart = 0, recAccum = 0, waveData = [], pendingRec = false;
  var recState = 'idle';   // idle | rec | paused | confirm
  var recPath = '', recMs = 0;
  function stopAudio(){
    if (playAudio) { try { playAudio.pause(); } catch(e) {} playAudio = null; }
    if (playEl) {
      playEl.className = 'au';
      var b = playEl.querySelector('.abar i');
      if (b) b.style.width = '0%';
    }
    playEl = null;
    if (playTimer) { clearInterval(playTimer); playTimer = null; }
  }

  function toggleAudio(rel, el){
    if (!rel) return;
    if (playAudio && playEl === el) {
      if (playAudio.paused) { playAudio.play(); el.className = 'au playing'; }
      else { playAudio.pause(); el.className = 'au'; }
      return;
    }
    stopAudio();
    try {
      playAudio = new Audio('file://' + S.baseDir + '/' + rel);
      playEl = el;
      el.className = 'au playing';
      playAudio.onended = function(){ stopAudio(); };
      playAudio.play();
      playTimer = setInterval(function(){
        if (!playAudio || !playEl) return;
        var bar = playEl.querySelector('.abar i');
        var d = playAudio.duration || 1;
        if (bar) bar.style.width = Math.min(100, playAudio.currentTime / d * 100) + '%';
      }, 150);
    } catch(e) { toast('放不出来'); }
  }

  function startRecording(){
    if (recState !== 'idle') return;
    if (!XB.hasMic()) {
      pendingRec = true;
      try { XB.askMic(); } catch(e) { toast('没有麦克风权限'); }
      return;
    }
    beginRec();
  }

  function beginRec(){
    var ok = false;
    try { ok = XB.startRec(); } catch(e) { ok = false; }
    if (!ok) { toast('录音没能开始'); return; }
    recState = 'rec';
    recAccum = 0; recStart = Date.now();
    waveData = [];
    var d = new Date();
    $('rdate').textContent = d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
    $('rtime').textContent = '00:00';
    $('rhint').textContent = '点方块结束';
    $('rbtnsLive').style.display = 'flex';
    $('rbtnsConfirm').style.display = 'none';
    $('rpause').textContent = '⏸';
    drawWave();
    $('rec').className = 'on';
    startTick();
  }

  function startTick(){
    clearInterval(recTimer);
    recTimer = setInterval(function(){
      var ms = recAccum + (recState === 'rec' ? Date.now() - recStart : 0);
      var sec = Math.floor(ms / 1000);
      $('rtime').textContent = pad(Math.floor(sec/60)) + ':' + pad(sec%60);
      if (recState === 'rec') {
        var a = 0;
        try { a = XB.amplitude() || 0; } catch(e) { a = 0; }
        waveData.push(Math.min(1, Math.sqrt(a / 32767)));
        if (waveData.length > 48) waveData.shift();
        drawWave();
      }
      if (sec >= 600) stopRec();
    }, 140);
  }

  function drawWave(){
    $('rwave').innerHTML = waveData.map(function(v){
      var h = Math.max(3, Math.round(v * 52));
      return '<i style="height:' + h + 'px"></i>';
    }).join('');
  }

  function togglePause(){
    if (recState === 'rec') {
      recAccum += Date.now() - recStart;
      recState = 'paused';
      try { XB.pauseRec(); } catch(e) {}
      clearInterval(recTimer); recTimer = null;
      $('rpause').textContent = '▶';
      $('rhint').textContent = '已暂停';
    } else if (recState === 'paused') {
      recState = 'rec';
      recStart = Date.now();
      try { XB.resumeRec(); } catch(e) {}
      $('rpause').textContent = '⏸';
      $('rhint').textContent = '点方块结束';
      startTick();
    }
  }

  function stopRec(){
    if (recState !== 'rec' && recState !== 'paused') return;
    var ms = recAccum + (recState === 'rec' ? Date.now() - recStart : 0);
    clearInterval(recTimer); recTimer = null;
    var r = '';
    try { r = XB.stopRec() || ''; } catch(e) { r = ''; }
    if (!r) { closeRec(); toast('太短了，没存下'); return; }
    recPath = r.split('|')[0];
    recMs = ms;
    recState = 'confirm';
    $('rbtnsLive').style.display = 'none';
    $('rbtnsConfirm').style.display = 'flex';
    $('rhint').textContent = '要保存这段吗？';
  }

  function saveRecNote(){
    var it = { id: uid(), ts: Date.now(), mt: Date.now(), type: '想法', text: '',
      tags: [], imgs: [], audios: [{p: recPath, ms: recMs}], links: [], pin: false };
    App.Store.add(it);
    closeRec();
    toast('语音记住了');
  }

  function discardRec(){
    try { XB.delFile(recPath); } catch(e) {}
    closeRec();
    toast('已清除');
  }

  function closeRec(){
    recState = 'idle';
    recPath = ''; recMs = 0;
    clearInterval(recTimer); recTimer = null;
    $('rec').className = '';
    $('confirm').className = '';
    $('rbtnsLive').style.display = 'flex';
    $('rbtnsConfirm').style.display = 'none';
  }

  function init(){
    $('barMic').onclick = function(ev){ ev.stopPropagation(); startRecording(); };
    $('rstop').onclick = stopRec;
    $('rpause').onclick = togglePause;
    $('rok').onclick = saveRecNote;
    $('rcancel').onclick = function(){ $('confirm').className = 'on'; };
    $('cNo').onclick = function(){ $('confirm').className = ''; };
    $('cYes').onclick = function(){ $('confirm').className = ''; discardRec(); };
    $('confirm').querySelector('.mask').onclick = function(){ $('confirm').className = ''; };
  }
  // 麦克风权限回调（Java 侧调）
  function micResult(ok){
    if (ok === 1 && pendingRec) { pendingRec = false; beginRec(); }
    else if (ok === 0) { pendingRec = false; toast('需要麦克风权限才能录音'); }
  }
  function isRecording(){ return recState === 'rec' || recState === 'paused'; }

  App.Audio = { init: init, start: startRecording, toggle: toggleAudio, micResult: micResult, isRecording: isRecording };
})(window.App = window.App || {});
