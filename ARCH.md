# BanNote 结构地图（v3.41.0）

改代码之前先看这页。三条规矩不遵守，结构就会重新糊回去。

## 规矩

1. **数据只走 Store**：读 `App.State.*`；写必须调 `App.Store.add / remove / pin / update / batch / changed(id)`（落盘 + 更新内存索引 + 懒写 index.md + 通知重画都在里面；**`changed` 尽量带上改动的 id**，不带就是整表重建）。
   整个项目只有 `js/15-store.js` 能碰 `XB.load / save / rewrite / writeIndex / readText / writeText`，`src/.../FileStore.java` 是它唯一的 Java 对应物。
2. **模块之间只认公开接口**：`App.List.render()`、`App.AI.chat()` 这种。不要把别的模块的私有函数名当接口用。
3. **绑定就近**：哪个模块的界面，就在它自己的 `init()` 里绑事件；不要往 80-init.js 里堆功能代码。
4. **新数据文件要登记备份**：加一个 json/目录，就得同时决定「进不进导出包」「导入时怎么合」，并写进 `MainActivity.exportZip` 和下面那张表。`tests/t-export.js` 会替你看住——导出包里有、导入侧却找不到恢复代码，它会红。

## 前端（assets/）

| 文件 | 管什么 | 公开接口 |
|---|---|---|
| `index.html` | 骨架 + 静态 DOM，不写逻辑 | — |
| `app.css` | 全部样式（单文件，层叠顺序就是文件顺序） | — |
| `js/09-index.js` | 内存索引（纯计算）：id 表 / 标签计数 / 反向链接 / 搜索倒排；双链正则的唯一正版 | `App.Index.{create,RE}` |
| `js/10-core.js` | 命名空间、`App.State`、DOM/文本工具、toast、面板显隐、长按 | `$ esc pad uid toast dayKey dayLabel hhmm fmtDate wordCount extractLinks linkify showPanel hidePanel isOpen closePanelNow bindLong` |
| `js/11-kb.js` | 键盘高度落地：ime 高度 → CSS 变量 `--kb`，派发 `xbkb` 事件 | `window.__kb`、`App.kbH()` |
| `js/12-tags.js` | 标签路径 / 统计 / 渲染 | `App.Tags.{path,list,has,html}` |
| `js/14-types.js` | **分类（笔记本）唯一型号层**：types.json 读写、改名/合并/删除时把笔记的 type 一起搬、转发收件箱 | `App.Types.{init,list,names,get,has,color,def,inbox,count,unknown,add,setColor,rename,remove,setDef,setInbox}` |
| `js/15-store.js` | **唯一数据层**：读盘、落盘、建索引、变更通知；加载时脏字段只收敛类型、绝不吞整条笔记 | `App.Store.{init,all,get,add,remove,pin,changed,days,readJson,writeJson,onChange}` |
| `js/16-profile.js` | 我的资料：称呼/性别/生日/一句补充 + **AI 记住的事（facts，最多 40 条）**；`forPrompt()` 给洞察/管理（长版），`brief()` 给单条处理和问 AI（短版） | `App.Profile.{init,open,reload,get,desc,summary,forPrompt,brief,facts,addFacts,delFact,renderFacts}` |
| `js/17-typesui.js` | 分类管理页：列表、改名、换色、删、设默认、转发收件箱开关 | `App.TypesView.{init,open,close,refresh}` |
| `js/18-settings.js` | 设置页：入口聚合（资料 / AI 连接 / AI 洞察 / 导入导出）+ 本地数据统计 + 版本与数据目录 | `App.Settings.{init,open,close,refresh}` |
| `js/19-theme.js` | 主题：换主题只换 app.css 顶部的 CSS 变量，数据和布局都不动 | `App.Theme.{init,open,close,apply,get,name,list}` |
| `js/20-bg.js` | 自定义背景图：图存 `bg/`，状态存 ui.json 的 bg 字段；设置页顶部 `#bgPrev` 是实时预览 | `App.Bg.{init,open,close,apply,picked,get}` |
| `js/19-port.js` | 导入导出：flomo zip 解析、图片语音正文搬运、批量写库、**恢复时调度各模块的合并入口**；导出打包交给 Java | `App.Port.{importFlomo,exportZip,parseFlomo,toItems,_planFiles,_doImportBan,...}` |
| `js/25-draw.js` | canvas 公共件 | `App.Draw.{roundRect,wrapText,zebraBand}` |
| `js/26-sort.js` | 列表长按拖动排序（原生 touch，不引库）；长按 420ms 进拖拽，松手交给调用方存顺序 | `App.Sort.bind` |
| `js/27-link.js` | 双链 `[[短标题\|笔记id]]`：生成、解析、渲染、反链 | `App.Link.{init,short,token,parse,html,mdHtml,plain,backlinks,open,close,find}` |
| `js/28-md.js` | 轻量 Markdown（零依赖），报告页用；全部转义后再拼标签，不吃注入 | `App.MD.{html,blocks,inline,plain}` |
| `js/29-rel.js` | 关联（上下文）与主题页：被引用 / 提到 / 同标签，三块全现算，不落盘不加字段 | `App.Rel.{init,THEME,isTheme,asTheme,find,title,keys,mentions,sames,blocks,counts,render,link,linkAll,refs,cardExtra}` |
| `js/30-list.js` | 主列表、筛选、搜索、卡片、收起；卡片交互对外只开三个钩子 | `App.List.{init,render,filterByTag,reset,focus,scrollTop,visible,use,markSelected}` |
| `js/31-ref.js` | 编辑器里「引一条笔记」：底栏 `[[` → 底部小面板 → 搜/点 → 直接插进正文 | `App.Ref.{init,open,close,token,insert,filter,insertText}` |
| `js/32-note-actions.js` | 卡片菜单、看图 | `App.Menu.*`、`App.Viewer.*` |
| `js/33-multiselect.js` | 多选：选中集合、批量加标签/搬笔记本/复制/删除、带范围进 AI 管理 | `App.Multi.{init,start,exit,toggle,on,has,ids,count,selectAll,addTags,moveTo,copyAll,toAI}` |
| `js/34-draft.js` | 编辑器草稿：draft.json 读写、一个目标一份（`@new` = 新笔记，其余是笔记 id）、空草稿不落盘、7 天过期、最多 8 份、note 删了随手清；**导入时按目标 key 补，本地优先** | `App.Draft.{NEW,FILE,read,save,get,drop,prune,empty,ago,mergeFrom}` |
| `js/35-composer.js` | 编辑器：正文、底栏（分类 chip + 标签/图片/链接/AI + 麦克风 + 发送）、标签输入、图片缩略图、下拉关闭、**草稿自动存/恢复**（停止输入 0.6s、改结构、关闭、切后台都存；顶部草稿条可丢弃） | `App.Composer.{init,open,close,onImg,addPrefill,_touch}` |
| `js/36-writeai.js` | 编辑器 AI 帮写：底栏 ✦ → 底上浮小条（输入框直接说要求 + 方法 chips）→ 选中改这段 / 没选改整篇 → 预览后再替换·插入·接末尾·复制 | `App.WriteAI.{init,open,close,run}` |
| `js/40-audio.js` | 语音播放 + 录音状态机 | `App.Audio.{init,start,toggle,micResult,isRecording}` |
| `js/43-prompts.js` | AI 处理方法（提示词库）：prompts.json 读写（v2，note 6 条 + write 6 条内置）、增删改、恢复内置、idea 字段；**导入时按 id 补，同 id 本地优先** | `App.Prompts.{init,list,get,add,update,remove,move,reorder,resetBuiltins,builtins,mergeFrom}` |
| `js/45-share.js` | 分享预览弹窗 + 笔记长图 | `App.Share.{init,note,open}` |
| `js/46-noteai.js` | 单条笔记 AI 处理：选方法 → 流式结果 → 替换/追加/存新笔记/复制；**信息不够时先吐问句 JSON、渲染成问题卡，答完再出结果**（v3.53.0，见「先问后答」）；提示词管理页 +「让 AI 写提示词」 | `App.NoteAI.{init,pick,close,openManage,_ask,_looks,_memo,_ab}` |
| `js/47-article.js` | 链接正文：转发后自动抓网页正文存 `article/<id>.txt`，卡片「📄 正文 N 字」标记 + 预览/重抓/删除；给 AI 处理喂原文 | `App.Article.{init,fetch,text,byUrl,clear,badge,show,close,host}` |
| `js/48-gloss.js` | **概念索引与划线**：gloss.json 读写、按词/别名匹配、给已渲染 DOM 打点（一条正文封顶 3 处）、点划线弹小卡、取消划线；**不调 AI** | `App.Gloss.{init,initUI,list,find,add,drop,prune,mergeFrom,mark,unmark,openCard,closeCard}` |
| `js/49-selact.js` | **选中文字 → 小菜单 → AI 解释**：笔记正文 / 链接正文 / 资讯三页（阅读、列表、信源、推荐）里选字出 chip（提示词取 scope=sel）、流式解释面板、存成「AI 解释」笔记并登记到 Gloss；点 chip 时先清掉系统选区 | `App.SelAct.{init,close,check}` |
| `js/50-ai.js` | AI 连接：配置、面板、网络层（chat / stream / **streamMsgs 多轮**） | `App.AI.{init,open,close,cfg,chat,stream,streamMsgs,errText}` |
| `js/60-insight.js` | AI 洞察：范围、视角、跑报告、历史、引用、洞察长图 | `App.Insight.{init,open,refreshWho}` |
| `js/62-chat.js` | 继续聊：多轮流式；会话按报告 id 存 chats.json，最多 20 份每份 80 条；**导入时按报告 id 补，本地优先** | `App.Chat.{init,open,close,mergeFrom}` |
| `js/64-diff.js` | 改前改后对照（切块 + LCS + 折叠渲染），纯函数 | `App.Diff.{ops,html,stats}` |
| `js/62-manage-scope.js` | AI 管理·定范围：一句话 → 标签/时间/关键词，拼成给 AI 看的带编号清单（纯计算，不碰界面） | `App.ManageScope.{scopeOf,applyScope,localScope,catalog,noteLines,linkText}` |
| `js/63-manage-plan.js` | AI 管理·计划层：提示词（sysRules/tagHint）+ JSON 解析 + 校验（越界/空正文/未知 op 丢弃并计数） | `App.ManagePlan.{CFG,sysRules,tagHint,parseJson,cleanTags,pickType,mapN,check,countOps}` |
| `js/64-manage-apply.js` | AI 管理·执行层：ops → Store.batch（add/edit/del/merge/split/link/tag*）、undo.json 快照与撤销 | `App.ManageApply.{joinNotes,applyOps,snapshot,undoLast}` |
| `js/65-manage.js` | AI 管理·界面与装配：面板、消息渲染、流式对话（含多轮）、计划预览、悬浮球；纯函数全部转接上面三个模块 | `App.Manage.{init,open,openWith,close,undo,send,newChat,...}` |
| `js/67-settle.js` | AI 沉淀：按标签 / AI 推荐两条路，把碎片炼成一篇带双链的「主题页」；每次存或覆盖前留快照；**导入时快照按 id 并集、候选取新的** | `App.Settle.{init,open,close,back,cands,pick,subst,parsePro,runTag,runPro,propose,save,copy,openHist,restore,mergeFrom}` |
| `js/61-feed-data.js` | **资讯的数据层**：预置源/领域/上限等常量、纯函数、feed.json 读写合并裁剪未读、后台任务包合并；不发请求、不碰 DOM | `App.FeedData.{ensure,load,save,onChange,emit,merge,mergeStored,mergeFrom,cap,absorbJob,todayItems,hasPicks,takeHtml,…}` |
| `js/62-feed-pull.js` | **资讯的抓取调度**：拉一个源、B站换中转站、失败重试、并发一批、接 Java 的 `__rssCb/__rssArtCb`；只调 FeedData，不认识界面 | `App.FeedPull.{fetchAll,fetchOne,pull,track,untrack,isFetching}` |
| `js/63-feed-pick.js` | **资讯的今日精选（AI）**：自不自动跑、提示词、解析、领域配额兜底 | `App.FeedPick.{maybePick,runPicks,isPicking,aiReady,_pure}` |
| `js/64-feed-tr.js` | **资讯翻译**：语言判断（中文占比 < 30% 当外语）、标题按 30 条一批发、正文按块发（3.5k 字上限）、解析模型返回的 JSON；**不碰 DOM、不写 feed.json** | `App.FeedTr.{isForeign,estimate,transTitles,transBlocks,isBusy,busyCount}` |
| `js/68-feed.js` | 资讯的**界面与装配**：列表/阅读页/信源/推荐渲染、事件绑定、对外出口；数据/抓取/精选全在 61~63 | `App.Feed.{init,open,closeAll,badge,fetchAll,runPicks,addFeed,mergeFrom,_pure}` |
| `js/70-drawer.js` | 抽屉、标签树、随机看一条 | `App.Drawer.{init,open,close,render,showPeek,reloadMeta}` |
| `js/80-init.js` | 装配：按顺序 init、全局手势、系统回调、启动 | — |

