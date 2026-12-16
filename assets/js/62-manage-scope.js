/* BanNote · 62-manage-scope —— 「这句话在说哪块笔记」+ 给 AI 看的笔记清单
   纯计算，不碰界面、不发请求。出口：App.ManageScope
   用法：scopeOf(一句话) 定范围、applyScope(范围) 取条目、noteLines(范围) 拼成带编号的清单 */
(function(App){
  'use strict';
  var S = App.State;

  var MAX_CHARS = 96000;   // 喂给 AI 的字数上限

  /* ---------- 先读懂这句话在说哪块笔记，别每次都全量 ---------- */

  var STOP = ['帮我','一下','整理','清理','删掉','删除','笔记','这些','那些','什么','哪些',
    '怎么样','怎么','可以','应该','是否','还是','就是','然后','以及','还有','或者','全部',
    '所有','把','的','了','都','里','中','和','跟','与','给','让','对','在','这','那','我','你',
    '要','不','就','也','还','再','先','去','做','看','找','挑','改','成','串','讲','说','点','条',
    '重复','合并','冗余','过时','过期','无用','有用','废话','垃圾','标签','分类','归类','补上',
    '加上','归到','统一','帮我删','看看有','有没有','能不能','怎么样','哪些','下最','上最'];

  var CN_NUM = {'一':1,'两':2,'俩':2,'二':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9,'十':10};
  function cnNum(s){
    if (s.length === 1) return CN_NUM[s] || 0;
    if (s[0] === '十') return 10 + (CN_NUM[s[1]] || 0);
    if (s[1] === '十') return (CN_NUM[s[0]] || 0) * 10;
    return 0;
  }

  /** 这句话里的时间范围；认不出来就 null（别拿关键词硬凑） */
  function parseTime(t){
    var m;
    if (/(今天|今日)/.test(t)) return { days: 1, label: '今天' };
    if (/(昨天|昨日)/.test(t)) return { days: 2, label: '最近两天' };
    if (/(最近一周|这周|本周|近\s*7\s*天|最近\s*7\s*天)/.test(t)) return { days: 7, label: '最近 7 天' };
    if (/(上周|上个星期)/.test(t)) return { days: 14, label: '最近两周' };
    if (/(最近一个月|上个月|这个月|本月|近\s*30\s*天|最近\s*30\s*天)/.test(t)) return { days: 30, label: '最近一个月' };
    if (/(上个季度|这季度|本季度|最近一季)/.test(t)) return { days: 90, label: '最近三个月' };
    if (/(今年|本年度)/.test(t)) return { days: 365, label: '今年' };
    if (/(去年|上一年)/.test(t)) return { days: 730, label: '最近两年' };
    if (/半年/.test(t)) return { days: 180, label: '最近半年' };
    if ((m = t.match(/(\d{1,2})\s*个?\s*月/))) return { days: parseInt(m[1], 10) * 30, label: '最近 ' + m[1] + ' 个月' };
    if ((m = t.match(/([一两俩二三四五六七八九十]{1,2})\s*个?\s*月/))) {
      var nm = cnNum(m[1]);
      if (nm) return { days: nm * 30, label: '最近 ' + nm + ' 个月' };
    }
    if ((m = t.match(/(\d{1,2})\s*个?\s*(周|星期)/))) return { days: parseInt(m[1], 10) * 7, label: '最近 ' + m[1] + ' 周' };
    if ((m = t.match(/([一两俩二三四五六七八九十]{1,2})\s*个?\s*(周|星期)/))) {
      var nw = cnNum(m[1]);
      if (nw) return { days: nw * 7, label: '最近 ' + nw + ' 周' };
    }
    if ((m = t.match(/(\d{1,3})\s*天/))) return { days: parseInt(m[1], 10), label: '最近 ' + m[1] + ' 天' };
    if ((m = t.match(/(\d{1,2})\s*年/))) return { days: parseInt(m[1], 10) * 365, label: '最近 ' + m[1] + ' 年' };
    return null;
  }

  /** 从指令里猜关键词：拿指令的 2~3 字片段去笔记里数，出现得多的才要 */
  function guessKeywords(text){
    var cands = {};
    for (var len = 2; len <= 3; len++) {
      for (var i = 0; i + len <= text.length; i++) {
        var w = text.substr(i, len);
        if (!/^[\u4e00-\u9fa5]+$/.test(w)) continue;
        var stop = false;
        for (var k = 0; k < STOP.length; k++) if (STOP[k].indexOf(w) >= 0) { stop = true; break; }
        if (stop) continue;
        if (cands[w] !== undefined) continue;
        var n = 0;
        S.items.forEach(function(it){ if ((it.text || '').indexOf(w) >= 0) n++; });
        cands[w] = n;
      }
    }
    var list = Object.keys(cands).filter(function(w){
      return cands[w] >= 3 && cands[w] <= S.items.length * 0.6;
    }).sort(function(x, y){ return cands[y] - cands[x]; });
    var out = [];
    list.forEach(function(w){
      if (out.length >= 2) return;
      for (var i = 0; i < out.length; i++) if (out[i].indexOf(w) >= 0 || w.indexOf(out[i]) >= 0) return;
      out.push(w);
    });
    return out;
  }

  function scopeOf(text){
    var t = String(text || '');
    var sc = { tags: [], days: 0, kws: [], label: '全部' };
    var m;
    var tagRe = /#([^\s#，。、,.!？?]+)/g;
    while ((m = tagRe.exec(t))) {
      var tp = App.Tags.path(m[1]);
      if (tp && sc.tags.indexOf(tp) < 0) sc.tags.push(tp);
    }
    var tm = parseTime(t);
    if (tm) { sc.days = tm.days; sc.timeLabel = tm.label; }
    /* 句子里带有时间字样却解析不出来（比如「前阵子」），宁可全量也别按关键词瞎筛 */
    var timeish = /(天|日|周|星期|月|年|季度|阵子)/.test(t);
    if (!sc.tags.length && !sc.days && !timeish) sc.kws = guessKeywords(t);

    var parts = [];
    if (sc.tags.length) parts.push(sc.tags.map(function(x){ return '#' + x; }).join(' '));
    if (sc.days) parts.push(sc.timeLabel || ('最近 ' + sc.days + ' 天'));
    if (sc.kws.length) parts.push('匹配「' + sc.kws.join('、') + '」');
    sc.label = parts.length ? parts.join(' · ') : '全部';
    return sc;
  }

  function applyScope(sc){
    if (!sc) return S.items.slice();
    if (sc.ids) {                       // 多选进来：范围就锁在这几条
      var keep = {};
      sc.ids.forEach(function(id){ keep[id] = 1; });
      return S.items.filter(function(it){ return !!keep[it.id]; });
    }
    return S.items.filter(function(it){
      var i;
      if (sc.tags.length) {
        var hit = false;
        for (i = 0; i < sc.tags.length; i++) if (App.Tags.has(it, sc.tags[i])) { hit = true; break; }
        if (!hit) return false;
      }
      if (sc.days && (Date.now() - it.ts) > sc.days * 86400000) return false;
      if (sc.kws.length) {
        var kh = false;
        for (i = 0; i < sc.kws.length; i++) if ((it.text || '').indexOf(sc.kws[i]) >= 0) { kh = true; break; }
        if (!kh) return false;
      }
      return true;
    });
  }


  /* ---------- 第一轮：把目录给它，让它自己决定这次看哪些 ---------- */
  function catalog(){
    var arr = S.items.filter(function(it){
      return (it.text || '').trim() || (it.imgs || []).length;
    }).sort(function(a,b){ return b.ts - a.ts; });
    var lines = [], chars = 0, cut = 0, LIMIT = 60000;
    for (var i = 0; i < arr.length; i++) {
      var it = arr[i];
      var t = linkText(it.text).replace(/\s+/g, ' ').trim();
      if (t.length > 30) t = t.slice(0, 30) + '…';
      var tag = (it.tags || []).map(function(x){ return '#' + x; }).join(' ');
      var line = App.fmtDate(it.ts).slice(0, 10) + ' ' + it.type + (tag ? ' ' + tag : '') +
        ' | ' + (t || '（只有图）');
      if (chars + line.length > LIMIT) { cut = arr.length - i; break; }
      chars += line.length; lines.push(line);
    }
    var tags = App.Tags.list().slice(0, 80).map(function(x){ return x.t + '(' + x.n + ')'; }).join('  ');
    var first = arr.length ? App.fmtDate(arr[arr.length - 1].ts).slice(0, 10) : '—';
    var last = arr.length ? App.fmtDate(arr[0].ts).slice(0, 10) : '—';
    return { lines: lines, tags: tags, total: arr.length, first: first, last: last, chars: chars, cut: cut };
  }


  /* ---------- 给 AI 看的笔记清单 ---------- */
  /* 正文里的双链洗成「↗《标题》」，再在行尾标出「↩被几号引用」，让 AI 看得见这张网 */
  function linkText(t){
    return String(t || '').replace(/\[\[([^\]|\n]{1,40})\|([a-z0-9]{2,24})\]\]/g, function(m, title){
      return '↗《' + title + '》';
    });
  }

  function noteLines(scope){
    var scoped = applyScope(scope);
    var arr = scoped.filter(function(it){
      return (it.text || '').trim() || (it.imgs || []).length;
    }).sort(function(a,b){ return b.ts - a.ts; });

    /* 候选少就多给点细节，候选多就只给「够认出是哪条」的长度 */
    var brief = arr.length <= 60 ? 200 : (arr.length <= 200 ? 120 : 60);

    var idx = {}, back = {};
    arr.forEach(function(it, i){ idx[it.id] = i + 1; });     // 先把编号全排好，再找引用
    arr.forEach(function(it, i){
      App.Link.parse(it.text).forEach(function(l){
        if (!idx[l.id]) return;                              // 目标不在这次清单里就不标
        (back[l.id] || (back[l.id] = [])).push(i + 1);
      });
    });

    var lines = [], map = [], chars = 0, cut = 0;
    for (var i = 0; i < arr.length; i++) {
      var it = arr[i];
      var t = linkText(it.text).replace(/\s+/g, ' ').trim();
      if (t.length > brief) t = t.slice(0, brief) + '…';
      var tag = (it.tags || []).map(function(x){ return '#' + x; }).join(' ');
      var refs = back[it.id];
      var line = '[' + idx[it.id] + '] ' + App.fmtDate(it.ts).slice(0, 10) + ' ' + it.type +
        (tag ? ' ' + tag : '') + ' | ' + (t || '（只有图）') +
        (refs && refs.length ? ' ↩被' + refs.slice(0, 6).join('、') + (refs.length > 6 ? '等' : '') + '引用' : '');
      if (chars + line.length > MAX_CHARS) { cut = arr.length - i; break; }   // 放不下就从这里截断，别跳条
      chars += line.length; lines.push(line); map.push(it.id);
    }
    return { lines: lines, map: map, chars: chars, cut: cut,
      total: S.items.length, inScope: scoped.length, label: (scope && scope.label) || '全部', brief: brief };
  }


  function localScope(text){
    var sc = scopeOf(text);
    sc.how = sc.tags.length ? '标签' : (sc.days ? '时间' : (sc.kws.length ? '关键词' : ''));
    return sc;
  }


  App.ManageScope = {
    scopeOf: scopeOf, applyScope: applyScope, localScope: localScope,
    catalog: catalog, noteLines: noteLines, linkText: linkText
  };
})(window.App = window.App || {});
