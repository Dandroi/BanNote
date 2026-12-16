# BanNote 重构方案（2026-11-30）

> **状态：A/B/C/D 四阶段已完成，v2.9.0 已装机等验收。**
> 结构说明见 `ARCH.md`，检查报告见 `AUDIT.md`。

目标：**高内聚、低耦合，方便往下加功能**。不是为了让文件看着整齐，是为了下次加一个「AI 导出」「语音转文字」时只动一个目录。

## 0. 约束

- 不加构建步骤、不加依赖、不引入打包器（现在是 aapt2 + javac 手打包，`-A assets` 整目录塞进 APK，多文件天然支持）
- 界面像素不动；数据文件格式不动（memo.jsonl / meta.json / ai.json / insights.json 一个字节都不改）
- 每步单独构建 + 装机点验，六条主路径跑通才算完

## 1. 目标结构

```
memo-android/
  assets/
    index.html            只剩骨架 + 静态 DOM（按功能分区注释）
    app.css               CSS（单文件、分区；层叠顺序即文件顺序，不拆）
    js/
      10-core.js          App 命名空间、State 记录、DOM/文本工具、通用 UI
      15-store.js         唯一数据层：读盘/落盘/建索引/变更通知
      20-tags.js          标签路径与统计
      25-draw.js          canvas 公共件（换行、圆角、斑马带、页脚）
      30-list.js          主列表、筛选、搜索、卡片绑定、收起
      32-note-actions.js  卡片菜单 + 看图
      35-composer.js      编辑器、类型、标签选择、图片缩略图
      40-audio.js         语音播放 + 录音
      45-share.js         分享预览弹窗 + 笔记成长图
      50-ai.js            AI 连接（配置/面板/网络层 chat+stream）
      60-insight.js       AI 洞察（范围/视角/跑报告/历史/引用/洞察长图）
      70-drawer.js        抽屉、标签管理、随机看一条
      80-init.js          装配：各模块 init、全局手势、启动、系统回调
  src/com/xiaoban/memo/
    MainActivity.java    生命周期 + WebView + Intent
    Bridge.java          27 个 JS 接口，只做参数搬运
    FileStore.java       文件读写（memo/index/json）
    Recorder.java        录音状态机
    HttpKit.java         HTTP + SSE 解析（post/get/ping/stream 共用）
```

## 2. 四条硬规矩（写进每个模块头注释）

1. **数据只走 Store**：读 `App.State.*`，写必须调 `App.Store.add/update/remove/pin/changed`。落盘、重建 index.md、通知界面重画，全在这一个地方。别的模块不许直接 `XB.rewrite`。
2. **模块之间只认公开接口**：`App.List.render()`、`App.AI.chat()` 这种。不许再出现「知道对面私有函数名」的调用。
3. **绑定就近**：谁的功能谁 `init()` 里绑 `$('id').onclick`。不再有 250 行集中绑定块。
4. **模块自己的状态自己拿**（草稿、录音状态、分享主题、AI 模型列表…），只有跨功能且要持久化的才进 `App.State`。

## 3. 事件/数据流

```
用户操作 → 模块 init 里的 handler
        → App.Store.add/update/remove（改 State + 落盘 + 建索引 + emit）
        → List 订阅 onChange 自动重画（抽屉打开时自己重画）
```

面板显隐统一 `App.showPanel/hidePanel`；分享弹窗统一 `App.Share.open(url, redrawFn)`，笔记和洞察各自提供重绘函数，不再靠全局 `shareKind` 分叉。

## 4. 执行顺序

| 阶段 | 内容 | 验收 |
|---|---|---|
| A ✅ | JS 拆 13 个模块 + 绑定归位 + State/Store 收口 | `node --check` 全过、114 个函数覆盖 0 缺失、假 DOM 冒烟 19 步全过 |
| B ✅ | CSS 抽出 app.css、index.html 只留骨架 | CSS 与原文件逐行 diff 完全一致 |
| C ✅ | Java 拆 Bridge/FileStore/Recorder/HttpKit | 构建通过、dex 里 4 个类都在、装机 Success |
| D ✅ | 清死代码（saveInsightNote）、更新文档 | 全文 grep 无残留；顺手修了 `#rhint` 少 id 的老 bug |

回滚：`backup/memo-android-preparefactor-20261129-1949.tar.gz`（重构前整份快照）。

## 5. 明确不做

- 不改成 React/Vue，不上打包器
- 不动视觉、不动数据格式
- 不顺手加新功能（导出、语义检索等另开）