加载顺序就是文件名顺序，`window.App = window.App || {}` 让每个文件都能单独看。

## Java（src/com/xiaoban/memo/）

| 文件 | 管什么 |
|---|---|
| `MainActivity.java` | 生命周期、WebView、分享进来的 Intent、`Bridge`（48 个 `@JavascriptInterface`，**名字不能改**，里面基本都是两三行转发）；1020 → 575 行（v3.44.0 拆出去五块） |
| `WriteQueue.java` | 整本重写的写盘队列：只留最新一份待写内容，单线程落盘，导出/切后台/读之前 `flush()` |
| `ImgReferer.java` | 图片防盗链：带「图片自己域名」的 Referer 取一次，取不到交回 WebView；同域名失败 60 秒内不再试 |
| `ZipPort.java` | 备份导入导出：认自家 memo.jsonl 和 flomo html 两种包；导出前先 flush 写队列；不打包 ai.json |
| `Pickers.java` | 系统 Intent：选图 / 拍照 / 选背景 / 选备份 / 存备份 / 分享长图 / 存相册；`onActivityResult` 分发也在这 |
| `Keyboard.java` | 键盘高度三层兜底：ime insets → 老系统 adjustResize → 新 ROM 不派发时 `probe()` 2.1 秒后退回 |
| `FileStore.java` | 数据目录读写：memo.jsonl / index.md / 各种 json，路径安全（`sub()` 拒 `..` + canonicalPath 前缀校验） |
| `Recorder.java` | 录音状态机，返回 `"audio/xxx.m4a|毫秒"` |
| `HttpKit.java` | post / get / ping / stream（SSE 解析）+ title（抓标题）+ article（抓正文）+ quote / readStream / parseContent |
| `Article.java` | 网页正文抽取：常见容器（公众号 `js_content` / `<article>` / `id=content`…）→ 段落聚合 → 去标签兜底；带 GBK/GB2312 编码判断，上限 3 万字 |
| `Rss.java` | RSS/Atom 抓取与解析（kxml2），B站源特殊处理，日期格式多套兜底 |
| `RssJob.java` | 定时抓取（JobScheduler）：后台抓完写 `feed-job.json`，App 打开时由 `App.Feed` 的 absorbJob 收走 |
| `Widgets.java` | 桌面小组件**唯一绘制层**：`KIND_A/B/C`、拼 RemoteViews、挂点击、`refreshAll` |
| `WidgetProvider.java` | 小组件的入口壳子（`AppWidgetProvider`）+ 三个几行的内部类 `A/B/C`，只转发 onUpdate |
| `WData.java` | 小组件的数据：读 memo.jsonl 拿「最近一条 / 多久以前 / 今天几条」，带 mtime 缓存 |

