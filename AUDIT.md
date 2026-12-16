# BanNote 结构检查（2026-11-30）

对象：`/workspace/memo-android`（BanNote v2.8.6）
问题：功能代码是不是都挤在一起？符不符合「高内聚、低耦合」？

复现命令（数字都来自下面这些）：

```
wc -l src/com/xiaoban/memo/MainActivity.java assets/index.html
grep -n "^\s*//\s*[-=]\{3,\}" assets/index.html
grep -n "^  var \|^  let " assets/index.html
grep -c "XB\.save(\|XB\.rewrite(\|syncIndex()\|render();" assets/index.html
grep -n "shareKind" assets/index.html
grep -c "@JavascriptInterface" src/com/xiaoban/memo/MainActivity.java
```

## 1. 体量分布

| 部分 | 行号 | 行数 |
|---|---|---|
| CSS | 7–315 | 309 |
| HTML（全部面板 + 主列表 + 抽屉） | 316–566 | 251 |
| JS（**一个 IIFE，无模块**） | 567–2659 | **2093** |
| MainActivity.java | — | 807（Bridge 桥 122–497 = 376 行 / 27 个 `@JavascriptInterface`；MainActivity 私有方法 499–807 = 309 行） |

JS 内部按注释分 13 节，114 个顶层函数共 1847 行，剩下 ~246 行是绑定/手势/启动胶水。

| 区块 | 行号 | 规模 |
|---|---|---|
| 工具/标签/数据 | 582–683 | 10+4+5 函数 |
| 渲染（主列表） | 684–860 | 177 行 |
| 语音（播放 + 录音） | 861–1029 | 169 行 / 12 函数 |
| 分享成长图 | 1030–1195 | 166 行 |
| 收起/看图/菜单 | 1196–1265 | 70 行 |
| 编辑 | 1266–1404 | 156 行 / 8 函数 |
| AI 连接 | 1405–1638 | 245 行 / 19 函数 |
| **AI 洞察** | 1639–2228 | **590 行 / 27 函数** |
| 抽屉 | 2229–2361 | 256 行 / 10 函数 |
| **事件绑定** | 2362–2614 | **253 行 / 90 个 `$('id').xxx =` 直接绑定** |
| 手势 + 启动 | 2615–2659 | 45 行 |

## 2. 结论

**函数层的内聚是达标的。** 自动扫了一遍：JS 里同时触碰 ≥2 个功能区块 DOM 的函数只有 2 个——`jumpToNote`（列表 + 搜索，本来就要跳转）、`saveInsightNote`（死代码，见 4）。其余每个函数基本只碰自己那块 id，命名也清楚。

**文件层/作用域层不达标。** 具体五条：

### ① 一个 2600 行文件、一个 IIFE 作用域，没有任何模块边界
所有功能共享同一个闭包：AI 洞察的 590 行、AI 连接的 245 行、语音的 169 行、分享图的 166 行平铺在一起，谁都能直接调谁，没有任何「这个模块对外只暴露这些」的约定。

### ② 34 个顶层可变全局变量，没有数据访问层
最拥挤的：`items`（17 处）、`aiCfg`（14）、`meta`（13）、`ins`（12）、`draft`（10）、`recState`（8）。
数据写入也没有统一出口：`XB.save` 3 处、`XB.rewrite` 3 处、`syncIndex()` 7 处、`render()` 15 处，散落在 6 个功能里。典型手抄句式 `XB.rewrite(allJson()); syncIndex(); render();` 在菜单删除/钉住、编辑提交、录音存证等处各写一遍——将来改索引逻辑要满文件找。

### ③ 事件绑定与功能实现分家（最伤的一条）
`2362–2614` 这 253 行、90 个直接绑定，跟对应实现隔着 100–1000 行。加一个 AI 洞察面板，实际要动**四处**：CSS（271 起）、HTML（316–566 之间）、逻辑（1639–2228）、绑定（2487–2614）。这就是典型的 shotgun surgery：改一个功能，散弹四枪。

### ④ 两套画布渲染器重复
`drawShare`（85 行，1111–1195）和 `drawInsight`（82 行，2087–2168）几乎是同一个骨架：1080 宽画布 → 斑马带 → 标题区 → 正文逐行 fillText → 页脚 BanNote + meta。公共件 `wrapText` / `zebraBand` / `roundRect` 抽了，但页脚、主题、截断、输出各写一份；两者共用同一个 `#shareview` 弹窗，靠全局 `shareKind` 分叉（2545）。第三个分享类型出现就得再抄一遍。

### ⑤ Java 桥一个类混了八件事
`Bridge` 内部类 376 行 / 27 个 `@JavascriptInterface`：文件读写（load/save/rewrite/writeIndex/readText/writeText）、图片选择、相机、录音、剪辑字节、图片保存分享、剪贴板、HTTP、SSE、JS 注入。另外 `aiStream`（360–470，110 行）自己重写了 `httpAsync`（503 起）已经做过的 header 解析、超时、错误流读取。

## 3. 跨模块调用清单（真实耦合点）

- AI 洞察 → 主列表：`jumpToNote` → `render()`、`window.scrollTo`（2054）
- AI 洞察 → 分享图：`drawInsight` → `openShareView` / `wrapText` / `zebraBand`（2087–2168）
- AI 洞察 → AI 连接：`aiChat` / `aiChatStream` → `cfgOf` / `errText`（1769、1817）
- AI 洞察 → 抽屉：`openIns` → `closeDrawer`、`renderInsList` / `renderHist` → `bindLong`
- 抽屉 → 语音/编辑：`showPeek` 相关流程碰 `startRecording` / `discardRec` / `openComposer` / `openIns`
- 编辑 → 数据：`commit` → `allJson` / `extractLinks` / `buildIndex` / `syncIndex` / `render`

这些调用本身不算错，但全靠「知道对方函数名」直连，中间没有接口层，删改任一函数都要全文搜索。

## 4. 死代码

- `saveInsightNote`（2488 定义，全文件只出现 1 次）——它是「把洞察报告存成笔记」的旧实现，和航航定的「报告不许进笔记」规矩冲突，已无人调用但还留着，函数里还顺手导出了一堆无关状态。

## 5. 重构方案（按风险从低到高，可只做前几步）

- **S1 拆分文件，零行为变更**：`index.html` 只留骨架 + `<link>`/`<script src>`；拆成 `assets/app.css`、`assets/js/{util,store,list,audio,share,ai,insight,drawer,bind}.js`。构建脚本 `-A assets` 已经整目录打包，无需改构建；风险只在 WebView 的 `file://` 相对加载，装一次就能验。
- **S2 状态收口**：`items/aiCfg/ins/meta/draft` 收进 `store`，统一 `store.mutate()` 负责 写盘 → syncIndex → render，删掉手抄的 6 处三连。
- **S3 绑定就近**：每模块自带 `init()` 绑自己的 id，删掉 2362–2614 大块。
- **S4 抽 shareKit**：画布创建/主题/页脚/截断/输出公共化，两个 draw 各留「取数据 + 画正文」。
- **S5 清死代码 + Java 收敛**：删 `saveInsightNote`；`aiStream` 复用 `httpAsync` 的头部/超时/错误逻辑；Bridge 按能力拆（文件 / 媒体 / 网络）。

每一步单独构建、装机、点验后再进下一步；S1/S2 不动任何界面行为，验收只需「主列表、编辑、录音、AI 连接、AI 洞察、分享图」六处跑一遍。
