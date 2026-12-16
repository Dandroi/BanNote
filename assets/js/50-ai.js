/* BanNote · 50-ai —— AI 连接：配置、面板、网络层
   所有 HTTP 请求都从 Java 桥走（绕开 WebView 跨域），这里只拼参数、解结果。
   别的模块要用 AI：App.AI.cfg() / chat() / stream()，不要自己拼请求。 */
(function(App){
  'use strict';
  var S = App.State;
  var $ = App.$, esc = App.esc, toast = App.toast;

  var aiModels = [];
  var aiPending = {}, aiSeq = 0;
  var aiStreams = {};
  var PRESETS = [
    {k:'DeepSeek',  url:'https://api.deepseek.com/v1/chat/completions', model:'deepseek-chat'},
    {k:'硅基流动',  url:'https://api.siliconflow.cn/v1/chat/completions', model:'deepseek-ai/DeepSeek-V3'},
    {k:'火山方舟',  url:'https://ark.cn-beijing.volces.com/api/v3/chat/completions', model:'doubao-seed-1-6-250615'},
    {k:'Kimi',      url:'https://api.moonshot.cn/v1/chat/completions', model:'kimi-k2-0905-preview'},
    {k:'智谱',      url:'https://open.bigmodel.cn/api/paas/v4/chat/completions', model:'glm-4-flash'},
    {k:'通义百炼',  url:'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions', model:'qwen-plus'},
    {k:'MiniMax',   url:'https://api.minimaxi.com/v1/chat/completions', model:'MiniMax-M2'},
    {k:'OpenAI',    url:'https://api.openai.com/v1/chat/completions', model:'gpt-4o-mini'},
    {k:'自定义',    url:'', model:''}
  ];

  var MAXTOK_PRESETS = [2048, 4096, 8192, 16384, 32768];

  var EFFORTS = [
    {k:'auto', n:'自动'}, {k:'low', n:'低'}, {k:'mid', n:'中'}, {k:'high', n:'高'}, {k:'max', n:'最高'}
  ];

  function presetOf(k){
    var r = null;
    PRESETS.forEach(function(x){ if (x.k === k) r = x; });
    return r;
  }

  function cfgOf(k){
    if (!S.ai.cfgs[k]) {
      var p = presetOf(k);
      S.ai.cfgs[k] = { url: p ? p.url : '', model: p ? p.model : '', key:'', maxTok: 8192, effort: 'low' };
    }
    return S.ai.cfgs[k];
  }

  function writeAi(){ App.Store.writeJson('ai.json', S.ai); }

  function loadAi(){
    try {
      var o = App.Store.readJson('ai.json', null);
      if (o && typeof o === 'object') {
        if (o.cfgs && typeof o.cfgs === 'object') {
          S.ai = { prov: o.prov || 'DeepSeek', cfgs: o.cfgs };
        } else if (o.url || o.key) {
          // 2.4 的老格式（单套配置）→ 迁到它自己名下
          var k0 = o.prov || '自定义';
          S.ai = { prov: k0, cfgs: {} };
          S.ai.cfgs[k0] = { url:o.url || '', key:o.key || '', model:o.model || '', maxTok: 8192 };
          writeAi();
        }
      }
    } catch(e) {}
    cfgOf(S.ai.prov);
  }

  function syncAiForm(){
    if (!$('aiUrl')) return;
    var c = cfgOf(S.ai.prov);
    c.url = $('aiUrl').value.trim();
    c.key = $('aiKey').value.trim();
    c.model = $('aiModel').value.trim();
    var mt = parseInt($('aiMaxTok').value, 10);
    c.maxTok = (mt >= 256 && mt <= 65536) ? mt : 8192;
  }

  function saveAiCfg(){ syncAiForm(); writeAi(); toast('已保存（只存本机）'); }

  function aiOut(txt, cls){
    var o = $('aiOut');
    o.className = 'aiout on' + (cls ? ' ' + cls : '');
    o.textContent = txt;
  }

  function errText(status, txt){
    var msg = txt, tip = '';
    try {
      var o = JSON.parse(txt);
      var er = o.error || {};
      msg = er.message || er.type || txt;
      if (o.code && o.code !== 0) msg = o.code + ' · ' + msg;
    } catch(e) {}
    if (status === 401 || status === 403) tip = '\n\n→ Key 不对或者没权限';
    else if (status === 404) tip = '\n\n→ 地址路径不对（一般要带 /v1/chat/completions）';
    else if (status === 400 || status === 422) tip = '\n\n→ 参数问题，多半是模型名不对';
    else if (status === 429) tip = '\n\n→ 限流了或者余额不足';
    return '✗ HTTP ' + status + '\n' + String(msg).slice(0, 700) + tip;
  }

  function renderAiProv(){
    $('aiProv').innerHTML = PRESETS.map(function(p){
      return '<span class="chip' + (p.k === S.ai.prov ? ' on' : '') + '" data-k="' + esc(p.k) + '">' + esc(p.k) + '</span>';
    }).join('');
  }

  function renderAiModels(){
    var cur = $('aiModel') ? $('aiModel').value.trim() : '';
    $('aiModels').innerHTML = aiModels.map(function(m){
      return '<span class="chip' + (m === cur ? ' on' : '') + '" data-m="' + esc(m) + '">' + esc(m) + '</span>';
    }).join('');
  }

  function renderAiMax(){
    var cur = parseInt($('aiMaxTok').value, 10);
    $('aiMaxPresets').innerHTML = MAXTOK_PRESETS.map(function(v){
      return '<span class="chip' + (cur === v ? ' on' : '') + '" data-t="' + v + '">' + v + '</span>';
    }).join('');
  }

  function renderAiEffort(){
    var c = cfgOf(S.ai.prov);
    var cur = c.effort || 'low';
    $('aiEffort').innerHTML = EFFORTS.map(function(e){
      return '<span class="chip' + (cur === e.k ? ' on' : '') + '" data-e="' + e.k + '">' + e.n + '</span>';
    }).join('');
  }

  function renderAi(){
    renderAiProv();
    renderAiEffort();
    var c = cfgOf(S.ai.prov);
    $('aiUrl').value = c.url || '';
    $('aiKey').value = c.key || '';
    $('aiModel').value = c.model || '';
    $('aiMaxTok').value = c.maxTok || 8192;
    renderAiMax();
    aiModels = [];
    renderAiModels();
  }

  function openAi(){
    renderAi();
    aiOut('', '');
    $('aiview').className = 'on';
    App.Drawer.close();
  }

  function closeAi(){ $('aiview').className = ''; }

  function pickProv(k){
    syncAiForm();          // 当前输入先存回旧服务商
    S.ai.prov = k;
    cfgOf(k);              // 目标服务商没配过就给个默认
    writeAi();             // 切服务商就静默存一次，不用手动点保存
    renderAi();
  }

  function modelsEndpoint(u){
    u = (u || '').replace(/\/+$/, '');
    if (!u) return '';
    if (/\/chat\/completions$/.test(u)) return u.replace(/\/chat\/completions$/, '/models');
    return u + '/models';
  }

  function fetchModels(){
    syncAiForm();
    var c = cfgOf(S.ai.prov);
    var url = modelsEndpoint(c.url);
    if (!c.url) { aiOut('先填接口地址', 'err'); return; }
    if (!c.key) { aiOut('先填 API Key', 'err'); return; }
    var btn = $('aiModelsBtn');
    if (btn.className.indexOf('busy') >= 0) return;
    btn.className = 'alink busy';
    aiOut('正在拉模型列表…\n' + url);
    var id = 'm' + (++aiSeq);
    aiPending[id] = function(status, ms, resp){
      btn.className = 'alink';
      if (status === 200) {
        var list = [];
        try {
          var o = JSON.parse(resp);
          var arr = o.data || o.models || [];
          arr.forEach(function(x){
            var n = (typeof x === 'string') ? x : (x.id || x.name || x.model);
            if (n) list.push(String(n));
          });
        } catch(e) {}
        list.sort(function(a,b){ return a.localeCompare(b); });
        aiModels = list;
        renderAiModels();
        if (!list.length) {
          aiOut('接口通了（' + ms + 'ms），但没解析出模型名。这个服务商可能不开放 /models，手填模型名吧。\n\n' + String(resp).slice(0, 400), 'err');
        } else {
          aiOut('✓ 拉到 ' + list.length + ' 个模型（' + ms + 'ms），点下面的名字就直接选上', 'ok');
        }
      } else if (status > 0) {
        aiOut(errText(status, resp) + '\n\n（这个服务商可能不支持模型列表，直接手填模型名也行）', 'err');
      } else {
        aiOut('✗ 没连上\n' + String(resp).slice(0, 500), 'err');
      }
    };
    try { XB.aiGet(id, url, 'Authorization: Bearer ' + c.key); }
    catch(e) { btn.className = 'alink'; delete aiPending[id]; aiOut('✗ 请求没发出去：' + e, 'err'); }
  }

  function testAi(){
    syncAiForm();
    var c = cfgOf(S.ai.prov);
    var url = (c.url || '').replace(/\/+$/, '');
    if (url && !/\/chat\/completions$/.test(url)) url += '/chat/completions';
    var key = c.key, model = c.model;
    if (!url) { aiOut('先填接口地址', 'err'); return; }
    if (!/^https?:\/\/\S+/.test(url)) { aiOut('接口地址要以 http:// 或 https:// 开头', 'err'); return; }
    if (!key) { aiOut('先填 API Key', 'err'); return; }
    if (!model) { aiOut('先填模型名', 'err'); return; }
    var btn = $('aiTest');
    if (btn.className.indexOf('busy') >= 0) return;
    btn.className = 'busy';
    aiOut('发送中…  ' + model);
    var id = 'r' + (++aiSeq);
    var body = JSON.stringify({
      model: model,
      messages: [{ role:'user', content:'连接测试，回一个「OK」就行。' }],
      max_tokens: 16,
      stream: false
    });
    var headers = 'Content-Type: application/json\nAuthorization: Bearer ' + key;
    aiPending[id] = function(status, ms, resp){
      btn.className = '';
      if (status === 200) {
        var reply = '';
        try {
          var o = JSON.parse(resp);
          reply = (((o.choices || [])[0] || {}).message || {}).content || '';
        } catch(e) {}
        writeAi();   // 连通了就顺手存下来
        aiOut('✓ 通了　' + ms + 'ms\n模型回：' + (reply || '(空)'), 'ok');
      } else if (status > 0) {
        aiOut(errText(status, resp) + '\n　' + ms + 'ms', 'err');
      } else {
        aiOut('✗ 没连上　' + ms + 'ms\n' + String(resp).slice(0, 700) + '\n\n→ 检查网络/代理，或者地址拼错了', 'err');
      }
    };
    try { XB.aiPost(id, url, headers, body); }
    catch(e) { btn.className = ''; delete aiPending[id]; aiOut('✗ 请求没发出去：' + e, 'err'); }
  }

  function aiChat(sys, user, maxTok, cb){
    var c = cfgOf(S.ai.prov);
    var url = (c.url || '').replace(/\/+$/, '');
    if (!url) { cb('还没配 AI 连接：抽屉 → AI 连接，填地址和 Key'); return; }
    if (!/\/chat\/completions$/.test(url)) url += '/chat/completions';
    if (!c.key) { cb('还没填 API Key（抽屉 → AI 连接）'); return; }
    if (!c.model) { cb('还没填模型名（抽屉 → AI 连接）'); return; }
    var id = 'c' + (++aiSeq);
    aiPending[id] = function(status, ms, resp){
      if (status !== 200) { cb(errText(status, resp)); return; }
      var out = '';
      try {
        var o = JSON.parse(resp);
        out = (((o.choices || [])[0] || {}).message || {}).content || '';
      } catch(e) {}
      if (!out) { cb('模型没返回内容\n' + String(resp).slice(0, 400)); return; }
      cb(null, out, ms);
    };
    var body = {
      model: c.model,
      messages: [{role:'system', content: sys}, {role:'user', content: user}],
      max_tokens: maxTok || c.maxTok || 8192,
      stream: false
    };
    applyEffort(body, c, S.ai.prov);
    try {
      XB.aiPost(id, url, 'Content-Type: application/json\nAuthorization: Bearer ' + c.key, JSON.stringify(body));
    } catch(e) {
      delete aiPending[id];
      cb('请求没发出去：' + e);
    }
  }

  function applyEffort(body, c, prov){
    var e = c.effort || 'low';
    if (e === 'auto') return;                       // 自动 = 不传，用服务商默认
    if (prov === '硅基流动') {
      // 硅基流动认 enable_thinking + thinking_budget
      body.enable_thinking = true;
      body.thinking_budget = ({low: 1024, mid: 4096, high: 8192, max: 16384})[e] || 4096;
      return;
    }
    // 其余按 OpenAI 的 reasoning_effort（DeepSeek V4 / 百炼 / OpenAI 都认）
    body.reasoning_effort = ({low: 'low', mid: 'medium', high: 'high', max: 'max'})[e] || 'medium';
  }

  function aiChatStream(sys, user, maxTok, h){
    aiStreamMsgs([{role:'system', content: sys}, {role:'user', content: user}], maxTok, h);
  }

  /** 多轮对话：msgs 是完整的 [{role,content}]，聊天页用这个 */
  function aiStreamMsgs(messages, maxTok, h){
    var c = cfgOf(S.ai.prov);
    var url = (c.url || '').replace(/\/+$/, '');
    if (!url) { h.done('还没配 AI 连接：抽屉 → AI 连接，填地址和 Key'); return; }
    if (!/\/chat\/completions$/.test(url)) url += '/chat/completions';
    if (!c.key) { h.done('还没填 API Key（抽屉 → AI 连接）'); return; }
    if (!c.model) { h.done('还没填模型名（抽屉 → AI 连接）'); return; }
    var id = 's' + (++aiSeq), full = '', thinkAcc = '';
    aiStreams[id] = {
      think: function(t){ thinkAcc += t; if (h.think) h.think(thinkAcc); },
      chunk: function(t){ full += t; if (h.chunk) h.chunk(full); },
      end: function(ms, serverFull, finish){
        delete aiStreams[id];
        if (serverFull && serverFull.length > full.length) full = serverFull;
        var meta = { finish: finish || '' };
        if (!full) {
          if (thinkAcc) {
            meta.onlyThink = true;
            h.done(null, thinkAcc, ms, meta);
            return;
          }
          h.done('模型没返回内容' + (finish ? '（finish: ' + finish + '）' : ''), null, ms, meta);
          return;
        }
        h.done(null, full, ms, meta);
      },
      err: function(code, body){
        delete aiStreams[id];
        h.done(code > 0 ? errText(code, body) : ('✗ 没连上\n' + String(body).slice(0, 500)));
      }
    };
    var body = {
      model: c.model,
      messages: messages,
      max_tokens: maxTok || c.maxTok || 8192,
      stream: true
    };
    applyEffort(body, c, S.ai.prov);
    try {
      XB.aiStream(id, url, 'Content-Type: application/json\nAuthorization: Bearer ' + c.key, JSON.stringify(body));
    } catch(e) {
      delete aiStreams[id];
      h.done('请求没发出去：' + e);
    }
  }

  function init(){
    $('aiClose').onclick = closeAi;
    $('aiSaveBtn').onclick = function(){ syncAiForm(); saveAiCfg(); };
    $('aiTest').onclick = testAi;
    $('aiModelsBtn').onclick = fetchModels;
    $('aiMaxTok').oninput = renderAiMax;
    $('aiEffort').onclick = function(ev){
      var el = ev.target.closest ? ev.target.closest('.chip') : null;
      if (!el) return;
      cfgOf(S.ai.prov).effort = el.getAttribute('data-e');
      writeAi();
      renderAiEffort();
    };
    $('aiMaxPresets').onclick = function(ev){
      var el = ev.target.closest ? ev.target.closest('.chip') : null;
      if (!el) return;
      $('aiMaxTok').value = el.getAttribute('data-t');
      syncAiForm();
      renderAiMax();
    };
    $('aiModels').onclick = function(ev){
      var el = ev.target.closest ? ev.target.closest('.chip') : null;
      if (!el) return;
      $('aiModel').value = el.getAttribute('data-m') || '';
      syncAiForm();
      renderAiModels();
    };
    $('aiModel').oninput = renderAiModels;
    $('aiProv').onclick = function(ev){
      var el = ev.target.closest ? ev.target.closest('.chip') : null;
      if (el && el.getAttribute('data-k')) pickProv(el.getAttribute('data-k'));
    };
  }

  // ---------- Java 侧 HTTP/SSE 的回调入口（名字必须和 HttpKit 里拼的一致） ----------
  window.__aiCb = function(id, status, ms, resp){
    var f = aiPending[id];
    if (f) { delete aiPending[id]; f(status, ms, resp); }
  };
  window.__aiGetCb = function(id, status, ms, resp){
    var f = aiPending[id];
    if (f) { delete aiPending[id]; f(status, ms, resp); }
  };
  window.__aiPingCb = function(id, code, ms, err){
    var f = aiPending[id];
    if (f) { delete aiPending[id]; f(code, ms, err); }
  };
  window.__aiStream = function(id, t){ var s = aiStreams[id]; if (s) s.chunk(t); };
  window.__aiThink = function(id, t){ var s = aiStreams[id]; if (s) s.think(t); };
  window.__aiStreamEnd = function(id, ms, full, finish){ var s = aiStreams[id]; if (s) s.end(ms, full, finish); };
  window.__aiStreamErr = function(id, code, body){ var s = aiStreams[id]; if (s) s.err(code, body); };

  App.AI = {
    init: function(){ loadAi(); init(); },
    open: openAi, close: closeAi,
    cfg: function(){ return cfgOf(S.ai.prov); },
    errText: errText, chat: aiChat, stream: aiChatStream, streamMsgs: aiStreamMsgs,
    _pure: { preset: presetOf, cfgOf: cfgOf, modelsEndpoint: modelsEndpoint, effort: applyEffort, load: loadAi }
  };
})(window.App = window.App || {});