## 数据文件与备份（v3.25.1 起）

导出 = `MainActivity.exportZip` 里的清单；导入 = `19-port.js` 的 `doImportBan`，**合并而非覆盖**：已有的不盖，缺的补进来。

| 文件 / 目录 | 谁写 | 导出 | 导入时怎么合 |
|---|---|---|---|
| `memo.jsonl` | Store | ✓ | 新条目加进来，已有的 id 跳过 |
| `index.md` | Store | ✓ | 不恢复（下次落盘自动重建） |
| `meta.json` | Store | ✓ | 置顶标签取并集 |
| `profile.json` | Profile | ✓ | 本地是空的才用备份里的 |
| `types.json` | Types | ✓ | 只补本地没有的分类，同名不动 |
| `insights.json` | Insight | ✓ | 视角按 id 并、报告按 ts+视角 去重 |
| `prompts.json` | Prompts | ✓ | 按 id 补，同 id 本地优先（你改过的不盖） |
| `settle.json` | Settle | ✓ | 快照按 id 并集；推荐候选取 ts 新的；budget 不动 |
| `chats.json` | Chat | ✓ | 按报告 id 补，本地优先；仍封顶 20 份 / 每份 80 条 |
| `feed.json` | Feed | ✓ | 源按 id 补，条目按 源\|id 补（已读/收藏保住），精选取 ts 新的；不带 err |
| `draft.json` | Draft | ✓ | 按目标 key 补，本地优先；仍过一遍空/过期/8 份上限 |
| `gloss.json` | Gloss | ✓ | 按概念名并集，本地已有的（改过指向的）不覆盖 |
| `ui.json` | Bg / Theme | ✓ | **不恢复**（已知缺口，见下） |
| `img/` `audio/` | 附件 | ✓ | 只搬新条目引用到的 |
| `bg/` | Bg | ✓ | **不恢复**（已知缺口，见下） |
| `article/` | Article | ✓ | 只搬新条目对应的 `<笔记id>.txt`；缺正文不算缺附件 |
| `ai.json` | AI | ✗ 故意不导 | 里面有 API Key |
| `undo.json` `feed-job.json` `memo.before-import.jsonl` | 临时现场 | ✗ | 换设备带过去没意义 |

**已知缺口**：`ui.json`（主题 / 背景设置）和 `bg/`（背景图）导出了但导入不搬——恢复它们会改掉新设备上的界面设置，要做的话得先定「覆盖还是只在本地为空时补」。这两项登记在 `tests/t-export.js` 的 `NOT_RESTORED` 里。

**合并入口都在各自模块**：`App.Prompts / Draft / Chat / Settle / Feed / Gloss` 各有 `mergeFrom(src)`，规矩（封顶、过期、本地优先）留在模块里，`19-port.js` 的 `mergeVia(mod, file, dir)` 只负责在恢复时按顺序调一遍。模块没加载、备份里没这个文件、合并抛错，都只是这一项不恢复，不影响整次导入。

## 写盘与数据安全（v3.38.0）

一次改动 → `Store.changed()` → `Store.allJson()`（全量快照）→ `XB.rewrite()` → Java 写盘队列 → `FileStore.writeAtomic()`。

- **原子写**：先写 `xxx.tmp`，flush（整本笔记额外 `getFD().sync()`），旧主文件改名 `.bak`，再把 tmp `rename` 成正式文件。写一半被杀不会留下半截文件。
- **只给 memo.jsonl 留 .bak**；其他 json 走原子写但不留备份（草稿 0.6 秒写一次，留备份全是垃圾）。
- **写盘在后台线程**：`XB.rewrite` 只把内容放进「最新待写槽」立刻返回，后来的覆盖前面的（都是全量快照，安全）。`flushWrites()` 等队列清空，`XB.load()`、导出打包、`onPause` 三处会调；JS 侧切后台（`visibilitychange` / `pagehide`）也调 `Store.flush()`。**读文件之前必须 flush，否则读到的是上一版。**
- **写失败要能看见**：Java 写失败 → `postJs(... App.Store._saveFail(...))` → toast + `App.State.saveErr`，5 秒内只提示一次；同步失败也走同一条路。以前是 `catch(e){}` 静默吞掉。
- **坏行留档**：`loadAll` 里解析失败 / 缺 id 的行不再静默丢，原文追加进 `memo.bad.txt`（带时间戳抬头）并 toast。以前这些行会在下一次全量重写时从文件里永久蒸发。
- **自愈**：主文件非空但一条都读不出来时，尝试 `memo.jsonl.bak`；能读出条目就用它重写主文件并提示，读不出来就原样不动（不覆盖）。
- `memo.bad.txt` / `memo.jsonl.bak` **不进导出包**，导入也不认。

## 内存索引（v3.39.0）

`js/09-index.js` 的 `App.Index.create()` 维护四张表：`byId`（id → 笔记）、`tagN`（标签 → 条数）、`tagIds`（标签 → id 集合）、`back`（id → 引用它的 id 集合）。每条笔记的标签和出链另存一份快照，所以「就地改对象字段再 `Store.changed(id)`」也能正确换掉旧值。

- **谁来更新**：只有 `15-store` 的写操作会动它 —— `add / addMany / remove / removeMany / update / pin` 逐条更新；`batch` 不知道批里改了啥，整表重建。
- **对外查询**：`Store.get(id)`（O(1)）、`Store.tagCounts()`、`Store.idsOfTag(t)`、`Store.backlinks(id)`。**别自己再 `S.items.forEach` 数标签、也别每次渲染重新解析双链**（30-list 和 12-tags 已改过来）。
- **变更集**：`emit(ch)` 会带 `{ ids:[改动的id], full:false }`，改动没带 id 时是 `{ ids:null, full:true }`。监听者不关心照样能无参用；阶段 3 的列表增量重画就靠它。
- **兜底自愈**：`Store` 在查询前比对「索引条数 vs `S.items` 条数 + 首条对象」，对不上就整表重建。这是给「有代码绕过 Store 直接改 `S.items`」留的安全网，正常路径上就是一次 O(1) 比较。
- **`index.md` 改成懒生成**：改动只打脏标记，停手 4 秒后写一次；导出前、切后台、`Store.flushIndex(true)` 时强制写。启动不再每次写一遍。
- **双链正则**：正版在 `App.Index.RE`，`27-link` 引用它，别在别处再写一份。

