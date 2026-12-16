/* 50-ai：AI 连接的纯逻辑（预设 / 配置默认值 / models 地址 / 错误人话 / 推理参数）
   覆盖：九家预设、自定义空配置、把 chat 地址推成 models 地址、
        HTTP 状态和 JSON 错误体翻成人话、不同服务商的思考参数写法不同 */
const fs = require('fs');
const BASE = '/workspace/memo-android/assets/js/';
const els = {};
function mkEl(id) {
  return { id, style: {}, className: '', value: '', textContent: '', innerHTML: '', children: [], _attrs: {},
    setAttribute(k, v) { this._attrs[k] = String(v); }, getAttribute(k) { return this._attrs[k] || ''; },
    addEventListener() {}, appendChild() {}, querySelector() { return this._q || (this._q = mkEl('q')); },
    querySelectorAll() { return []; }, focus() {}, blur() {},
    set onclick(v) { this._click = v; }, get onclick() { return this._click || null; },
    set oninput(v) { this._input = v; }, get oninput() { return this._input || null; } };
}
global.window = global;
global.document = { readyState: 'loading', getElementById(id) { return els[id] || (els[id] = mkEl(id)); },
  querySelectorAll() { return []; }, querySelector() { return null; }, addEventListener() {},
  createElement() { return mkEl('c'); } };
const FILES = {};
global.XB = { load() { return ''; }, save() {}, rewrite() {}, writeIndex() {}, readText(n) { return FILES[n] || ''; },
  writeText(n, t) { FILES[n] = t; }, dirPath() { return '/fake'; }, shared() { return null; }, ver() { return 'x'; } };
['09-index', '10-core', '12-tags', '14-types', '15-store', '50-ai']
  .forEach(f => eval(fs.readFileSync(BASE + f + '.js', 'utf8')));

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, '\n   got :', JSON.stringify(got), '\n   want:', JSON.stringify(want)); }
}
function has(name, s, sub) { eq(name, String(s).indexOf(sub) >= 0, true); }
function hasnt(name, s, sub) { eq(name, String(s).indexOf(sub) < 0, true); }

App.Types.init();
App.Store.init();
App.State.ai = { prov: 'DeepSeek', cfgs: {} };

const A = App.AI._pure;

/* 1. 预设 */
const KINDS = ['DeepSeek', '硅基流动', '火山方舟', 'Kimi', '智谱', '通义百炼', 'MiniMax', 'OpenAI', '自定义'];
eq('九家预设都在', KINDS.every(k => !!A.preset(k)), true);
eq('没这个预设返回 null', A.preset('不存在'), null);
eq('除自定义外每家都有 url 和 model',
  KINDS.filter(k => k !== '自定义').every(k => {
    const p = A.preset(k);
    return p.url.indexOf('https://') === 0 && p.model.length > 0;
  }), true);
eq('自定义的 url 和 model 是空的', [A.preset('自定义').url, A.preset('自定义').model], ['', '']);
eq('所有地址都是 chat/completions', KINDS.filter(k => k !== '自定义')
  .every(k => /\/chat\/completions$/.test(A.preset(k).url)), true);

/* 2. 配置默认值 */
App.State.ai.cfgs = {};
const c = A.cfgOf('DeepSeek');
eq('新配置从预设带出 url', c.url, 'https://api.deepseek.com/v1/chat/completions');
eq('新配置从预设带出 model', c.model, 'deepseek-chat');
eq('key 默认空（要自己填）', c.key, '');
eq('最大输出默认 8192', c.maxTok, 8192);
eq('思考强度默认 low', c.effort, 'low');
eq('同一个服务商拿的是同一个对象（不会每次新建）', A.cfgOf('DeepSeek') === c, true);
App.State.ai.cfgs = {};
eq('自定义的空配置也是空 url', A.cfgOf('自定义').url, '');
eq('没听说过的服务商给空壳', A.cfgOf('某个野鸡服务').url, '');

/* 3. chat 地址 → models 地址 */
eq('标准 chat 地址', A.modelsEndpoint('https://a.com/v1/chat/completions'), 'https://a.com/v1/models');
eq('结尾带斜杠也认', A.modelsEndpoint('https://a.com/v1/chat/completions/'), 'https://a.com/v1/models');
eq('只有 /v1 就补 /models', A.modelsEndpoint('https://a.com/v1'), 'https://a.com/v1/models');
eq('已经是别的路径就追加', A.modelsEndpoint('https://a.com/api/v3'), 'https://a.com/api/v3/models');
eq('空地址返回空', A.modelsEndpoint(''), '');
eq('null 也返回空', A.modelsEndpoint(null), '');

/* 4. 错误翻人话 */
has('401 提示 Key 不对', App.AI.errText(401, 'Unauthorized'), 'Key 不对或者没权限');
has('403 同样提示权限', App.AI.errText(403, 'Forbidden'), 'Key 不对或者没权限');
has('404 提示路径不对', App.AI.errText(404, 'Not Found'), '地址路径不对');
has('400 提示模型名', App.AI.errText(400, 'Bad Request'), '模型名不对');
has('422 也提示模型名', App.AI.errText(422, '{}'), '模型名不对');
has('429 提示限流或余额', App.AI.errText(429, 'Too Many'), '限流');
eq('HTTP 状态会写在开头', App.AI.errText(500, 'x').indexOf('✗ HTTP 500') === 0, true);
has('JSON 错误体取 message', App.AI.errText(500, '{"error":{"message":"服务器开小差"}}'), '服务器开小差');
has('没 message 就取 type', App.AI.errText(500, '{"error":{"type":"server_error"}}'), 'server_error');
has('业务 code 会拼在前面', App.AI.errText(500, '{"code":20015,"error":{"message":"参数错误"}}'), '20015 · 参数错误');
eq('不是 JSON 就原样', App.AI.errText(500, '纯文本错误').indexOf('纯文本错误') > 0, true);
eq('超长错误截到 700 字', App.AI.errText(500, 'e'.repeat(2000)).length <= 720, true);
eq('没见过的状态不硬加提示', /→/.test(App.AI.errText(418, 'tea')), false);

/* 5. 思考参数：不同服务商写法不同 */
let body = {};
A.effort(body, { effort: 'auto' }, 'DeepSeek');
eq('auto 什么都不加', JSON.stringify(body), '{}');

body = {};
A.effort(body, { effort: 'mid' }, '硅基流动');
eq('硅基流动用 enable_thinking', body.enable_thinking, true);
eq('硅基流动 mid = 4096', body.thinking_budget, 4096);
eq('硅基流动不用 reasoning_effort', body.reasoning_effort, undefined);

body = {};
A.effort(body, { effort: 'max' }, '硅基流动');
eq('硅基流动 max = 16384', body.thinking_budget, 16384);

body = {};
A.effort(body, { effort: 'low' }, '硅基流动');
eq('硅基流动 low = 1024', body.thinking_budget, 1024);

body = {};
A.effort(body, { effort: 'mid' }, 'DeepSeek');
eq('其余服务商用 reasoning_effort', body.reasoning_effort, 'medium');
eq('其余服务商不写 thinking_budget', body.thinking_budget, undefined);

body = {};
A.effort(body, { effort: 'max' }, 'OpenAI');
eq('max 映射到 max', body.reasoning_effort, 'max');

body = {};
A.effort(body, {}, 'DeepSeek');
eq('没设置就按低档传 low', body.reasoning_effort, 'low');

body = {};
A.effort(body, { effort: '???' }, 'DeepSeek');
eq('认不出的强度兜底 medium', body.reasoning_effort, 'medium');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
