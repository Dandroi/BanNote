/* 压测：3000 / 5000 条笔记时，数据层与列表渲染的纯 JS 开销 */
const fs=require('fs');
const BASE='/workspace/memo-android/assets/js/';
let FILES={};
global.window=global;
global.document={readyState:'complete',getElementById(){return null;},querySelectorAll(){return[];},querySelector(){return null;},addEventListener(){},createElement(){return {style:{},setAttribute(){},appendChild(){}};}};
global.XB={load(){return FILES['memo.jsonl']||'';},rewrite(s){FILES['memo.jsonl']=s;return true;},
  appendText(n,t){FILES[n]=(FILES[n]||'')+t;return true;},flush(){},writeIndex(s){FILES['index.md']=s;},readText(n){return FILES[n]||'';},writeText(n,t){FILES[n]=t;},dirPath(){return '/fake';}};
['09-index', '10-core','12-tags','14-types','15-store','27-link','28-md','29-rel','30-list'].forEach(f=>eval(fs.readFileSync(BASE+f+'.js','utf8')));
App.Types.init();

const N=+process.argv[2]||3000;
const TAGS=['想法','方法','AI编程','读书','投资','健康'];
let lines=[];
for(let i=0;i<N;i++){
  const t=1764000000000+ i*3600*1000;
  const body='这是第'+i+'条测试笔记，随便写一点东西来凑长度。今天想到一个观点，关于怎么把事情做小做轻，先记下来以后再说。'+(i%7===0?' 参考 [[上一条|n'+(i-1)+']] 的写法。':'');
  lines.push(JSON.stringify({id:'n'+i,ts:t,mt:t,type:'想法',text:body,tags:[TAGS[i%6]],imgs:[],audios:[],links:[]}));
}
const raw=lines.join('\n')+'\n';
FILES['memo.jsonl']=raw;
console.log('笔记数',N,'| memo.jsonl 大小',(raw.length/1024).toFixed(0)+'KB');

function ms(f){const a=Date.now();const r=f();return [Date.now()-a,r];}
let [tInit]=ms(()=>App.Store.init()); console.log('启动 loadAll（解析全部行）',tInit,'ms');
console.log('index.md 大小', (App.Store.indexMd().length/1024).toFixed(0)+'KB');

const S=App.State;
let [tStr,js]=ms(()=>App.Store.allJson()); console.log('一次 changed 的序列化 allJson',tStr,'ms',(js.length/1024).toFixed(0)+'KB');
let [tIdx]=ms(()=>App.Store.indexMd()); console.log('一次 changed 的索引重建',tIdx,'ms');
let [tCh]=ms(()=>App.Store.changed()); console.log('一条改动后 changed 总耗时（不含真写盘）',tCh,'ms');

/* 列表渲染的纯 JS 部分（照 30-list.render 的顺序抄） */
let [tSort,shown]=ms(()=>S.items.filter(()=>true).sort((a,b)=>b.ts-a.ts));
let [tBack]=ms(()=>{let n=0;S.items.forEach(src=>{n+=App.Store.backlinks(src.id).length;});return n;});
let [tGet]=ms(()=>{let hit=0;for(let i=0;i<1000;i++){if(App.Store.get('n'+((i*7)%N)))hit++;}return hit;});
let [tTag]=ms(()=>App.Tags.list());
let [tHtml,html]=ms(()=>{
  let h='';
  shown.forEach(it=>{
    h+='<div class="card" data-id="'+it.id+'"><div class="meta">'+it.text.length+'</div>';
    if(it.tags.length)h+='<div class="tags">'+it.tags.map(t=>'<span class="tag">'+t+'</span>').join('')+'</div>';
    h+='<div class="text note-md fold">'+App.Link.mdHtml(it.text)+'</div>';
    if(App.Rel)h+=App.Rel.cardExtra(it);
    h+='</div>';
  });
  return h;
});
console.log('render 纯 JS：排序',tSort,'ms | 反向链接（走索引，全量取一遍）',tBack,'ms | 拼 HTML（含 mdHtml 全量）',tHtml,'ms | HTML 大小',(html.length/1024/1024).toFixed(2)+'MB');
console.log('索引：get×1000',tGet,'ms | 标签统计整表',tTag,'ms');
let [tCard]=ms(()=>{let s='';for(let i=0;i<200;i++)s+=App.List._pure.cardHtml(S.items[i],()=>[]);return s.length;});
console.log('单张卡片 HTML 平均',(tCard/200).toFixed(3),'ms（改一条笔记就只重建这一张）');
console.log('→ 每张卡片在真实环境还要 1 次 getComputedStyle + 1 次 scrollHeight（强制同步布局）');