### 搜索索引（v3.42.0）

多两张表：`hay`（id → 小写正文，`text + 空格 + tags + 空格 + links`，跟以前 match 拼的完全一样）、`big`（相邻两字 → id 集合，`bigN` 记条数用来挑最短的候选）。

- **只给候选，不下结论**：`Store.searchCand(q)` 返回「真命中的超集」或 `null`（这查询不适合走索引）。最终仍由 `30-list` 的 `match()` 精确过一遍，所以**永远不会多也不会漏**。
- 返回 `null` 的三种情况：空查询、含 `#标签` 的词（标签规则只在 tags 里匹配）、有单字词（没建单字索引，全量扫一个字也就几毫秒）。
- 多词是 **AND**（跟老逻辑一致）：每个词各自求候选再取交集；一个词取前 6 个 bigram 就够把候选压小。
- 索引在 `gram` 里**跳过空格两边的字对**——查询词按空白切过，跨空格的 bigram 永远用不上。
- 维护点跟另外四张表完全一样：`add/drop` 里一起做，`batch` 整表重建，`ensureIndex` 自愈时一起重置。`Store.hay(id)` 给列表复用这份缓存，省掉每次按键对几千条正文重新拼串 + `toLowerCase`（手机上的 GC 抖动主要来自这里）。
- 已知取舍：**改一条笔记要重切它全部 bigram**（O(正文长度)），删除也是。几千条量级下都在 1ms 内。
- 基准：`node tests/bench-search.js 3000`（10000）。3000 条每键 0.82ms（老做法 1.32ms），10000 条 2.95ms（老 5.09ms）；`tests/t-search.js` 23 条做「候选 ⊇ 真命中 / 复核后与全量逐条一致」对拍。

## 列表渲染（v3.40.0）

- `render()` 整表：换筛选 / 搜索 / 批量变动 / 首次。`patch(ids)` 单条：改一条笔记只重建那一张卡，其余 DOM 不动、滚动位置不动。
- 走哪条由 `emit` 的 `{ids, full}` 决定：`80-init` 里 `App.List.onStoreChange(ch)`，没有 ids 或 `full` 就整表。
- patch 的顺序：摘掉不再显示的 → 重建改过的 → 按新排序摆位置（新笔记、置顶在这里插队）→ 绑事件、量折叠、恢复锚点。
- 决策抽成纯函数 `App.List._pure.planPatch(prevIds, nextIds, changed)`，`tests/t-patch.js` 直接打它。
- **滚动锚点**：`document.elementFromPoint` 找「屏幕最上面那张卡 + 相对偏移」，patch 完摆回去，改一条不再跳回顶部。
- **折叠高度进了 CSS**：`.card .text.fold{max-height:156px}`（6 行 × 26px），JS 的 `FOLD_CAP` 必须跟它一致（`t-fold.js` 会查）。判断要不要露「展开」时**先把所有 `scrollHeight` 读完再写样式**——写一个读一个就是几千次强制布局。
- 假 DOM（测试环境）里 patch 会自己退回 `render()`，不会炸。
- **搜索**：输入框 `oninput` 停 150ms 才算（中文输入法会连喷 input）；`q` 变了先 `recalcCand()` 拿倒排候选，`match()` 第一行就是 `cand[id]` 剪枝，别的条件照旧。数据一变（`onStoreChange`）先重算候选再画，否则改完笔记搜索结果是旧的。

## 虚拟列表（v3.41.0）

列表只画屏幕附近那几条，上下各一个 `.vspace` 占位块撑住总高度，滚动条长度还是对的。

- 高度：`sizes[id]` 记量到的真高，没量过的按 `EST = 176` 估；`prefix()` 前缀和给二分定位用，`markPre()` 打脏。
- 窗口：`rangeCalc(prefix, scrollTop, 视口高, OVER = 700, 条数)` → `{from, to}`。上下多画 700px，滚动时不至于露白。
- 滚动：`onListScroll` 已经 rAF 节流，rAF 里调 `vMaybeRender()`，**窗口没变就什么都不做**。
- 画完立刻量一遍 `offsetHeight` 回填 `sizes`，高度变了就补占位块再按锚点校正滚动。
- **展开状态记在 `openSet` 里**（v3.41.1）：卡片 HTML 按它决定 `open` 还是 `fold`，所以滚动换窗口、别处点击引起的重画之后，展开着的还是展开着。收起时 `delete openSet[id]`，`collapseAll` 清空；笔记被删时在 `render()` 里顺手清。
- 展开/收起会改卡片高度：`remeasure(id, card)` + `vFixSpacers()`。
- `patch(ids)` 在虚拟模式下直接等价于 `render()`——反正只画十几张，比逐张补还便宜。
- `focus(id)`（从洞察跳转）先按前缀和设 `scrollTop` 再 `vRender()`。
- **退路**：`App.List.mode('full')` 一键回到整表渲染（阶段 3 的行为）；`App.List.reflow()` 清空高度缓存重画（以后改字号/尺度时用）。
- `tests/t-virtual.js` 35 条：前缀和、二分、窗口范围（顶部/中间/末尾/空库/滚过头/超高卡片）、窗口条数不会随总数膨胀、切模式不炸。

## 对话面板（22-chatui，v3.48.0）

悬浮球点开就是它：**只回答，不动笔记**。数据在 `21-dialog`，网络走 `App.AI.streamMsgs`，落回笔记走 `App.Store`。

