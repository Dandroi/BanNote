# v2.9.0 重构记录

## 前后对比

| | 重构前 (v2.8.6) | 重构后 (v2.9.0) |
|---|---|---|
| 前端 | index.html 2661 行，CSS+HTML+2093 行 JS 全在一个 IIFE | index.html 272（骨架）+ app.css 311 + js/ 13 个模块 2098 行 |
| 事件绑定 | 集中在 2362–2614 一段 253 行、90 个绑定，离实现几百行 | 各模块自己 init() 里绑，80-init 只剩装配/手势/系统回调 97 行 |
| 状态 | 34 个顶层可变全局 | App.State 5 个字段（items/baseDir/meta/ins/ai），模块私有状态留在各自文件 |
| 落盘 | XB.save/rewrite/syncIndex 散在 6 个功能里 | 只有 15-store.js 碰存储，改数据统一 Store.add/remove/pin/changed |
| 分享图 | drawShare 85 行 + drawInsight 82 行两套，靠全局 shareKind 分叉 | 公共 canvas 件抽到 25-draw；一个预览弹窗，调用方传重绘函数 |
| Java | MainActivity 807 行 / Bridge 376 行混 8 件事 | MainActivity 402（外壳+Bridge 搬运）+ FileStore 108 + Recorder 90 + HttpKit 287 |
| 死代码 | saveInsightNote 无人调用 | 已删（全项目 0 处） |

## 顺手修的 bug

- `<span class="rhint">` 少了 `id="rhint"`，而 JS 一直在 `$('rhint').textContent = ...`，录音提示那几行会抛异常。已补 id。

## 验证

```
node --check assets/js/*.js             # 13 个文件全过
114 个顶层函数覆盖检查                    # 0 缺失、0 重复
假 DOM 冒烟（node smoke.js）              # 19 步全过：加载/渲染/新增/编辑/菜单/看图/分享/AI/洞察/抽屉/删除/返回键/重载
CSS diff                                # 与原 index.html 内联样式逐行完全一致
apk 内 assets md5                        # 与源码一致
aapt2 dump badging                      # versionName=2.9.0
装机                                     # Success；memo.jsonl 6 条不变，img/audio/meta/ai/insights 都在
```

## 已知取舍

- `Store.add` 改成整份重写 memo.jsonl（原来是追加一行）。几百条以内没区别，换来的是「所有写入一个出口」。
- CSS 没有按功能拆文件：层叠顺序就是文件顺序，拆开只会让「谁盖谁」更难查。保持单文件 + 小节注释。
- 分享预览仍是一个弹窗服务两种图，但改成传重绘函数，不再有全局 `shareKind`。

## v2.9.1 热修（2026-11-30）

拆模块时漏了两处，全是小斑的锅：

1. **底部栏点不动 + 跳「网页无法打开」**：composer 里把 `openComposer(null)` 简写成 `open(null)`，`open` 落到了浏览器原生的 `window.open()`，于是主框架导航到 `file:///android_asset/null`。三处（点输入栏、长按后松开、选图回来）都改回 `openComposer`。
2. **AI 拉模型 / 测试连接 / 洞察没输出**：拆分时漏搬 7 个 Java→JS 回调（`__aiCb`、`__aiGetCb`、`__aiPingCb`、`__aiStream`、`__aiThink`、`__aiStreamEnd`、`__aiStreamErr`），请求发出去了但页面收不到结果，所以一点反应都没有。已补回 50-ai.js。

防复发：冒烟脚本升级成能按 id 真点按钮（`open` 被误用会直接报错），并逐项断言 12 个 `window.__*` 回调都在；另外做了一次「旧文件 60 个绑定 id vs 新文件」的差集检查，0 丢失。