- **入口**：`65-manage` 的 `openFab()` —— 优先 `App.ChatUI.open()`，它不在才退回原来的 AI 管理。
- **悬浮球在资讯阅读页也留着**（v3.48.1）：`#fab` 的 z-index 提到 **80**（原来 24，被 `.fv` 面板 76 整个盖住），`syncFab()` 对 `feedread` 开例外。别处的面板照样藏球星。
- **两个面板长得一模一样**：气泡用 `.mgm/.mbb`、输入条用 `.mgbar/.mgrow`，别再各写一套。
- **顶栏统一成 `.aitop.tktop`**（v3.51.0）：左边 `问 / 改笔记` 两个 chip，右边三个固定宽度图标（历史 / 新对话 / 关掉），**没有大标题**。以前是「标题 + chips + 历史 + ＋ + 关掉」五样挤一行，中文没 `nowrap` 就被压成竖排（历/史、关/掉），chip 截成「改…」。规矩：顶栏只放固定宽度的东西，文字按钮一律换图标（`.icbtn` 38px，SVG 18px）。
- **两页底部都有一行 `.mghint`**（对话页「只回答，不动你的笔记。」/ 管理页「AI 只出计划…」），高度一致，来回切不跳。
- 顶部两个 chip 都能互相切：`#tkSeg`（对话→改笔记）和 `#mgSeg`（改笔记→对话）。
- **上下文自动带**：在资讯阅读页打开就带这篇（`App.Feed.reading()` 给 id/标题/摘要），点 × 才去掉。去掉后再问，就是纯聊天会话。
- **会话跟着上下文走**：同一篇文章/同一条笔记以前聊过的，接着上次继续；没有就新建。换上下文 = 换会话。
- **顶部「改笔记」chip** 不是第二套界面：点它关掉自己、叫出 65 的面板。两边是同一个对话壳的不同用途。
- **回答下面三个动作**：存成笔记（新建一条）/ 接进这条（只在笔记上下文里有，追加到那条末尾）/ 复制。
- **系统提示词**在 `SYS` 里，强调「直接答、能短就短、不编、不动笔记」。
- 面板 id 是 `#talkview`（`#chatview` 是 62-chat 的「继续聊」，别混）。
- **层叠顺序只在 app.css 里定，JS 不许再写内联 `z-index`**（v3.48.4，踩过两次）：
  - `#talkview,#mgview,#typeedit,#naiview,#artview,#selview` = 78，`#pmview` = 79，`#pmedit` = 80，其余全屏页 76。
  - **v3.48.3 白修的原因**：CSS 写了 78，但 `10-core` 的 `showPanel()` 里有句写死的 `e.style.zIndex='76'`，**内联优先级高于样式表**，78 一次没生效。表现：资讯阅读页点悬浮球 → 面板其实开着、输入框也 focus 了（键盘弹起来），却被 `#feedread`(76) 按 DOM 顺序盖住，看着像「点了没反应」。
  - 现在 `showPanel` 只做 `e.style.zIndex=''`，各模块也不再自己设内联；加新面板要在上面这条规则里登记层级。
  - `t-back` 原来取「CSS 里第一次出现的 z-index」，组规则 76 先把 id 占位、特例永远读不到 → 假绿；已改成取最后一条，并加了「talkview/mgview 必须高于资讯页 + showPanel 不许写死 z-index」的断言。
  - 返回键：talkview 按 78 排在 `pmview`(79)/`pmedit`(80) 之后、`naiview`(78) 之前。
- **悬浮球**：资讯页保留球（`#fab` z 80），但 talkview/mgview 一压上来 `syncFab()` 就把它藏掉。
- **长按卡片 → 「问这条」**（v3.49.0）：`32-note-actions` 菜单里在「AI 处理」下面，`App.ChatUI.open({ctx:{k:'note',id,t}})`，标题取正文前 20 字；回答上多一个「接进这条」。
- **以前的对话**（v3.50.0）：面板顶部「历史」→ `#tkHist` 从底部滑上半屏（`max-height:72%`，`tkUp/tkDown` 动画）。**它就在 `#talkview` 里面，不新开全屏页**——新开就得再排一次 z-index，12-07 已经栽过一次。
  - **就地弹**（v3.52.0）：`histOpen()` 看 `App.isOpen('mgview')`，把 `#tkHist` 这个节点 `appendChild` 到当前那个面板末尾再显示——所以在「改笔记」点历史不会把人切到「问」。事件是委托在 `#tkHist` 内部列表上的，搬节点不丢。**别用「切到 talkview 再开」那套**（v3.50 就是这么写的，他当场指出来）。
  - 从「改笔记」点开某条会话 → `openDlg` 里先 `App.Manage.close()` 再开 talkview，别让改笔记压在下面；`closePanel()` 顺手 `histClose()`。
  - 每行：标题（`d.t`）/ 上下文标签 · 时间（`ago()`：刚刚 / N 分钟前 / 今天 HH:mm / 昨天 / M-D）· 条数；当前会话 `.on` 高亮。
  - 点行 → `openDlg(id)` 换 `cur`/`ctx` 再 `paint()`（**不自动聚焦输入框**）；`···` → 行内展开「改名（App.ask）/ 删掉（点两下才真删）」；`＋ 新对话` 先收 sheet 再建。
  - 删掉的正好是当前会话时：切到列表第一个，没有就新建一个。
  - 返回键：`tkHist` 有 `on` 就先收它，在 `talkview` 之前判（80-init）。
  - 测试 `tests/t-chatui.js` 20 条（渲染 / 空库 / 高亮 / openDlg 切上下文 / 不存在的 id 不动当前）。

## 通用对话（21-dialog，v3.47.0 起）

给「AI 一直在场」打的地基。**一个会话 = 场景 + 上下文引用 + 一列消息**，存 `dialogs.json`。

- 上限：40 个会话、每个 200 条消息、上下文正文最多喂 12000 字。
- `App.Dialog` 出口：`list / get / create / add / setTitle / del / clear / mergeFrom / ctxLabel / ctxBlock / titleOf`。
- **只存「指向谁」，不存正文**：`ctx = {k:'note'|'feed'|'text', id, t}`。正文在发送时由调用方现取，用 `ctxBlock(ctx, 正文)` 拼成提示词。
- 标题自动取第一条用户消息（18 字，超了加省略号）；只有空格的消息和标题都不收。
- `get()` 给的是深拷贝，外面改了不影响存储。
- **跟 `62-chat.js` 分开**：那个是「洞察报告之后接着聊」，上下文绑死 reportId、存 `chats.json`。硬合会把洞察那条链路拖下水。等以后真有合并需求再说。
- 导出带 `dialogs.json`（`ZipPort` + `t-export` 的 `MUST_FILE`），导入走 `mergeVia(App.Dialog, ...)`，本地优先、同 id 不覆盖、空壳会话不要。
- 测试 `tests/t-dialog.js` 47 条。

## 链接外跳与默认分类（v3.46.0）

- **正文里的链接一律走全局委托**：`80-init` 里有个 capture 阶段的 document click，`a[data-u]`（`linkify` 生成的）和 `a[href]` 只要是 http/https，就 `XB.openUrl(u)` 交给系统浏览器。知乎、小红书这类抓不到正文的，至少能去看原文。**别再在卡片或阅读页各写一份**（30-list 原来那段「复制链接」已经删了，两处会打架）。
- Java 的 `openUrl` 早就有（会校验 scheme），**加之前先 grep**——v3.46.0 重复加了一次，直接编译失败。
- **新笔记跟当前分类**：`35-composer` 的 `seedType()` 读 `App.List.curType()`，正按「摘录」筛就落摘录，筛「全部」才用 `App.Types.def()`；显式传 `opt.type` 的优先。丢弃草稿也回这个分类。
- **抽屉每次拉开都回顶部**：`openDrawer()` 里把 `.dscroll` 的 `scrollTop` 归零。

## 桌面小组件（v3.16.0 起是表情版）

三个样式，各一个 receiver（1×1 的两个尺寸完全一样，只能靠类区分）：

| kind | 尺寸 | 布局 | provider |
|---|---|---|---|
| `KIND_A` | 1×1 | `res/layout/widget_a.xml`（整块一张方图） | `WidgetProvider$A` |
| `KIND_B` | 1×1 + 右上角「2 小时前」 | `widget_b.xml` | `WidgetProvider$B` |
| `KIND_C` | 2×1 | `widget_c.xml`（整块一张横版图） | `WidgetProvider$C` |

分工：`WidgetProvider`（入口壳）→ `Widgets`（挑哪张图、挂点击）→ `WData`（心情 + 时间）。

**表情图是脚本生成的**，别手改图：`python3 tools/gen_widget_faces.py` 按 `MOODS` 表出 12 张（6 心情 × 方/宽）webp 到 `res/drawable-nodpi/`。

角色直接用航航的表情包（`/workspace/stickers/pics5`，300px 真人版），做法是「渐变背景 + 圆角照片卡 + 一句文案」——**不做抠图**：这些是白底照片，flood fill 会把发丝和浅色衣服一起吃掉；做成圆角小相片反而更像贴纸摆件。照片里的表情包本身不能带字（"委屈巴巴"那种会把字也印上去），所以 `MOODS` 里用的是无字版（委屈 / 真棒 / 困了）。

体积：存 webp（quality 88）而不是 png，2.4M → 280K，整个 APK 495K。

心情由 `WData.mood()` 决定，优先级：3 天没写（away）＞ 今天 ≥3 条（busy）＞ 时段（morning 6-11 / day 11-18 / evening 18-22 / night 22-6）。文案烧在图上，所以换文案要改脚本重出图。

点击链路：`Widgets.tap()` 发 `MainActivity` + extra `xbWidget=1` → `handleIntent` 置 `widgetHit` → JS `checkWidget()` 读 `XB.widgetHit()`（读一次就清）→ `goHome()` 收掉抽屉和所有 `.fv` 面板 → `App.Composer.open(null)`；编辑器正开着或正在录音就不打断。

刷新链路：`App.Store.onChange` → `touchWidgets()`（800ms 防抖）→ `XB.refreshWidgets()` → `Widgets.refreshAll` 只刷有实例的那几种；另外 info 里 `updatePeriodMillis=1800000` 让心情/时间跟着变（`WData` 有文件缓存，不会反复读盘）。

加第四个样式：`KIND_*` 加一个 + `layoutOf`/`build` 各加一个分支 + `WidgetProvider` 加个内部类 + manifest 注册 + `res/xml/*_info.xml`。改完跑 `tests/t-widget.js`（检查 layout id、receiver 名、extra 名前后端一致）。

## 加一个新功能的正确姿势

1. 新界面元素加进 `index.html`，样式加进 `app.css` 对应小节。
2. 新建 `js/XX-xxx.js`，开头 `(function(App){ 'use strict'; var S = App.State; ... })(window.App = window.App || {});`
3. 公开接口挂 `App.Xxx = {...}`，事件在自己的 `init()` 里绑。
4. `index.html` 里按顺序加一行 `<script>`，`80-init.js` 的 `boot()` 里加 `App.Xxx.init()`。
5. 要存数据：加字段到 `memo.jsonl` 或单独的 json，走 `Store.writeJson`；**新 json/目录要在 `MainActivity.exportZip` 登记，并给模块加 `mergeFrom`（或写进 `t-export.js` 的 `NOT_RESTORED`）**。

## 动效（v3.29.0 起，v3.30.0 补退场）

全 app 只用一条缓动、三个时长，定义在 `app.css` 的 `:root`：`--ease`、`--dur1`（按压、微交互）、`--dur2`（抽屉、底部弹层、toast）、`--dur3`（全屏面板进场）。写新样式别再写死秒数和 `cubic-bezier`。

- **全屏面板进出场**（v3.30.0 补的退场）：`showPanel` 先挂一下 `pn-in`（起点：右侧 26px + 透明）再撤掉、`hidePanel` 挂上 `pn-out`，260ms 后才 `display:none`；长什么样在 `app.css` 的 `.fv / .fv.pn-in / .fv.pn-out`。新面板只要 `class="fv"` 就有动画。系统开了「减少动态效果」时不播、直接关。
- **判断面板开没开一律用 `App.isOpen(id)`，别再读 `style.display === 'flex'`**：退场期间 `display` 还是 `flex`，只有 `isOpen` 知道它已经在关了。`tests/t-panel.js` 有静态检查盯着这条（10-core 以外的模块再出现那句就红）。
  - 退场途中再 `hidePanel` 会被忽略（不然返回键连按会把同一层重复关一遍）；退场途中 `showPanel` 是撤掉退场滑回来，不重播进场。
  - `goHome()` 要一次全收、不播动画，用 `App.closePanelNow(el)`。
- **按压反馈**：`app.css` 顶部「按压反馈」一段，卡片 `scale(.985)`、行和按钮 `scale(.965)`。拖动排序的 transform 走内联样式，优先级更高，不受影响。

## 尺度（v3.31.0 起）

写样式按这套来，别再随手取数：

- **圆角** 4 档 + 胶囊：`--r1` 6（标签、小徽标、代码）/ `--r2` 10（输入框、缩略图、小按钮）/ `--r3` 14（卡片、列表行）/ `--r4` 20（弹层、弹出框）/ `--rpill` 999（chip、开关、底栏、toast）。圆形用 `50%`。
- **字号** 6 档：`--fs1` 11 / `--fs2` 12 / `--fs3` 13 / `--fs4` 15（正文）/ `--fs5` 17 / `--fs6` 20。半像素字号一个不留（3 倍屏上发虚）。例外只有录音计时 `#rtime` 26px 这种展示字号。
- **间距**：不换变量，数值直接落在 4/8/12/16/20/24… 网格上（就近取整，等距取大）；1~3px 的微调和负 margin 不动。主列表那几处（卡片内边距 12/16、卡片间距 12、标签内边距 4/8、图片上距 12）是照预览稿定的。
- **阴影** 3 档：`--sh1` 贴地（卡片、拖动中的行）/ `--sh2` 浮起、`--sh2u` 向上浮起（弹出菜单、底部弹层）/ `--sh3` 强调（悬浮球）。`0 0 0 Npx` 那种是选中圈不是阴影，别换。
- 卡片阴影走 `--cardshadow`：曜石黑默认 `--sh1`，其他主题自己定义（奶油纸已有一套）。换主题只换颜色变量，尺度和动效不动。
- **控件尺寸**（v3.42.1）：`--h-ctl` 38（底栏工具键 / 发送键 / 视图小键）、`--h-mini` 34（搜索键 / 分类胶囊）、`--h-in` 40（输入行 / 弹层按钮 / 抽屉行）。**只有被两三处复用的尺寸才提变量**，一次性的（某个图的 84px、某条线的 1px）直接写数字，别为了整齐硬造名字。
- **规矩有闸守着**：`tests/t-scale.js` 直接扫 app.css —— 圆角/字号/阴影必须是变量（字号允许 `em` 相对值），间距的 px 必须是 4 的倍数或登记过的微调值 {1,2,3,6,7,10,14}，控件高度 34/38/40 必须用 `--h-*`。想破例就去那个文件里登记，并且写清为什么。
- **为什么不把 1159 处 px 全换掉**（2026-12-07 审过）：padding/gap/margin 里 98% 已经落网格，剩下 52 处是刻意的 1~7px 微调（行内代码胶囊、1px 描边补偿、划词小条的 7px 行高）；1px 描边天然就是 1px。**全换 `var()` 只会让 CSS 更难读**——所以选择「保持数字 + 加闸防增长」，而不是「全部变量化」。

### 显示大小（v3.43.0）

设置 → 外观 → 显示大小：**小 / 标准 / 大**三档，只改 app.css 的 `--fx` 一个系数（.92 / 1 / 1.14）。

- 跟着缩放：字号 `--fs1..6`、控件高度 `--h-*`、正文行高 26px、折叠限高 156px、卡片 / 设置行 / 抽屉行 / 编辑器底栏的内边距。圆角和图标不动。
- **标准档不挂 `data-fs` 属性**，和加这个功能之前完全一样；`html[data-fs="s"|"l"]` 只是覆盖 `--fx`。
- 改档后必须 `App.List.reflow()` 一次——卡片高度全变了，虚拟列表的量高缓存得清掉。
- 折叠判断不能用常量：`30-list` 的 `foldCap()` = `156 × App.Theme.fx()`，要和 CSS 的 `calc(156px * var(--fx))` 对上（`t-fold` 会查）。
- 存 `ui.json` 的 `fs` 字段；跟机型无关，换手机、给别人用都生效。
- 代码：档位表在 `19-theme.js`（`FS`、`setFs`、`fx()`），三个 chip 在设置页 `#stFsSeg`（`.fsseg b.on`）。`tests/t-fs.js` 25 条。

## 精致层（v3.32.0）

- **发丝描边**：卡片、标签、chip、「正文 N 字」胶囊、底栏、搜索按钮都是 1px `rgba(var(--hl-rgb),.06~.08)`（标签用自己颜色的 .24）。别再拿 `transparent` 或实色 `--line` 当描边。
- **顶部微光**：卡片和底栏的 `background` 是「一道淡白渐变 + 底色」，不是纯色；曜石黑顶上还有一圈很淡的粉光（`#app::after`，只有 `data-theme="dark"` 挂）。
- **图标**：统一 24 网格、线宽 1.6、圆头圆角；内联用的小图标放 `App.IC`（现在只有 `doc`），别在模块里各写各的。例外：编辑器分类 chip 那个 11px 的小箭头线宽 2.2（1.6 在那个尺寸会看不见）。
- 搜索是图标按钮（`#searchBtn`），不是文字；悬浮球是同色系粉渐变（`--acc2 → --acc3`）+ 内圈高光 + `--sh3`。

## 主题与颜色（v3.33.0 清完写死颜色）

- 四套主题（曜石黑 / 暖夜纸 / 奶油纸 / 雾面玻璃）只在 `app.css` 顶部的 `:root` 和 `html[data-theme="x"]` 里定义颜色；**主题块之外不许写死颜色**。
- 按角色挑变量：遮罩 `rgba(var(--sh-rgb),α)`、浮钮 `rgba(var(--card2-rgb),α)`、开关钮 `--knob`、强调底上的字和勾 `--ink`、提示小字 `--faint` / `--txt3`；半透明色一律 `rgba(var(--x-rgb),α)`。加新颜色先在四套主题里各给一个值。
- 有意保留的写死颜色只有两处：长图导出的两套调色板（`45-share.js` 的 `PAL`、`60-insight.js` 的 `INS_THEMES`，是图片自己的深/浅配色）；玻璃主题那三团光（`#app::before`）。
- `app.css` 里 `.ckl/.ckn/.ckb/.ckgo/.ckh` 是删掉 AI 体检后留下的死样式，没模块在用，下次清理时一起删。
- **有背景图时的磨砂名单必须覆盖所有 `.fv` 全屏面板**（v3.52.1）：`html.bg-blur …` 那条规则漏了 `#talkview`（v3.48 新加的面板没登记），结果「改笔记能隐约看到背景、问 AI 是实色」——他自己发现的。`t-panel.js` 现在拿 index.html 的 `.fv` id 和 CSS 名单做差集，不为空就红；历史浮层 `#tkHist .tkbox` 也单独做了磨砂。

## 构建 / 装机

```
KS_PASS=$(grep -o 'KS_PASS=.*' /workspace/keys/signing.kspass | cut -d= -f2-) \
  bash /workspace/tools/build_apk.sh /workspace/memo-android -o /workspace/memo-android/xiaoban-memo.apk
# 装机：upload 到 Termux 再 sh ~/install_apk.sh ~/uploads/xiaoban-memo.apk
```

## 测试（/workspace/tests，55 组）

```
for f in /workspace/tests/t-*.js; do node "$f" || echo "✗ $f"; done
```

2026-12-07 补的六块（之前完全没测试）：

- `t-noteai.js`（46 条）——单条 AI 处理的提示词：笔记头信息、正文和链接正文的截断（20000 / 8000）、处理方法拼在最后、替换/追加/存新笔记怎么落地、模型爱套的代码块和「提示词：」要剥掉、三种 scope 的生成器。
- `t-aiconf.js`（43 条）——九家预设、新配置默认值（8192 / low）、chat 地址怎么推成 models 地址、HTTP 状态和 JSON 错误体翻成人话、**不同服务商的思考参数写法不同**（硅基流动 `enable_thinking+thinking_budget`，其余 `reasoning_effort`）。
- `t-audio.js`（36 条）——录音状态机：没权限先要、权限回来才开始、暂停/继续计时、太短不落地、确认才存成笔记、丢弃删文件、录着时再点开始不会开第二段。
- `t-drawer-tag.js`（17 条）——标签树：父级连子级数条数、重命名时子级跟着改、置顶和展开记录一起改、撞名合并去重、空名字/原地改名不动数据。
- `t-boot.js`（21 条）——`bareUrl`（纯链接才抓标题，带话就不算）**顺手修了个真 bug：链接后面跟中文句号会让 URL 带脏字符、抓标题失败**，现在会剥掉尾部标点。
- `t-share.js`（39 条）——长图两套调色板：字段必须齐、颜色格式、明暗方向不能反、斑马带 alpha。

资讯拆成四块之后：
- `t-feed.js`（70 条）——合并去重、上限、未读、精选解析、存笔记文本、时间文案。
- `t-feed-split.js`（73 条）——分层守门：61 不许碰 DOM/发请求、62 不许直接读写 feed.json、63 不许碰 DOM，`App.Feed` 出口和 `_pure` 一个不少，index.html 加载顺序对。

跟备份有关的三个：
- `t-export.js`（70 条）——导出清单守门：该带的都在、`ai.json` 不在、代码里在用的数据文件都有明确归属、导出包里的东西导入侧必须认。
- `t-import-merge.js`（44 条）——五个模块 `mergeFrom` 的规矩：本地优先、脏数据跳过、封顶和过期照旧生效。
- `t-gloss.js`（20 条）——概念索引：名字清洗、长度门槛、重复记只更新指向、别名反查、孤儿 prune、导入并集。
- `t-port.js`（77 条）——解析与合并，含整包恢复的端到端 + 幂等。

先问后答（2026-12-12）：
- `t-ask.js`（52 条）——问句 JSON 的解析与清洗（代码块、前后废话、题数/选项上限、空 ask）、流式时的形状猜测、`【可记住】` 的剥离、第二轮问答的拼装、profile 的 facts（去重 / 上限 / 进提示词）。

`MEMO_ROOT=副本目录 node tests/t-export.js` 可以拿测试副本做反向验证，不碰正式文件。

重构前快照：`/workspace/backup/memo-android-preparefactor-20261129-1949.tar.gz`

## 选中解释 + 概念划线（48-gloss / 49-selact，v3.34–3.36）

原话：「选中概念、句子、段落 → 小菜单用定制提示词解释 → 解释可存新笔记 → 解释过的概念再出现划线，点开看上次的解释」。

**两块分工，不要糊在一起**：
- `48-gloss` 只管「哪些词解释过、解释存在哪条笔记里」，以及把已经渲染好的 DOM 打上 `.gl` 点。不调 AI、不碰 memo.jsonl。
- `49-selact` 只管选区 → 小菜单 → 解释面板 → 存笔记。存完调 `Gloss.add()` 登记，剩下交给 48 去划。

**数据**：`gloss.json = {v:1, list:[{t, a:[别名], id:解释笔记id, ts, src}]}`。解释正文本身不在这里，就在那条 `type=AI 解释` 的笔记里；`id` 指丢了 `prune()` 会懒清理。

**划线规则**：只标已存解释的概念（用户定的）；名字和别名一起标；长的先匹配（先试「上下文窗口」再试「窗口」）；一条正文封顶 3 处；跳过 `a/code/pre/textarea` 和已经有 `.gl` 的节点。列表、链接正文、资讯正文、笔记详情四处渲染完都调一次 `App.Gloss.mark(el)`。

**存成笔记**：`type` 第一次用时自动建「AI 解释」分类，`tags=['概念']`，正文是 `**词** + 解释 + 来源双链`。分类改了名不会炸，只是下次找不到就落回默认分类（不值当为它加一套 id 映射）。

### 踩过的三个坑（别再踩）

1. **正文必须自己开 `user-select:text`**。`html,body` 是 `none`，`.card .text` / `.frbody` / `#artBody` 原来都没恢复 —— 长按根本选不出字，`getSelection()` 永远空。加在样式里，不要靠 JS。
2. **卡片长按会抢事件**。`bindCard` 的 480ms 定时器在选区建立之前就弹卡片菜单。所以起点落在 `.note-md` 里时直接不启动长按、短按也不弹菜单（要菜单点 `···`）；不这么分，选中解释和长按菜单永远打架。
3. **系统那套选区要自己收**。点「解释 / 复制 / 管理」时如果不清 `getSelection()`，原生手柄和「复制·全选·网页搜索」工具条会一直浮在解释面板上面（截图里就是压在正文上）。`clearSel()` 在三个动作入口各调一次。
4. **浮层要压在全屏面板之上**。`#glmenu` / `#glpop` 原来写 60~62，在笔记列表能用（卡片是普通文档流），一进资讯阅读页就被面板（76）整个盖住 —— 现象是「选区在、系统工具条在、我们的条不见了」。现在都是 85；86 是 `#fsave`、88 分享图、90 askbox。
5. **document 上同层的监听，`stopPropagation` 拦不住**。点划线时「打开浮卡」和「点别处收起」都在 document 捕获阶段，前一个必须用 `stopImmediatePropagation()`，否则浮卡刚 `display:block` 就被自己关掉（现象是「点了没反应」，日志里却看到 block）。

## AI 沉淀（67-settle，v3.22.0）

把「一堆碎片」变成「一篇主题页」，让 flomo 式的随手记能长出结构。

两条入口（同一个生成器）：
1. **标签骨架**：候选 = 所有出现过的标签路径（含父级），条数 < 4 的不列；已经有主题页的排后面。
   点一行 → 拿这个标签下（含子标签）的笔记去炼。
2. **AI 推荐**：通读全库，让模型找出「反复出现但还没整理」的东西，输出
   `[{name, why, n:[编号]}]`。结果存 `settle.json`，下次打开还在，不用每次重扫。

生成的硬规矩：**AI 只写 `[n]` 编号，真 id 由本地 `subst()` 换成 `[[短标题|id]]`**。
绝不让模型自己拼 id（它一定会编）。编号越界原样保留，方便一眼看出模型写错。
产物是普通笔记（`type=主题页`），所以 29-rel 的「◇ 引用 N 条」和详情页关联区直接能用。

数据 `settle.json = {v, budget, propose:{ts,items:[{name,why,ids}]}, snaps:[...]}`：
- `budget` 默认 24000 字，超出按时间倒序截断（`pick()` 返回 `cut` 条数，界面显示「还有 N 条没进来」）
- 每次存 / 覆盖前 `snap()` 一份旧正文，最多 20 份；「旧版」面板可以恢复（原笔记没了就存成新的）

界面：`#stlv`（选主题，标签 / AI 推荐两个 tab）、`#stres`（流式生成 + 三个动作）、`#sthist`（旧版）。
抽屉入口 `data-act="stl"`；返回键走 `App.Settle.back()`。

测试 `tests/t-settle.js`（39 条）：候选计数（排除主题页、含子级）、预算截断、`[n]` 替换与越界、
推荐 JSON 容错、tidy 围栏、存与覆盖的快照。

## 先问后答（46-noteai + 16-profile，v3.53.0）

背景：解梦这类处理，一条笔记本身信息不够（梦里的人是谁、最近在忙什么），模型只会给泛泛的解读。

三层，缺一层都别扭：
1. **档案**（问一次，长期用）：`profile.json` 的 `facts[]`，一行一句事实，最多 40 条、每条 80 字；「我的资料」面板能加能删。
   `App.Profile.brief()` 拼成【关于用户】短段，46-noteai 和 22-chatui 的系统提示词都带；`forPrompt()` 是给洞察 / AI 管理的长版（多了称呼规则）。
2. **追问**（这次问几轮）：
   - 系统提示词里写死协议：信息不够时**只输出** `{"ask":[{"q":"…","opt":["…"]}]}`，最多 3 题、每题 ≤4 选项、每题留一个能脱身的选项。
   - 流式时 `looksLikeAsk()` 先别画（开头是 `{` 且短于 600 字），`done` 里 `parseAsk()` 认出问句就渲染成问题卡（`#naiQ`），底部两组按钮靠 `#naiview.asking` 切换。
   - 答完 / 点「直接解读」：`streamMsgs` 发第二轮，messages = system + 原 user + assistant(那段 JSON) + user(【我补充的信息】)；**「可记住」只在第二轮要求**。
3. **回流**（问过不白问）：第二轮结果末尾的 `【可记住】` 由 `splitMemo()` 剥出来，渲染成勾选条（`#naiMemo`，默认一个都不勾），点「记住勾上的」写进 `profile.facts`。

别踩的坑：
- 追问 JSON 也走流式，不额外开一次请求——信息够的时候零成本，不白等。
- `parseAsk` 要宽松（代码块、前后有废话都能抠），`looksLikeAsk` 要保守（只认开头，别把正文藏了）。
- 第二轮什么都没答时 `askBlock()` 要明确写「别再问了」，否则模型原地再问一遍。
- 「可记住」不许进正文：`finish()` 用 `splitMemo().text`，`cur.out` 也用它，替换 / 追加不会把那段写进笔记。

### 方法级开关：先问两句（v3.53.1）

光靠系统提示词里的软规则会被方法自己的提示词压过去（他的「解梦」写着「信息不足处明确说明原文未提及」，模型就只标注、不提问）。
所以 `prompts.json` 的每条方法多一个 `ask` 字段：

- `auto`（默认）：软规则，「信息不够才问」；
- `on`：**一定先问**——第一轮换上 `ASK_ON_RULE`，只让模型输出 `{"ask":[...]}`，不给正文、不复述要求；第二轮才出结果；
- `off`：完全不带追问协议。

界面上是方法编辑页的一行三态 chip（自动 / 一定先问 / 不问），`#pemAsk`。
`sys(mode)` 按模式拼系统提示词；第二轮和「直接解读」一律用 `sys('off')`，免得它问第二次。
设成 `on` 而模型仍然直接答了，会 toast 一句「这次它没先问，直接出结果了」，不假装成功。
