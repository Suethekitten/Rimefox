# 凛狐 Rimefox 交接文档

> 给接手开发的创作者：这份文档覆盖**它是什么、怎么跑、代码怎么组织、哪些坑已经踩过、下一步该做什么**。
> 目录：`edge-bilingual/`（版本号看 `manifest.json`，本文不记）
> 翻译引擎（收集 → 分段 → 批量 → 解析 → 缓存 → 注入 → 还原）的实现细节、0.8.7 的优化、外部项目参考（Wenyi / Agent Book Translate）与后续路线，
> 单独写在 [docs/TRANSLATION-ENGINE-HANDOFF.md](docs/TRANSLATION-ENGINE-HANDOFF.md)；改翻译链路前先读它。
> 开放 Shadow DOM / B 站评论区适配、observer 生命周期、样式与还原细节，
> 单独写在 [docs/SHADOW-DOM-ADAPTER.md](docs/SHADOW-DOM-ADAPTER.md)；改 shadow 相关代码前先读它。
> **最近一次结构性整理（2026-10-20）**：文档去重与代码去重，动了哪些文件、什么故意没动，见 [docs/archive/2026-10-20-docs-and-dedup.md](docs/archive/2026-10-20-docs-and-dedup.md)。

---

## 1. 这是什么

一个 Edge / Chrome 的 **MV3 浏览器扩展**，核心能力是网页双语对照翻译：

- 整页双语对照翻译（正文保留原文，界面元素单语）
- 仅译文模式（原地替换，保留页面布局）
- 动态内容补翻（MutationObserver + 点击补扫 + 悬停补扫）
- SPA 前进/后退/路由切换自动续翻
- 弹窗内的随手翻译（不依赖页面）
- 设置页 / 弹窗：浅色与深夜配色、弹窗一键切换，界面文字可中英文
- 术语表（指定译法）+ 自定义提示词（追加措辞要求）
- **划词翻译**：右键菜单 / 选区小按钮 / 选中即译（三选，默认前两种）
- 多协议接口：**OpenAI 兼容 / Anthropic Claude / Google Gemini**，内置 10 家提供商模板 + 可命名的自定义服务商
- 只用**自己的** API，不内置任何免费端点

**零构建**：纯原生 JS + ESM，没有 npm / webpack / tsc。改完文件直接在扩展管理页「重新加载扩展」即可，不需要任何编译步骤。这是刻意选择——降低接手门槛。

---

## 2. 快速开始

1. 打开 `chrome://extensions/`（Edge：`edge://extensions/`）
2. 开启开发者模式（Chrome：右上角「开发者模式」；Edge：左下角「开发人员模式」）
3. 点「加载已解压的扩展程序」（Edge：「加载解压缩的扩展」），选中 `edge-bilingual/` 文件夹
4. 首次安装会自动打开欢迎页，点「打开设置」继续。重新打开欢迎页的入口见 [README 快速开始](README.md#快速开始)
5. 填 API 地址（默认 `https://api.deepseek.com/v1`）、Key、模型名（默认 `deepseek-chat`）
6. 点「保存」→「测试连接」
7. 打开任意英文网页 → `Alt+A`（Mac：`Option+A`；或点工具栏图标 →「翻译此页」）

**验证健康度**：
```
chrome-extension://<扩展ID>/selftest/index.html
```
扩展 ID 在扩展管理页的卡片上能看到（Edge 同样是 `chrome-extension://` 开头）。
应显示 **全部通过**，以实际输出为准。这个页面不联网、不花钱，改完 DOM 引擎先跑它。
自检页只在直接加载仓库目录时才有：商店包和 0.8.6 起的 GitHub Release 包只收运行时文件（`tools/package-store.mjs` 的白名单），设置页里的「打开自检页」会自动隐藏。

---

## 3. 目录与职责

```
edge-bilingual/
├── manifest.json          MV3 清单（权限、注入点、快捷键、入口页；名称 / 简介用 __MSG_*__）
├── _locales/              manifest 文案（zh_CN / en）：名称、简介按浏览器界面语言显示
├── background.js          service worker：消息中枢、并发闸门、批处理、缓存、重试
├── lib/
│   ├── config.js          配置默认值 + 存储门面 + 版本迁移（v9）
│   ├── config-storage.js  后台配置 / 凭据串行队列、写入日志恢复、按服务商保存策略
│   ├── auth-state.js      实际 HTTP 发送前的凭据 / 暂停检查与旧失败隔离
│   ├── config-broadcast.js 配置指纹、合并广播与按标签错开发送
│   ├── professional/      专业 Registry、策略、上下文、本地校验与有限严格复核；医学适配现有 medical/
│   ├── ai-context.js      AI 精翻的上下文预算 / 提示词 / 缓存指纹（纯函数，复用 professional/context 的规范化）
│   ├── provider.js        接口门面：chat() / listModels()，按 engine 分发
│   ├── engines/           各协议实现（openai / anthropic / gemini）
│   ├── providers.js       内置提供商模板（地址 + 协议 + 关闭思考的参数）
│   ├── parse.js           模型返回值解析（JSON 数组容错）+ 换行规范化 + 写入前校验 + 输出长度护栏
│   ├── retry.js           Retry-After 解析 / 指数退避纯函数与普通页面预算常量
│   ├── stable-hash.js     同步、确定性的上下文摘要（只把摘要放进缓存键）
│   ├── diagnostics.js     诊断报告脱敏纯函数（设置页复制前兜底）
│   ├── inline-protocol.js  classic / ESM 共用的有限格式校验，inline.js 为 ESM 导出入口
│   ├── prompt.js          翻译提示词（普通 / 趣味风格 / 结构化对齐共用目标语言约束），纯函数
│   ├── lang-guard.js      目标语言保守校验：拉丁目标回中日韩、CJK 目标回整段英文（缓存定向失效用），纯函数
│   ├── glossary.js        术语表纯函数：CSV 解析、清洗、命中、提示词片段、缓存指纹
│   ├── glossary-sample.js 设置页「导入示例」用的术语数据（与 docs/glossary/starter.csv 同步）
│   ├── i18n.js            设置页 / 弹窗的静态界面文案（中文 → English），不碰网页正文
│   ├── cache.js           三层翻译缓存：内存 + storage.session+ storage.local（短文本，512 KB）
│   ├── privacy.js         可选的本地脱敏 / 恢复（纯 JS，无依赖）：识别、占位符、fail-closed 恢复
│   ├── usage.js           仅调试用的用量计数：HTTP、usage token、缓存、重试、拆批、失败、finish_reason
│   ├── appearance.js      强调色预设、译文排版变量、译文自定义 CSS 清洗（纯函数，后台按网址算 page 对象用）
│   ├── site-rules.js      站点规则：内置规则、校验、按网址匹配；夜间模式网站名单
│   ├── liquid-glass/      液态玻璃（复用 Sak / MIT）：SVG 位移滤镜、材质、弹窗工具坞、设置页导航
│   ├── reader/            EPUB 阅读器：epub.js 结构解析、sanitize.js 清洗、store.js IndexedDB、translate.js 队列
│   ├── vendor/            仅 fflate 0.8.2（MIT）浏览器 ESM，EPUB ZIP 解压
│   ├── ui-appearance.js   设置页/弹窗共用：强调色等写到 <html>、深浅色圆形过渡、跨页面配置同步、空闲执行
│   ├── ui-theme-boot.js   设置页/弹窗的首帧主题与外观预判（<head> 同步执行，避免闪一帧白底）
│   ├── ui-tokens.css      弹窗 / 设置页 / 欢迎页共用的设计变量：材质、三级文字、强调色派生、圆角、阴影、字体；深浅色与「减少透明 / 关闭阴影」都在这里切换（各页面 CSS 首行 @import）；设置页和弹窗共用的开关 `.switch`（弹窗加 `.switch-sm`）也在这里
│   └── welcome.js         首次安装判断 / 欢迎页语言默认值 / getURL 打开（纯函数，可单测）
├── content/               内容脚本（classic script，不能 import）
│   ├── core.js            命名空间 DT、文本工具、DT.send（带超时）、toast
│   ├── units.js           翻译单元结构层（纯函数）：文本映射 / 段落 / 句子 / 对齐校验 / 签名
│   ├── direction.js       目标 / 原始文字方向（BCP 47、dir、computed style、文字特征）；双语 / 仅译文方向元数据
│   ├── dom.js             ★ 切分 + 注入 + 还原 + 诊断（核心，改动风险最高）；站点规则的只翻 / 跳过区域
│   ├── shadow.js          开放 Shadow DOM：只收 open shadow root，交给 walk 收集，自建观察器与译文样式（0.10.2）
│   ├── adapters/          站点适配器：目前只有 bilibili-comments.js（找评论正文、声明要收集的 root 与监听边界）
│   ├── appearance.js      网页里的外观：强调色、译文排版、自定义 CSS、页面明暗、夜间模式写到 <html> 上
│   ├── main.js            调度：开关、批处理、观察器、快捷键、看门狗；DT.control 给悬浮入口用
│   ├── selection.js       划词：右键菜单 / 选区按钮 / 气泡（翻完可「置顶」、可「加入术语表」）
│   ├── input.js           输入框翻译（0.9.0）：可编辑区域里按快捷键 / 右键菜单，翻完原地写回（可撤销）
│   ├── subtitles-core.js  通用字幕纯函数 + YouTube json3 / Bilibili body 解析、拼句、时间轴查询
│   ├── subtitles-source.js YouTube 来源适配层：收 hook 消息、取原文轨道、解析成统一轨道
│   ├── bilibili-subtitles-source.js Bilibili 来源适配层：播放器元数据、轨道选择、白名单 CDN JSON → 统一轨道
│   ├── subtitles.js       通用字幕运行时：轨道代际、懒翻译、缓存身份、双语叠层（YouTube / Bilibili 共用）
│   ├── youtube-hook.js    YouTube 页面主环境（world: MAIN）：捕获播放器字幕请求
│   ├── bilibili-hook.js   Bilibili 页面主环境（world: MAIN）：捕获 /x/player/(wbi/)v2 元数据，支持 replay
│   ├── hover.js           悬停对照：高亮同一处的原文和译文，替换型单元弹原文气泡
│   ├── pip.js             置顶翻译窗：Document Picture-in-Picture，不支持时退回 window.open 小窗
│   ├── dock.js            悬浮入口：Shadow DOM（closed）里的小球 + 按钮列；拖拽 / 吸附 / 半隐藏，默认关闭
│   └── styles/inject.css  译文样式与主题、页面明暗适配、夜间模式反色
├── welcome/               首次安装欢迎页 / 新手引导（index.html + welcome.css + welcome.js，无构建）
├── popup/                 工具栏面板（含随手翻译、EPUB 阅读器入口）
├── reader/                EPUB 阅读器全标签页（index.html + reader.css + reader.js；不是 content script）
├── options/               设置页（提供商模板、模型选择器、快捷键录制、外观 / 站点规则交互、设置搜索、液态玻璃导航；拆分见 options/ 下各模块）
├── test/                  Node 单测（引擎 / 配置 / 提供商模板 / 回包解析 / 缓存 / 提示词 / 目标语言校验 / 外观 / 站点规则 / 界面语言 / 隐私脱敏 / 欢迎页 / YouTube 字幕运行时竞态 / Bilibili 字幕解析与生命周期 / 用量诊断 / 液态玻璃 / 注入清单一致性）
├── tools/                 打包（package-store.mjs）、发版说明检查、真实浏览器端到端检查（e2e-extension.mjs / e2e-reader.mjs，见 7.1c）
└── selftest/              离线自检（e2e 脚本会顺带跑一遍，见 7.1c）
```

**为什么内容脚本是 classic script 而不是 ESM？**
manifest 的 `content_scripts.js` 不支持 ESM import。所以用三个文件按顺序加载，通过 `window.__DT` 共享命名空间。`background.js` 是 `type: "module"`，可以正常 import。

---

## 4. 运行时架构

```
content script                    service worker               外部 API
──────────────                    ──────────────               ────────
DT.collect()  收集待翻单元
   │
   ├─ 分段/长文拆分/组批
   │
   ├─ DT.send({type:'translate'}) ──► 并发闸门（默认 6）
   │                                   ├─ 同批重复文本合并，缓存命中直接返回
   │                                   ├─ 未命中 → provider.chat()
   │                                   ├─ 解析 JSON 数组（含兜底）
   │                                   ├─ 429/5xx 自动重试 3 次
   │                                   └─ 回写缓存
   │   ◄──────────────────────────────┘
   ├─ 每批回来立即注入（渐进渲染）
   └─ 页面上直接出现译文
```

### 可选：本地脱敏（`lib/privacy.js`）

只在 `background.js` 的 `translate` 路由里挂钩，因此整页、划词、弹窗、YouTube 字幕、批量翻译共用同一套逻辑：

```
texts ──► 缓存查找（原文） ──► privacy.maskTexts()
                                  └─ 占位符文本 ──► provider.chat()（敏感值不上行）
                                                          │
        results ◄── privacy.restoreText()（fail-closed）◄─┘
```

- 默认关闭（`privacyEnabled: false`）；关闭时整段分支跳过，行为与改动前一致。
- 占位符沿用 OneAIFW 的 `__PII_<TYPE>_<n>__`。映射（占位符 → 原文）只存在于本次调用的内存里，不写 storage、不进缓存、不进日志。
- 恢复要求「该段出现过的占位符至少出现一次」；缺失、改写后认不出、出现映射表外的占位符，都返回失败，该段结果为 `null`（内容脚本按失败退避重试），不会输出半截译文。
- 只做固定格式：邮箱 / 电话 / 身份证（校验位）/ 银行卡（Luhn）/ 带标签的银行账号；中文姓名需要显式开启。地址、机构、密码、助记词不处理。
- 开启时 `lib/prompt.js` 会追加一段「`__PII_<类型>_<数字>__` 是占位符，原样保留」；关闭时提示词与改动前逐字一致。
- 评估与体积 / 许可证说明见 [docs/archive/AIFW-PRIVACY-EVAL.md](docs/archive/AIFW-PRIVACY-EVAL.md)、[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。

### 消息协议（content → background）

| type | 入参 | 返回 | 说明 |
|---|---|---|---|
| `translate` | `{texts: string[], target: string, style?: string, intensity?: string, noCache?: boolean, pageLang?: string, documentContext?: object}` | `{ok, results: (string\|null)[], alignments, validations, context, failed, cached, error, errorCode?, rateLimited?, retryAfterMs?}` | 核心翻译。`results[i]` 为 `null` 表示该段失败。`target: 'auto'` 跟随 `pageLang`；`noCache` 不读写缓存。`style` 是趣味风格，`intensity` 是 light / standard / exaggerated（只对非 plain 生效）。`context` 只回报上下文模式 / 字符数 / 条数，不含正文。可选专业上下文与质量结果见 [专业引擎](docs/PROFESSIONAL-TRANSLATION.md)。`errorCode` 为 `rate_limited` / `budget_exhausted` 表示限流 / 付费预算耗尽：内容脚本封存失败单元，不再自动按 5/15/45 秒重试；`rateLimited: true` 与 `retryAfterMs`（≤30 秒）提示冷却时长。一条 translate 消息在后台共用 180 秒绝对 deadline；普通页面 / 阅读器按 tab 另有一套与字幕独立的请求 / 字符窗口预算。|
| `config:get` | — | `{ok, config, fingerprint}` | 公开配置不含 `apiKey`，只带 `hasKey`、鉴权暂停和非敏感修订号。`config.page` 由后台按网址计算；指纹用于跳过重复通知，见 §4.7 |
| `config:trustedGet` / `config:save` | 保存时 `{patch}` | `{ok, config}` | 仅扩展自己的可信页面可调用，返回合成的设置与凭据；网页内容脚本不能调用，见 §4.7 |
| `mode:set` | `{mode}` | `{ok}` | 悬浮入口切显示方式后记进配置；只接受 `dual` / `translation`，内容脚本改不了别的配置项 |
| `hover:set` | `{value: boolean}` | `{ok, value}` / `{ok:false,error}` | 悬浮入口切悬停对照；只接受严格布尔值，内容脚本不能改其他配置项 |
| `glossary:add` | `{source, target, overwrite?}` | `{ok, action}` / `{ok:false,error}` | 划词气泡「加入术语表」。两个字符串各 ≤200 字，清洗 / 去重 / 限条数复用 upsertGlossaryEntry；读取、合并和保存都在 saveConfig 的同一队列内，按最新数据处理并发收录。action 是 added / updated / same（已有这条）/ conflict（同名原文另有译法，带 current 回去问用户，确认后带 overwrite: true 再来）。错误：too_long / bad_value / full（满 500 条）|
| `test` | — | `{ok, ms, model, sample}` / `{ok:false,error}` | 测试连接 |
| `cache:clear` | — | `{ok}` | 清空三层缓存（storage 里的 `dt.cache.v1.*` 分段和清单一并删掉） |
| `cache:stats` | — | `{ok, stats: {memory, disk, hits, misses}, bytesInUse: {session, local}}` | 设置页「翻译缓存」卡片用；`bytesInUse` 是浏览器实际记的占用 |
| `usage:stats` | — | `{ok, stats}` / `{ok:false,error}` | 仅 `debug` 开启时；HTTP 请求、usage token、缓存、重试、拆批、失败、finish_reason 计数，不含正文 / Key |
| `usage:reset` | — | `{ok}` | 仅 `debug` 开启时；清空累计用量统计 |
| `ensure` | `{tabId}` | `{ok}` | 补注入内容脚本（页面在安装前打开时） |
| `resume:set` | `{value: boolean}` | `{ok}` | 记录本标签页"在翻译"，用于返回/刷新后自动续翻 |
| `resume:get` | — | `{ok, value}` | 查询（会校验域名一致） |
| `ocr:status` / `ocr:recognize` / `ocr:cancel` | 见文档 | `{ok, …}` / `{ok:false, errorCode, error}` | 仅可信扩展页；OCR 接口骨架，入参与状态码见 [OCR-INTERFACE §5](docs/OCR-INTERFACE.md#5-后台消息路由) |

### 消息协议（popup/background → content）

| type | 入参 | 返回 | 说明 |
|---|---|---|---|
| `dt:toggle` | `{source?}` | 状态快照 | 开/关翻译（**立即返回**，不等翻完）。`source: 'command'` = 浏览器快捷键触发，0.5 秒内和页面内快捷键去重 |
| `dt:status` | — | 状态快照 | `{enabled, mode, target, configTarget, targetPending, style, selectedStyle, intensity, context, contextStale, total, translated, failed, skipped, lastError, busy}`；`target` 是页面实际译文语言，`configTarget` 是配置里待生效目标，删除在用语言时会不同；`style` 是实际生效风格，`selectedStyle` 是待应用选择；`context` 只含模式 / 字符数 / 条数 |
| `dt:setMode` | `{mode}` | 快照 | `dual` / `translation`，会重建 |
| `dt:setTarget` | `{target}` | 快照 | 切换目标语言，会重建 |
| `dt:setStyle` | `{style}` | 快照 | 趣味翻译：只记录本页「选中」的风格（`plain` / `classical` / `catgirl`），不翻译、不重翻、不取消在途请求、不清缓存、不写配置。下次 `dt:toggle` 开启或 `dt:retranslate` 时才应用；状态里的 `style` 是实际生效风格，`selectedStyle` 是待应用选择 |
| `dt:retranslate` | — | 快照 | 清空重翻 |
| `dt:diagnose` | — | 诊断报告对象 | 见第 7 节 |
| `dt:translateInput` | — | 无 | 右键菜单「凛狐：翻译输入框内容」：翻译当前聚焦的输入框（有选区只翻最初选区），原地写回；等待期间内容、DOM 端点或焦点变化，以及返回时正在输入法组词，均取消写回 |
| `dt:configChanged` | `{fingerprint}` | 无 | 后台合并存储变化后广播；指纹相同不重拉，鉴权暂停时停止发送。内容脚本不要监听 storage，见 §4.7 |

### 接口层（协议 / 服务商 / 思考模式）

```
lib/
├── provider.js       门面：chat() / listModels()，按 engine 分发
├── engines/
│   ├── openai.js     OpenAI 兼容（DeepSeek / 千问 / GLM / Kimi / 硅基流动 / 第三方接口）
│   ├── anthropic.js  原生 Messages 协议
│   └── gemini.js     原生 generateContent 协议
├── providers.js      内置 10 家模板（地址 + 协议 + 关闭思考的参数）
├── parse.js          模型返回值解析（JSON 数组容错、换行规范化、写入前校验）
└── prompt.js         翻译提示词：普通翻译 / 趣味风格（风格表在 config.js 的 STYLES）
```

每个引擎导出同一套接口，其中前三个必须是**纯函数**（这样能脱离浏览器跑单测）：

```js
{
  id, label, defaults,
  buildRequest(cfg, req) → { url, headers, body },
  parseResponse(json) → { text, reasoning, error? },
  parseError(status, bodyText) → ApiError,
  listModels(cfg) → string[]
}
```

**运行时配置按「服务商」分槽，不是按协议**（以下是可信页面 / 后台合成视图，存储布局见 §4.7）：

```js
{
  currentProvider: 'deepseek',
  providerConfig: {
    deepseek:    { engine, baseUrl, apiKey, model, keyStorage },
    siliconflow: { engine, baseUrl, apiKey, model, keyStorage },
    __custom__:  { engine, baseUrl, apiKey, model, keyStorage } // 自定义（可命名、可多个）
  },
  customProviders: [{ id: '__custom__', name: '我的中转 A' }]
}
```

> 为什么不能按协议：DeepSeek 与硅基流动都走 OpenAI 协议，按协议存会让两家的 Key 互相覆盖（0.4.9 踩过这个坑）。

**迁移**：`lib/config.js` 的 `migrateConfig()` 负责纯配置字段升级；v9 的凭据分离与去 Key 的配置备份由后台存储队列负责，见 §4.7。

**思考模式**（`thinkingMode`）三态，**默认 `off`**（0.5.1 起；翻译不需要推理，开着既慢又可能把预算用光）：

| 取值 | 行为 |
|---|---|
| `auto` | 不发送任何额外参数 |
| `off` | 按服务商发送关闭参数（`providers.js` 的 `thinkingOff`） |
| `custom` | 把用户填的 JSON 合并进请求体 |

服务不认该参数（400）时，`provider.js` 会**自动去掉参数重试一次**。

**content 为空**（推理模型把预算花在思考上，或把答案写进了 `reasoning_content`）：
1. `finish_reason` 是截断（`length` / `max_tokens` / `MAX_TOKENS`，见 `isLengthStop`）且这次没关思考 → `chat()` **关掉思考重试一次**
2. 仍为空 → 抛 `code: 'empty_content'` 的错误，消息里有 `finish_reason`、content 长度和思考内容长度（不再截一段原始 JSON）
3. 后台捕获后用 `parseArrayFromReasoning`（`lib/parse.js`）从思考过程里从后往前找「条数对得上、且不是复述原文」的 JSON 数组兜底
老用户存储里的 `thinkingMode: 'auto'` 不会被强制改掉（分不清是主动选的还是旧默认值），靠上面这套兜底。

各家关闭参数（来源：各家官方文档）：

| 服务商 | 参数 |
|---|---|
| DeepSeek / 智谱 GLM / Kimi / Anthropic | `thinking: {"type":"disabled"}` |
| 通义千问 / 硅基流动 | `enable_thinking: false` |
| OpenRouter | `reasoning: {"enabled": false}` |
| Gemini 2.5 | `thinkingConfig.thinkingBudget = 0` |
| Gemini 3 | `thinkingConfig.thinkingLevel = "minimal"` |

> GLM-5.3 系列、Kimi k3、Gemini 3 Pro 是**强制思考**，关不掉；参数被拒后会自动降级，不会让翻译失败。

**新增一个协议**：写 `lib/engines/xxx.js` → 在 `provider.js` 的 `ENGINES` 注册 → `config.js` 的 `ENGINE_IDS` 加 id → 补 `test/engines.test.mjs` 用例。

### 4.6 EPUB 阅读器（0.13.0）

`reader/index.html` 是扩展页，不是 content script；它通过文件选择 / 拖拽读取本地 EPUB，用 `lib/reader/epub.js` 解 ZIP + OPF/spine/nav，用 `lib/reader/sanitize.js` 按 allowlist 构造 DOM。翻译不复制引擎：阅读器直接调用 `content/core.js` / `units.js` / `direction.js` / `dom.js` 的 `DT.collect` 与 `DT.inject`，只自己实现按书 / 章节的队列与 IndexedDB 缓存。

- `reader/index.html` 加载 classic `content/*.js`、`lib/inline-protocol.js`，再加载 `reader.js`（module）。UI 元素必须带 `data-dt-ui`，否则 `dom.js` 会把阅读器按钮当正文。阅读器不内置字体；用户可上传本机 TTF/OTF/WOFF/WOFF2，字体只存本机 IndexedDB 并由 FontFace 加载，系统宋体 / 黑体作为回退；另提供字号、行高、字距、段距、页宽、主题和全屏。界面语言跟随 `config.uiLang`，设置页切换后经 storage 变化就地重翻（`applyUiLang`）；书的正文、原文栏、目录、脚注、搜索结果、书名和目标语言选项标 `data-i18n-skip`，不进界面词典，其中夹带的界面文字（PDF 页标签、版式提示、OCR 提示、PDF 页码目录）标 `data-i18n`；`confirm()`、动态 `title` 用 `t()`，CSS 生成的文字按 `html[lang="en"]` 另写一份。新增阅读器文案时在 `lib/i18n.js` 补英文，`test/i18n.test.mjs` 会检查 `reader/index.html` 的覆盖。
- 自动翻译只处理当前视口 + 后 2 屏；「翻译本章」才遍历当前 section。background `translate` 用 `noCache: true`，译文写 reader IndexedDB，不污染 512 KB 全局缓存。
- 书库、进度、删除、缓存 key、PDF 预留和错误码见 [docs/READER-ARCHITECTURE.md](docs/READER-ARCHITECTURE.md)；该文档是唯一契约，其他文档只链接。
- 测试：`test/reader-contract.test.mjs`（静态契约）、`test/reader-smoke.html`（真实 Chrome 的解析/清洗冒烟）、`tools/e2e-reader.mjs`（真实扩展 + 假 API + 合成 EPUB）。

---

### 4.7 配置、会话凭据与鉴权暂停（0.15.0）

- **单一写入者**：`config.js` 的扩展页面客户端通过 `config:trustedGet` / `config:save` 交给后台；后台 `config-storage.js` 用同一条串行队列处理读取、迁移、保存、暂停与恢复。两个可信路由校验发送方扩展 ID 和扩展页 URL，网页内容脚本不能拿 Key 或写任意设置。
- **布局（0.16.4）**：`storage.local.config` 只存非敏感设置和 `keyStorage` 策略。设备凭据在扩展源 IndexedDB `rimefox-credentials` / `vault` 的 `device` 记录；内容脚本使用网页源，不能读扩展源数据库。会话凭据与暂停仍在受限 `storage.session.rimefox.secrets.session`。首次升级将旧 local / config Key 迁入凭据库，local 的旧秘密映射置空；迁移完成后的启动不依赖 `setAccessLevel` 才能保护设备 Key。迁移前旧安装仍有历史访问边界，不能抹去此前暴露或物理磁盘残留。`getConfig()` 仅为可信页面和后台合成 Key，`publicConfig()` 剥除后才交给内容脚本。
- **旧用户选择**：旧 config 中的 Key 先转为设备记忆，显示一次迁移选择，不擅自改成会话。迁移范围记在 `keyMigrationProviders`：只含旧版本写在配置里的服务商，升级后用户亲自改过 Key 或保存方式的服务商会移出名单；0.16.2 及更早没有名单时只把当时在设备上的 Key 当作旧 Key（0.16.3）。选择 session 后清理设备凭据与 `config_backup_v3` 等旧配置副本；新填 Key 默认 session。删除服务商会删除两处凭据，恢复默认保留接口；导入的新 Key 沿用已有保存选择或默认 session，导出只有显式勾选才包含 Key。
- **写失败 / 回收恢复**：后台串行队列，session pending 日志只含会话 Key；设备库 `{active,pending:{id,keys}}` 只含设备 Key。两处准备完成后，以 local.config._storageRevision 为提交事实；下一次读取将匹配候选提交，不匹配则放弃并保留原 active。凭据库不可用时失败关闭，不退回 local。配置 schema 10，每次结构升级保留无 Key 的 `config_migration_backup`；恢复入口与程序回退边界见 [UPGRADING](docs/UPGRADING.md)。完整关闭浏览器或扩展重载清 session，单独回收 worker 不会。
- **并发编辑**：设置页通过 `configFormPatch()`（`configPatchSince()` + 改 Key 时带上本窗口的保存方式）只提交相对已保存表单的字段变化，独立窗口的独立修改可合并；同一字段仍按最后保存。处理外部更新前同步计算脏状态，保护刚输入、尚未到定时器的草稿；暂停提示可独立更新，不覆盖草稿。
- **保存途中的改动**：设置页所有写配置的入口（保存、测试连接、密钥保存方式、悬浮窗位置、导入）经 `queueSave()` 串行，轮到时才按最新表单算补丁；保存在途时忽略 `watchConfig` 的外部更新（多半就是这次保存）。应答回来由 `settleSaved(saved, base)` 收尾：等待期间表单没变才按保存结果整页回填，变了就不回填、只把已保存基线挪到提交的那份表单，途中的改动保持未保存、可再存（导入除外：导入就是整页替换）。回归：`node tools/e2e-options-save.mjs`。
- **读写超时**：扩展页的 `getConfig()` / `saveConfig()` 走 `configRequest()`：读（`config:trustedGet`）每次限时 4 s、最多 3 次、退避重试（不回 / 没有接收端 / 空应答都算传输失败，后台明确返回的错误不重试）；保存（`config:save`）只发一次、限时 15 s，超时报「设置可能没有保存」，不重试，避免同一补丁写两遍。全部失败时 `init()` 记 `data-options-init-error` 并在保存岛显示错误，不再永远停在 `config` 阶段。
- **暂停边界**：`auth-state.js` 在每次实际模型 HTTP 发送前检查当前凭据修订号和 session 暂停状态，包含排队、重试、思考回退和严格复核。401，或明确标识无效 Key 的 400 / 403，记录暂停；普通权限 403、限流、断网不按 Key 失效处理。已发出的请求无法撤回，但后续发送会被拦住。
- **恢复与晚归**：凭据修订号是随机版本加非敏感接口身份，不是 Key 散列。更正 Key / 切换可用接口使旧暂停不再适用；只有可信扩展页可调用测试连接绕过暂停，成功后解除匹配版本的暂停。旧 Key 的晚归失败不能暂停新 Key，网页不能借 `test` 或自报继续标记解除后台暂停。
- **广播**：`config-broadcast.js` 用公开配置生成 SHA-256 指纹，排除 Key 和写入日志 ID，保留随机凭据版本以识别 hasKey 未变的替换；合并短时存储变化并错开发给标签页，不等待前一标签应答才发送下一条；单条应答超时不阻塞后续广播，按标签跳过已送达指纹。内容脚本保存指纹，重复通知不再拉配置；可信设置页 / 弹窗监听相关存储事件后合并重拉，不把密钥传播到网页。
- **读取缓存与凭据库只读**：后台 `configStore.get()` 对同一份本地内容探针 + 共享代数命中时跳过 session / 凭据库 / 迁移合并并返回副本；本实例保存、暂停 / 恢复、恢复迁移，以及 `chrome.storage.onChanged` 或 `configStore.invalidate()` 会使其失效。`credentialVault.read()` 在没有待提交候选时只开 readonly 事务，不再写回设备凭据；有 pending 时才进 readwrite 事务原子 promote / 清理，语义与旧实现一致。
- **验证与现有边界**：生命周期命令见 `node tools/e2e-session-keys.mjs`；完整实施记录见 [0.15 验证归档](docs/archive/2026-11-01-session-keys-0.15.0.md)。隐私保存期与主动导出边界只在 [PRIVACY.md](PRIVACY.md) 维护。

## 5. ★ 核心算法：切分与注入（最容易改坏的部分）

### 5.1 切分（`dom.js` 的 `walk` + `addParagraphs`）

0.9.1 起，**一个翻译单元 = 一个 ParagraphUnit（语义段落）**，不再等于一个元素。
`walk` 仍决定"下钻还是整体"，但整体元素里的文本会再按空行切段：

```
对每个元素：
  1) 没有子元素          → addParagraphs()（一个或多个段落单元）
  2) 有直接文本、但夹着打断文字流的块级 / 控件子元素（0.9.7）→ 只收自己的行内文字（flowTokens），
     单元标成局部（partial：不 whole、不打 data-dt-src），再下钻那些子元素
  3) 子元素全被跳过      → 只翻自己的直接文本（ownText），仍按段落切
  4) 有直接文本 / 不该下钻 → addParagraphs()（一个或多个段落单元）
  5) 容器（无直接文本）  → 逐个下钻到子元素
```

> ⚠️ 0.9.8 形态唯一：第 2 步必须排在第 3 步前面。子块翻完会打上 `data-dt-src`，「子元素全被跳过」随之成立；
> 0.9.7 先判「子元素全被跳过」，同一个容器第二轮就从局部段落变成 own 单元：撤掉第一段译文，新单元又被
> 最后一段的旧译文节点（`:scope > [data-dt-target]`）挡住，每轮重收、重发同一段。
> 每次成段前 `settleForm(el, form, scope)` 记下形态（whole / own / partial）；形态变了（子块藏起来 / 显示出来）
> 就撤掉旧双语段落再按新结构收（替换型按文本节点认领，留着不闪）。`scope` 是签名不往里看的直接子元素
> （局部段落的子块、own 单元跳过的子元素）：它们各自 walk、各自有签名，子块被原地替换不该让父级重建文字流，
> 也省掉每轮对整棵子树算哈希（大容器在 SPA 页面上每轮都要过一遍）。

> ⚠️ 0.9.7 容器保护：以前「有直接文本」那一步只要有直接文本就整棵子树当一段，`shouldDescend` 的控件 / 块级判据被短路；
> 一个零宽字符就能让 SPA 的 `.container` 整块压平（Partner Center 白屏）。现在由 `breaksFlow(parent, kid)` 判断：
> 可见的块级 / flex 子项，或（非正文块里）带交互控件的子元素，会打断父级的行内文字流。
> `flowTokens` 照常拼直接文本、`<br>`、链接 / 强调 / ruby，打断文字流的子元素记成一个空行（`{ br: kid, boundary: true }` ×2），
> 所以块前块后各成一段，双语锚点就是那个子元素；`lineGroups` 不把 boundary 当 `<br>` 收起。
> 判据只看结构、不看文字比例：「See `<a>`很长的链接`</a>`.」「`<span>`Hello`</span> <span>`World`</span>`」仍是一句。
> 行内语义标签（`a` / `span` / `b` / `em` / `label` / `time`…，`PHRASING_TAGS`）算出来是块级（flex / grid 父级会把子项块化，
> 正文里给 span 写 `display:flex` 对齐图标）也不算打断，里面套着真正的块级元素才算（0.9.8；坑 2 在 0.9.7 又犯了一次：
> flex 行里「See `<a>`documentation`</a>`.」被拆成 "See" / "." / "documentation"）。
> 局部单元不能打 `data-dt-src`（`isSkipped` 会让整棵子树以后不再扫描，懒翻译到不了屏幕外的子段落），
> `walk` 入口对 `el.__dtPartial` 不做「已全部渲染」早退；最后一段的双语锚点是「这段文字之后」，不是容器末尾；
> ruby 只认文字流里的（标题里的注音归标题自己的单元）。诊断的 `walkDiag` 用同一判据。

`addParagraphs` 的步骤：

1. `tokensOf(el)`（或 own 单元的 `ownTokens`）按阅读顺序给出文本节点 / `<br>`；
2. `DT.units.textMap(tokens)` 生成规范化文本 + 每个字符的 DOM 映射；
3. `DT.units.paragraphsOf()` 按空行（`\n\n`）切段；**单个 `<br>` / `\n` 只是同一段里的行**；
4. 段落边界：空行（连续 `<br>` / `pre-*` 连续换行）；或单个 `<br>` 后的新行同时有**源码换行 + 行首全角缩进**（青空文库）；或块级元素。
   其它单个 `<br>` 只是段内换行；**不能**把每个 `<br>` 都当段落。`pre-*` 单文本节点里的空行 / 缩进仍是一个单元（行级结构保留）；
   如果整棵子树只切出一个单元、却有 8+ 个 `<br>` 行且超过 800 字，按行拆成可诊断单元（`fallback='line'`），不静默变成巨型单元；
5. 每个单元记录 `anchor`（分隔空行的第一个 `<br>`；最后一段 / 独占元素为 null → append 到元素末尾）。

`shouldDescend(el)` 决定"容器"还是"段落"（与 0.9.0 相同）：
- flex/grid 容器 → 下钻（一排并列的条目）
- 有真正的块级子元素 → 下钻
- ≥3 个并列子元素 → 下钻（列表、菜单）
- 其余（如 `<h1><span>Hello</span> <span>World</span></h1>`）→ 作为一个整体

> ⚠️ 标准段落 `<p>Hello <strong>beautiful</strong> world.</p>` 是一个单元，跨 3 个文本节点；
> 不要因为行内 `<strong>` 把它拆成多段。

**已翻译元素的重新检查**：`data-dt-src` 只在「元素整块已渲染且源文本签名没变」时才等于跳过。
有渲染记录、但签名变了 / 译文被站点删了的元素，`walk()` 照常重新判断：先撤掉原文已变的双语段落，再按现在的结构收集。
own 单元（第 3 步，只翻了直接文本）不覆盖子元素，不走整块早退。子元素露出来时按现在的结构重收：露出的是子菜单等块级子元素，
双语那段撤掉、按局部段落重插到子块前面（替换型原地写的，留着不闪），子块各自下钻；露出的是行内子元素就撤掉、并成整段。
以前整块翻过、现在要下钻的元素（第 5 步）先撤掉整块旧译文。只改了子元素 class / style、每段原文都没变时记下新签名，不重翻。
父级判断子元素时 `data-dt-src` 仍算跳过（坑 3）。

### 5.2 注入策略（`DT.inject`）

**双语**：独占元素的段落把译文节点 append 到元素**内部末尾**（跟随源元素的盒子、字号、对齐）；
共用容器的段落把译文插在**分隔空行的第一个 `<br>` 之前**（P1 → 译文1 → 空行 → P2 → 译文2 …）。
0.9.0 的「所有译文都 append 到容器末尾」只适用于独占元素，多段落容器不再这样处理。

**三种情况改为原地替换**（`injectReplace`：替换本段落的文本节点，保留子元素如图标；有分行时按行写回，见 5.2.1。含 Ruby 的段落走 `injectRuby`）：

| 条件 | 原因 |
|---|---|
| `mode === 'translation'` | 仅译文模式 |
| `isPositioned()`：fixed/sticky/absolute | 盒子尺寸写死，追加必溢出（昵称、日期、浮层标签） |
| `DT.areaOf(el)` 为 `control` / `chrome`（且 `chromeBilingual` 关） | 控件 / 导航里的界面文字，追加会撑破按钮、把导航条挤成两排 |

`DT.areaOf()` 是"这段文字属于哪一层"的唯一判定（`content/dom.js`），站点适配问题只改它：

1. 在目录里（祖先 id / class 带 `toc`、`table-of-contents`）→ `content`
2. 自己是控件，或沿**行内包裹链**找到所属控件（`<a><svg/><span>Code</span></a>` 的 span），且整个控件 ≤80 字 → `control`；超过 80 字的整条链接是卡片，不算控件
3. `header` / `nav` / `role=navigation|banner|menubar` 内 + 字号 ≤20px + 只占一行 → `chrome`
4. 其余 → `content`

诊断报告的 `units[].area` 和 `placements[].area` 会写出每个单元的判定结果。

> ⚠️ **不要**把"文本短"或"元素是 flex"单独作为替换条件。
> 0.3.1 试过"短文本 + 父级是 flex-row 就替换"，结果在 Tarkov 这种整页 flex 布局的站点上，
> 标题和正文全被替换，用户看到的是"原文被译文顶掉了"。现在的判据必须同时满足上面表格。

### 5.2.1 分行、段落与 Ruby（0.9.2）

- **送翻文本**：`DT.units.textMap` 与 `DT.normalizeLines` 同一套规则——`<br>` 和
  `white-space: pre / pre-wrap / pre-line` 里的 `\n` 是硬换行；普通元素里源码的折行算空格；
  行首尾空白（含全角缩进）去掉，行内全角空格保留；连续硬换行最多留一个空行。
- **段落**：空行（`\n\n`）分段；单个换行是同一段里的行。连续 `<br><br>` 的容器会形成多个
  ParagraphUnit，各有独立锚点；这是青空文库 / 小说页逐段对照的基础。`DT.splitLong` 只负责请求长度，
  不再决定页面段落。
- **仅译文写回**（`injectReplace` / `injectLines`）：按行分组（`lineGroups`，与 `textMap` 同一套切法），
  第 i 行译文优先写进本行正文上下文。若行首第一个文本节点落在局部 <strong> / <b> / 粗体 span 里，
  且该强调壳没有覆盖整段，则在壳外插入事务保护的新文本节点承载这一行；局部强调不会扩大成整行 / 整段。
  整段都位于同一个强调壳（整段加粗公告、强调段落）或标题本身加粗时保留原样式。
- **目标语言字体**：译文写入后按目标语言检查源 `font-family`；源字体明确属于其他文字系统（如韩文 myeongjo / 日文 mincho）且没有目标字体时，在译文文本外加 `span.dt-font`（`display:contents`，只设 font-family）并记录进 RenderTransaction。中文简繁、日文、韩文字体档案见 `DT.fonts`；`register` 可扩展其他文字系统。标题、code/pre、公式、控件和已经兼容的字体跳过；字号 / 字重 / 行高 / 颜色保持继承。
  `<br>`、空行、各行所在的元素都不动。模型改了行数时按顺序填，多出的并进最后一行，
  不够的把**本段自己的**空行 / 换行收起（`data-dt-collapsed`），**不折叠段落之间的空行**。
  单行段落仍走「整段写进第一个文本节点」。
- **Ruby（仅译文）**：`tokensOf` / `ownTokens` 排除 `rt` / `rp`；`rubyAnnotationsFor` 先按字符映射找基字在本段的
  `<ruby>`，再按**本段 DOM 范围**扫所有 `<ruby>`（基字是 `<img class="gaiji">` 的图片 Ruby 没有文本字符，字符映射会漏）；`injectRuby` 清空本段正文文本、只隐藏这些 `rt/rp`（`style.display=none` + `data-dt-rt-hidden`）、
  在段落锚点插入独立译文节点。**绝不把整句译文写进 `ruby/rb/rt/rp`**，也不全局隐藏所有 `<rt>`。
- **双语**：译文里有换行时给节点加 `dt-lines`（`white-space: pre-line`），只作用在这种节点上。
- **过期译文**：注入前 `DT.sourceChanged(unit)` 用采集时的文本节点快照复核；等译文期间站点改了这段
  （SPA 重渲染、翻页复用元素）就放弃这次注入。同一元素连续 3 次都在翻译途中被改（计时器、实时数字）不再翻它。
- **悬停对照**：消费 `unit.sentences` / `unit.align`。句子对应按可信度依次取：模型的结构化对齐（`parts`，内容侧校验
  `sum(n) === 源句数` 且片段按顺序出现在译文里）→ 本地句子对齐 `units.alignLocal`（0.9.3：句长动态规划 +
  数字 / 专名锚点 + 句末语气，组可以是 1–1 / 1–2 / 2–1 / 2–2 / 1–3 / 3–1；句界和「挪一句」的最优路径比代价，
  差距不够就合并相邻组）→ 两边都 ≥2 行且行数相同按行 → 段落级。双语模式只高亮、不弹气泡；
  仅译文 / Ruby 的气泡给原文，行级 / 段落级时标明范围。**不再**用「句数相同 + 句界相对位置」猜句子。
- **渲染事务**：所有文本 / 节点 / 属性 / 样式修改都进 `DT.tx`；`DT.restore()` 逆序回放，只撤销仍是我们
  写入的值。`DT.releaseReplaced` 只放回被站点改过的替换型 / Ruby 段落；`DT.refreshStale` 只撤掉源文本
  确实变了的双语段落，兄弟段落不动。
- **段落里的保留区**：`notranslate`、`translate="no"`、站点 `excludeSelectors` 仍进入本地字符映射，但 v1 送翻只留 `<kN></kN>`，完整保护文字不进入段落 API 载荷。回包必须保留完整唯一原子，保护 DOM 不改写、不隐藏；结构错误保持原文，不能套用旧版的隐藏兜底。
  引用、提及、Ruby 和复杂链接等不可变原子仍带必要标签文字供上下文理解；「不改 DOM」「不翻译」「不外发」是不同边界。简单普通链接仅允许修改原 Text 节点的标签，属性、节点身份和事件不变。
  纯引用等未启用 v1 的单元继续使用既有 `keepWrap` / `keepParse` / `keepMarks`；旧漏标记定位和隐藏兜底仅供兼容，不能用于带 opaque protect 的新协议。
  源文本本身含保留格式标记时不猜测：无保护内容则不启用格式映射，有保护内容则记录本地固定失败且不请求。
  协议、格式范围、缓存和回退的唯一技术说明见 [翻译引擎 §3.5](docs/TRANSLATION-ENGINE-HANDOFF.md#35-有限行内格式协议-v1)。
- **文献引用**（`isCitationEl`）：Nature / Springer 的 `<sup><a data-test="citation-ref" href="…#ref-CR1">1</a>,<a …>2</a></sup>`；Science / Atypon 的 `<a role="doc-biblioref" href="#core-collateral-R1"><i>1</i></a>–<a …>`（没有 sup，直接夹在正文里，目标在 `div.citations`）；Wikipedia `sup.reference`、Markdown 脚注（`role="doc-noteref"`）、带 citation / reference 语义的 span、无链接但带强提示的 `<sup>` 也是保留区。
  判定是组合证据：候选行内元素 + 可见文字只有编号和分隔符（`1,2`、`3–5`、`[3]`）+ 数字都在链接里 + 每个链接有 DPUB 角色 / citation 字样，或指向本页且目标真的像参考文献（`li`、`doc-biblioentry`、`#ref/#bib/#cite/#fn`、reference / biblio class 等）。数学指数、序数、化学式（`<sub>`）、图表 / 章节锚点、站外链接、普通数字链接、链接包在上标外面（`<a><sup>2</sup></a>`）都不算。
  **图表交叉引用**（`isXrefEl`）：指向本页锚点、可见文字是图表标签的链接（Fig. 1、Figs. 2 and 3、Fig. 1, A and B、Table S1、Eq. 4、Movie S2、Supplementary Fig. 3）也是保留区（`kind: 'xref'`）；裸数字链接、站外链接、普通文字链接不算。
  **混合段落**：内容区域里「普通文字 + 一个或多个行内链接」现在也统一走混合行内渲染，不再要求段落先有引用 / 图表链接；普通链接当原子（`kind: 'link'`：节点身份 / href / 事件监听不变，简单 Text 标签通过 v1 翻译，复杂标签保留，补充材料可靠标签可本地化），@提及（`kind: 'mention'`）、notranslate（`kind: 'protect'`）照旧。整段就是一个链接（导航 / 按钮 / 纯链接卡片）或有块级子元素的容器不在这里处理，交给 `areaOf` / `flowTokens` / 原有 `injectReplace`。实现位置：`content/dom.js` 的 `hasMixedPlainLinkInside` / `isPlainLinkEl` / `keepRangesOf` / `injectMixed` / `DT.inject`。
  未启用 v1 的兼容单元渲染走 `injectCited`：先用 `DT.units.keepMarks` 取每个标记在「去掉标记和标记内容」的译文里的落点（同号重复只认第一次；不按原文逐字找 —— 引用只是几个数字，译文里本来就可能有同样的数字）。
  **仅译文**（`injectMixed`，混合行内安全渲染，取代 0.11.1 的 `injectCitedOnly`）：DOM 结构和可翻译文字分开 —— 原子（引用、图表链接、混合段落里的普通链接、提及、notranslate）原地不动，节点身份 / href / id / 事件监听都不变；
  原子之外的文字节点（含空白）全部清空，译文按原子的落点切成 N+1 段，作为新文本节点插在原子之间；新节点永远不进单元内部的链接（`safeSlot`），中文正文不会继承超链接。不移动原有节点，所有改动走 RenderTransaction。
  落点以[引擎 §3.6](docs/TRANSLATION-ENGINE-HANDOFF.md#36-原子顺序与渲染成功契约)为准：正文原子须保持目标token序与可信落点，不能句末吸附；仅文献引用可在同句内受限兼容定位，跨句或硬行不兼容时保留原文并报错；
  图表链接的标记丢了 → 按它的标签（Fig. 1 / 图 1）在译文里唯一定位、从正文里去掉（`recoverXrefMarks`）。`<br>` 分行或 `white-space: pre-wrap` 文本节点里的 `\n` 都逐行对齐（第 2 行起以 `<br>` 或新建的换行文本节点为边界，译文行数一致）。
  图表链接的可见标签在中文目标下按 `xrefLabel` 写成「图 1 / 表 1 / 式 1」；补充材料标签按 `linkLabel` 把 Supplement 3 写成「补充材料 3」（只对可靠标签、标签只有一个文本节点时；进事务，还原放回原文），对应不上就保留原标签。
  两组引用在原文里隔着字、译文里挨着 → 中间补一个逗号。注音元素（`kind: 'ruby'`）作为原子保留，周围正文照常翻译；模型把分行合并 / 拆开或落点定不下来时保持原文、注入结果写明原因，**不会降级成双语**；只有用户选择双语模式才走 `injectDual`。
  不藏引用（藏 = 丢引用），也不往别的句子里硬插。
  双语：译文节点按落点插原子的副本（`atomClone` / `citeClone`：去掉 `id` 和 `data-dt-*`，`href` / 上标样式 / `aria-label` / `title` 照旧，点了跳到参考文献 / 图表，参考文献里的返回链接仍指向原上标；图表链接副本的标签同样按 `xrefLabel` 写；副本带 `data-dt-cite`），
  notranslate / 提及照旧放原文文字；有结构性原子（引用 / 图表链接 / 混合段落普通链接）的标记丢了就一个副本都不放（原段落里的都完好）。悬停的 `mapFromNode` 按阅读顺序取译文节点里的所有文本节点。
  诊断按钮的 `placements` 记 `cite`：`exact` / `sentence` / `failed-only`（仅译文无法安全重建） / `dropped`（双语标记缺失）。
  缓存键是送翻文本：旧版本把引用压平进译文的条目（键里没有标记）不会被带标记的段落命中，不清用户缓存，旧条目随容量淘汰。
  提示词只在本批带标记时多一句「文献引用编号的标记紧跟所引词句，不另写、合并或删掉引用编号」，标记说明里点名「文献引用编号、图表编号、链接文字」。
- **注入结果分类**（`DT.inject` 写 `unit.injectResult` / `DT.lastInject`，返回值仍是 true / false）：`success` / `already-rendered` / `not-applicable` / `empty` / `stale-generation` / `stale-source` / `unsafe-structure` / `invalid-placement` / `invalid-inline` / `unsupported-inline-order` / `safe-degraded`。
  `main.js` 的 `tryInject`：`unsafe-structure` / `invalid-placement` / `invalid-inline` / `unsupported-inline-order` 是「模型给了译文、但写不进页面」，记进 `renderFails`（`{ text, stamp: DT.unitStamp(unit), code, reason }`），`DT.state.renderFailed` / `lastRenderError` 进 `dt:status`，
  **不算跳过、不记成已处理**；源文本和 DOM 状态（`DT.unitStamp` = 源节点签名）都没变时下一轮不再收、不再请求（确定性错误不无限重试、不重复计费），页面变了才重新收集；有效译文可命中缓存，协议失败不缓存且不自动追加付费重试。
  `stale-source` 标脏、本轮结束后重收；`stale-generation` 什么都不记；`already-rendered` / `not-applicable` / `empty` 照旧记成已处理。`DT.releaseReplaced` 也释放 `cited` 记录：站点改写后放回原文、按新内容重翻。
- **多译文节点**：同一个容器里多个 `[data-dt-target]` 是正常的；`cleanupDuplicateTargets` 只清理
  `data-dt-unit` 相同的克隆副本，不能按「同一父级只留一个」清理。

### 5.2.2 双向文字排版（RTL / LTR）

- **目标方向**：`content/direction.js` 提供 BCP 47 目标语言 → 方向映射。基础 RTL 语言包括 `ar he fa ur ps ckb ug sd yi dv` 等；`ug-Arab` / `ku-Arab` 为 RTL，`ug-Cyrl` / `ku-Latn` 为 LTR；中文、英文、日文、韩文等为 LTR。script 子标签优先于基础语言。
- **原始方向**：优先最近的显式 `dir="rtl|ltr"`，其次 `getComputedStyle(el).direction`，再退回文档 `dir` / `lang`；computed 为默认 LTR 且正文明显以 RTL 字符为主时用文字特征纠正。不能只用 `document.dir`。
- **双语**：`makeNode()` 给译文节点设置目标 `dir` / `lang`、inline `direction` 和 `unicode-bidi:isolate`；块级译文用目标方向的 `text-align:start`，源块居中 / 两端对齐时保留。原文节点方向不变。
- **仅译文**：完整独占正文块（`unit.whole`）在 `injectReplace` / `injectLines` / `injectMixed` 成功后用事务设置块 `dir` / `direction` / `text-align`；部分 / 共享容器不改父级，把写过的文本节点移进 inline `[data-dt-dir="wrap"]` 隔离壳（节点身份保留，`move` + `insert` 都进 RenderTransaction）。
- **混合内容**：`injectMixed` 的每段新译文在方向不一致时放入隔离壳，原始引用 / 链接 / Ruby / 图片保持自己的方向；完整混合段落可改整块方向。不要在用户译文里插不可见方向控制字符，也不使用 `bidi-override` / `html,body { direction:ltr !important }`。
- **样式 / 还原**：`content/styles/inject.css` 的 `.dt-target` 改为 `text-align:start` + `unicode-bidi:isolate`，inline 边距用 `margin-inline-start`。方向壳由事务移除并先把原文本节点放回；块方向的 `dir` / style 也由事务还原。悬停气泡保留原文方向，划词气泡用目标方向。
- **诊断**：`data-dt-dir` 的壳不进入切分 / 签名；局部混合结构无法安全保持顺序时明确失败，不自动改双语；纯 Ruby 段落仍走 `injectRuby` 的独立容器。

### 5.2.3 稳定正文：不因链接回退双语，不被自身 DOM 操作打断

- 仅译文不再走 `linkFallback = 'dual'`。`hasUnsafeInlineLink` 找不到安全结构时保留原文并写 `unsafe-structure / unsafe-inline-link`；只有用户主动选择双语才 `injectDual`。
- 中文学术引用常见 `[8]`、`［9］`、上标本地锚点和普通补充材料链接：带方括号的本地数字链接、上标本地数字链接、指向参考文献目标的数字链接进入 `keep`；普通 “See section 1” 数字锚点不误判。
- 医学上下文快照读取已替换单元的 `DT.replacedOf(el).src`，不读取页面上的译文；只有 `noteContextMutation` 记录的网站自身标题 / 章节 / DOM 变化才走 `contextChanged`。翻译器自己插入的译文、`data-dt-dir` 方向壳和移动后的原文本节点都算 own node，不触发补扫 / startOver。
- `DT.debugStats` / `DT.debugSnapshot()` 记录 `startOverCount`、`restoreCount`、`contextChangedCount`、`incrementalScanCount`、`injectDualCount`、`linkFallbackCount` 及最多 24 条原因；不输出正文，不持续写 console。

### 5.3 `textOf()` 必须排除自己的节点

`textOf(el)` 递归时跳过 `[data-dt-target]` 和 `[data-dt-ui]` 子树。
**否则**增量重扫时会把"原文 + 已注入的译文"当成新文本再翻一次，表现为同一段译文出现两遍。

### 5.4 视频字幕（YouTube / Bilibili，共用一套运行时）

```
来源适配（平台各一份）                         统一运行时（subtitles.js）
────────────────────                         ─────────────────────────
YouTube: /api/timedtext json3                ┌─ 统一轨道：platform / videoKey / trackKey / lang / kind / units
  youtube-hook.js (MAIN) 捕获播放器请求       │
Bilibili: /x/player/(wbi/)v2 轨道元数据      ├─ 每 200ms 按 video.currentTime 找当前句
  bilibili-hook.js (MAIN) 捕获 + replay       ├─ 只翻 [当前 − 3s, 当前 + 90s] 未翻过的，8 句 / 1000 字一批
  bilibili source 选当前激活轨道 + 白名单取 JSON └─ 叠层插在平台播放器里，z-index 30；平台类只隐藏当前播放器原生字幕
```

- **统一格式**：`{ platform, videoKey, trackKey, lang, kind, units: [{start,end,text}] }`。运行时不再解析 json3，也不认识 B 站 body；所有平台差异在 `DT.subtitleSource`。
- **YouTube**：`subtitles-source.js` 把 hook 的 json3 解析成统一轨道；地址带 `tlang` 时去掉后同源再取原文；CC 开关看 `.ytp-subtitles-button[aria-pressed]`；播广告时 `blocked()` 交还原生（V9：`adShowing()` 以前调用不存在的 `player()`，在 `p.v` 与当前视频不一致时抛 ReferenceError，整条回包被丢掉；现在改调 `playerView()`）；
- **Bilibili**：`bilibili-hook.js` 只观察播放器自己的 `/x/player/(wbi/)v2` 回包，带 bvid / cid / 官方字幕轨（含时限签名 `subtitle_url`），留最近几份供扩展晚启动时 replay。请求地址先按页面解析成绝对地址再比对主机和路径：真实播放器写的是协议相对地址 `//api.bilibili.com/x/player/wbi/v2`，`fetch` 也可能收到 URL / Request 对象。`bilibili-subtitles-source.js` 只接受 bvid 与当前页面对得上的回包，按播放器 `.bpx-player-ctrl-subtitle-language-item.bpx-state-active[data-lan]` 选轨；没有 active 类时只认元数据 `selectedLan` 或唯一轨道，并要求原生字幕层在显示（所以原生字幕用 `opacity:0` 收起，不用 `display:none`）。当前选中语言对应的不是这条轨道（换了语言、新轨道还没取到或取不到）时 `matches()` 立即让位；取字幕失败按 3 s / 10 s / 30 s 退避重试，播放器新回包（新签名地址）立即重试；字幕每段保留为独立显示单位，不跨段合并。`subtitle_url` 必须命中 `lib/subtitle-source.js` 的 HTTPS 官方 CDN 白名单，由后台 `subtitle:fetch` 取文本（无 Cookie、跟随跳转但最终地址仍须在白名单、流式读并在 2 MB 停）。
- **视频身份**：YouTube 用 `v`；Bilibili 用 `bvid + cid + 轨道 ID + 语言`。旧 `av` 地址在来源层本地转换为 BV 号，保留编号大小写，与 BV 地址共用轨道身份。分 P 只改 cid 也会换 track；换 BV 时 URL 未更新前旧回包不能接管；旧请求晚归由 `processSeq` / `gen` / `source.matches()` 丢弃。`?p=` 不是身份的一部分，cid 才是；但地址栏没有 `?p` 时按第 1 P 算，旧 P 轨道立即失效（V10）。回包 `seq` 必须是递增且不超过上次 200 的跳跃（V11），轨道 `id_str` 只认字符串 / 数字、对象一律退回 `id`（V12），避免页面伪造把来源层锁死或把两条轨道撞成同一个键。
- **字幕布局**：叠层出现后可在播放器右上角打开编辑器。位置与宽度用播放器百分比表示，字号用像素表示。拖动和滑杆先更新独立预览，保存后后台按播放器主机名写入本机设置，恢复默认删除该站布局。显示范围在播放器大小变化时重新约束，轨道与翻译任务由原运行时管理。
- **会话状态**：track 带 `identity / target / targetCode / style / intensity` 与 `gen / inflight / pending`。目标语言或风格变化只 `invalidate()` 译文与在途请求，原始轨道保留；目标语言 = 字幕语言、关 CC 或关闭字幕翻译只 `render(null)`，交还原生字幕。
- **缓存身份**：字幕请求带 `cacheScope`，但它只用来标识「这是字幕请求」；后台按**发送方标签页 URL** 认场景（Bilibili / YouTube），不按消息内容认。**Bilibili** 的缓存身份固定为 `subtitle-v1:content`，平台 / 视频 / cid / 轨道 / 源语言都不进键——同一段字幕文字（伪造的 cid / id_str 轮换、切 P 失败、播放器重拉）命中同一份缓存，不会再付一次钱；视频身份只用于显示与 `source.matches()`。**YouTube 本次不改契约**，仍是 `platform|video|track|lang`。这也不等于「重放永远零费用」：关浏览器（字幕缓存只在内存 / session）、缓存淘汰、目标语言 / 风格 / 模型 / 提示词配置变化、上一次失败后的重试，都会重新产生请求——它只保证「同一配置下的同一段文字，不会因为身份被换而重复付费」。目标语言、风格、模型、接口、术语和提示词仍由原有基础键负责，显示模式不参与。带 `subtitle-v1:` 的条目只进内存层和 session 层（`lib/cache.js` 的 `memoryOnly`），不写 `chrome.storage.local`，磁盘里不留观看记录；读到旧版本写进磁盘的字幕条目会删掉。
- **费用边界**（V8，只对 Bilibili 生效）：第一道闸是 0.13.1 的 `captionsOn` —— 原生字幕层不可见（关了 CC）时不接管、不产生请求；被伪造数据接管时，才由下面的内容键 + 预算兜底。字幕付费预算由后台按**标签页**记，跨标签页另有一份总量（`lib/subtitle-budget.js`）。计数在**每次实际 HTTP 发送前预留**、发送后按实际次数回填（一次 `chat` 最多 2 次，只有思考参数回退时才用到第 2 次），整批原文再按字符数记一笔——请求次数和字符数都不直接等于费用，但两个都卡。默认阈值是**保守估计、不是实测基线**：5 分钟滑窗 90 次 HTTP / 9 万字符，单标签页 2400 次 / 200 万字符，跨标签页每窗口 360 次 / 36 万字符、总量 6000 次 / 500 万字符。账本（含窗口）串行写 `chrome.storage.session`，service worker 被回收后限额不会从零开始；并发消息按 slot 缓存同一份状态的 Promise，不会各建一份。bvid / cid / id_str / cacheScope 都来自网页、页面脚本可以伪造，不能作为费用边界，也不参与预算键。超限时整批按失败落地并返回 `errorCode: 'subtitle_budget'`，`content/subtitles.js` 收到后把该轨道标成 `blocked`、停止自动翻译并给一次提示，换视频 / 刷新后新轨道恢复。**目前没有「手动继续」**；以后要加，确认必须放在扩展自己的弹窗里，页面内消息或 `continue: true` 一律不能解除后台限额——字幕叠层是普通 DOM + `pointer-events:none`，不是安全边界。回归见 `test/subtitle-budget.test.mjs`（纯函数）与 `test/subtitle-budget-pipeline.test.mjs`（真实 background + 假 fetch）。
- **播放器重建**：显示缓存绑定具体叠层（`shownOverlay`）；播放器 DOM 替换后即使文本相同也会重新写。切视频/分 P 只创建一个叠层，清理旧叠层。
- **测试**：`test/subtitles-session.test.mjs` 覆盖 YouTube A–Q 竞态；`test/bilibili-subtitles.test.mjs` 覆盖 Bilibili body 解析、轨道选择、bvid/cid 切换、旧响应晚归、缓存身份、关闭恢复和不全量预翻；`test/bilibili-hook.test.mjs` 直接运行页面钩子（协议相对 / URL / Request 写法）。`tools/e2e-extension.mjs` 默认整套里有离线 Bilibili（也可 `--bilibili-only` 单跑）：CDP 拦截出假视频页、播放器元数据和字幕 CDN，元数据由页面像真实播放器一样发协议相对地址的 XHR，经真实钩子 → 来源层 → 后台取字幕 → 运行时；`--bilibili-subtitles <url>` 在真实 B 站页面上走同样步骤（只拦截带 `rimefox_e2e=1` 的那条元数据请求），不读取真实字幕内容。
- **限制**：依赖 YouTube / Bilibili 的未公开接口和 DOM 类名，改版可能失效；B 站没有可用官方字幕轨时不接管，不做弹幕、直播、OCR、音频识别或绕过登录/会员。


---

## 6. 踩过的坑（按代价排序，别重犯）

| # | 坑 | 表现 | 现在的做法 |
|---|---|---|---|
| 1 | 译文插在源元素**外面** | 导航挤成一行、卡片标题浮在图片上 | 一律 append 到元素**内部末尾** |
| 2 | flex 容器把 `<span>` 块化 | 行内元素被当成独立块，译文叠在原文上 | 判定改为"整行当一个单元" |
| 3 | 父级对"子级全已翻译"做 fallback | 同一段译文重复 2~4 遍（有几层容器就几份） | `usableChildren()===0` 时直接返回，不再整体翻 |
| 4 | `textOf` 用 `innerText` | 把译文算进源文本 → 重复 | 自建递归，跳过自己的节点 |
| 5 | 用 `display:none` 隐藏原文实现"仅译文" | 容器塌陷、译文跟着消失 | 改为原地替换文本节点 |
| 6 | 按 `aria-hidden` 跳过 | 弹层打开时站点给背景加 aria-hidden → 整页译文消失 | **不要**按 aria-hidden 跳过 |
| 7 | 按 `opacity:0` 跳过 | 导航下拉菜单被跳过 → 展开后是原文 | 只跳过 `display:none` |
| 8 | MV3 service worker 被回收 | `sendMessage` 的 Promise 永不 resolve → 永远"翻译中" | `DT.send` 自带 90s 超时 + 看门狗复位 |
| 9 | URL 变化就全量清空重翻 | 点开帖子/弹层时整页闪烁 | 记 `data-dt-sig` 源文本签名，只撤掉真变了的元素 |
| 10 | 弹窗等 `dt:toggle` 完成 | 面板一直显示"未开启"，翻完才跳变 | `toggle` 立即返回 + 弹窗 400ms 轮询 |
| 11 | 其它翻译扩展 / 浏览器自带翻译同时在跑 | 页面已被换成中文 → 我们全部跳过，看起来"没工作" | 启动时检测并提示用户关掉另一个 |
| 12 | 看门狗按"总耗时"判卡死 + 全局 `abort` 标志 | 长页面翻到 90 秒被误杀，之后增量补翻永久失效 | 按"多久没有批次返回"判；用 `runId` 作废旧一轮，不留全局中止状态 |
| 13 | 失败（`null`）和"模型返回空"混为一谈 | Key 无效时提示"已翻译 N 段" | 后台：`''` = 无需翻译，`null` = 失败；内容侧分别计数 |
| 14 | 用 `el.tagName` 直接查表 | SVG 的 tagName 是小写，`<svg><title>` 抢走链接译文 | 一律 `tagOf(el)` 转大写；拼文本/替换时绕开 `NON_TEXT_TAGS` |
| 15 | 替换型元素只记原值 | 站点改字后不再重翻；还原时旧原文盖掉新内容 | 同时记"我们写入的值"，对不上就放回待翻译、还原时不碰 |
| 16 | 失败段每次补扫都整页重发 | Key 无效 / 限流时，每次点击、悬停都打一波请求，429 越试越重 | 按段落退避（5s/15s/45s，第 4 次失败放弃，`RETRY_DELAYS`）；不要整页一起退避，否则一批固定出错的段落会拖住新内容 |
| 17 | `config:get` 把整份配置（含 API Key）发给内容脚本 | 每个网页的渲染进程里都有一份 Key | 只给 `hasKey`；`storage.local` 收紧为 `TRUSTED_CONTEXTS`；配置变更走 `dt:configChanged` 广播 |
| 18 | 请求超时按总时长算（0.4.2） | DeepSeek 非流式先回响应头、生成期间发空行保活；生成超过 60s 的批次全被中止重试，永远不成功 | 按"多久没收到数据"计时（每块数据重置），另设 180s 总上限 |
| 19 | 内容侧并发写死 3、按文档顺序从头翻、一批 2000 字符 | 设置里的并发不生效；人在页面中间要等上面全翻完；首屏要等一整批生成完 | 并发跟设置走；每次取批按离屏幕距离排序；屏幕内批次 ≤3 条 / ≤500 字符 |
| 20 | 收集上限把"不送翻"的单元也算进去 + 观察器不再被自己的译文触发（0.4.2） | 超长页面（>上限）后半段永远不翻 | `collect(root, accept)` 只算送翻的；收满了本轮结束后接着收 |
| 21 | 以为页面内快捷键能兜底"被其它扩展占用的 Alt+A" | 装了其它默认 Alt+A 的扩展时，Option+A / Alt+A 完全没反应 | 占用发生在浏览器层，页面收不到按键；改为显示 `chrome.commands.getAll()` 的实际绑定，没绑定就引导去快捷键设置页 |
| 22 | service worker 里用 `tabs.query({currentWindow})` 找当前标签页 | 快捷键偶尔找不到标签页 | 用 `onCommand` 传进来的 `tab`，退回 `lastFocusedWindow` |
| 24 | 直接请求 YouTube 字幕地址 | 200 + 空内容：地址要带播放器生成的 `pot` 令牌 | 页面主环境挂钩播放器自己的请求（`youtube-hook.js`）；要别的轨道时拿它的地址改参数同源再请求 |
| 23 | 用 `getComputedStyle().height` / `lineHeight` 判"单行"，控件判定只看元素自身 | GitHub 顶栏 `Code / 代码` 两行堆叠、整页错位：链接里的行内 `<span>` 高度是 `"auto"` → NaN → 不替换 → 追加把导航挤成两排；`line-height: normal` 同样 NaN | 统一走 `DT.areaOf()`：沿行内包裹链找所属控件；单行看 `getClientRects()` / `getBoundingClientRect()`，行高 `normal` 按字号 × 1.2 |
| 25 | 把 computed 字号 / 行高按 px 复制给译文，并依赖 `<html data-dt>` 控制样式 | Aeon 的 H1 是 `72px/72px`（窄屏 `42px/42px`），中文标题异常放大、行高重叠；Next.js hydration 删掉 `data-dt` 后 `.dt-target` 归一化整组失效 | 译文用 `inherit` / `em` 跟随原站响应式；CJK 大标题 0.8em、紧行高 1.25；`::first-letter` 归一化；`data-dt` 被删时 MutationObserver 补回 |
| 26 | 仅译文把多行段落整段写进第一个文本节点 | Pixiv 小说几行对白并成一大段，段尾留一串空行（`<br>` 还在、后面的 span 被清空） | 送翻保留分行，按行写回；行数对不上时收起多余 `<br>`（5.2.1） |
| 27 | 句数不同时按相对位置猜对应句 | 悬停气泡显示相邻句子的原文，看起来像「翻译错位」 | 0.9.1 删除比例猜测；0.9.3 改为动态规划 + 句界置信度：两可的句界合并成组，宁可高亮两句也不配错 |
| 28 | 同一容器多段落仍 append 到元素末尾 | 青空文库式「段1<br><br>段2」全部原文在前、译文堆在页尾 | 0.9.1 ParagraphUnit + 分隔 `<br>` 锚点；只有独占元素才 append |
| 29 | 多个段落译文共享一个容器就按「同父级只留一个」清理 | 克隆清理把兄弟段落的译文节点删掉（E2E 抓到） | `cleanupDuplicateTargets` 只删 `data-dt-unit` 相同的克隆副本 |
| 30 | 仅译文把整句中文写进 `<ruby>` / 全局隐藏 `<rt>` | 中文被 Ruby 排版规则撑开；未翻译段落的假名也没了 | 关联 Ruby 段落走 `injectRuby`：清空正文 + 只隐藏本段 `rt/rp` + 独立译文节点 |
| 31 | `paragraphsOf` 只认规范化文本里的 `\n\n` | 真实 Aozora 用「单 `<br>` + 全角缩进」，整篇被当成一个单元：双语 1 个译文节点堆页尾、仅译文清空正文后留下一串 `<br>` 巨大空白 | 0.9.2 `textMap` 在 trim 前记录源码换行 + 全角缩进，按排版语义分段；保留 `<br><br>` 规则；无法识别时按行兜底 |
| 32 | Ruby 只按字符映射关联 | 基字是 `<img class="gaiji">` 的外字 Ruby 没有文本字符，仅译文残留 3 个 `rt` 假名（真实《罗生门》） | `rubyAnnotationsFor` 再用本段 DOM Range 扫一遍所有 `<ruby>` |
| 33 | 多段落共用容器时仍按 HTMLElement 记状态 | 一段失败 / 抖动会清掉或拖住同容器其它段；懒翻译把整个容器当一个矩形 | 0.9.2 `settled` / `failures` / `churn` 改为「元素 → Map(签名+段序号)」；`DT.rectOfUnit` 用段首文本节点算矩形 |
| 34 | 句级高亮只认模型返回的 parts | 0.9.1–0.9.2 实际几乎总是整段高亮：对齐不进缓存、后台重启即丢、模型不按格式输出、本地断句与模型句数不一致（`home.11 Since` 不断句）都会让校验失败 | 0.9.3 本地对齐兜底（`units.alignLocal`），断句认脚注号 / 缩写 / 首字母 / 小写续接；模型对齐仍优先 |
| 35 | 双语模式也弹对照气泡；单行段落标「行级对应」 | 原文和译文都在页面上，气泡挡住下面的正文；一行一段时「行级」其实就是整段 | 双语只高亮不弹气泡；行级只在两边都 ≥2 行且行数相同时成立 |
| 36 | 结构化对齐的输出指令只写「第 i 段的译文对象」、示例译文固定中文 | 目标语言选英文、开着悬停对照（多句段落走 align）时日文回中文；同一目标语言下普通模式正常 | 两种模式共用「唯一目标语言：Name (code)」；`parts[].t` 点名目标语言；示例只用占位文字，并说明字段名不是译文语言（0.9.6） |
| 37 | 拖拽要等第一次 pointermove 才 setPointerCapture | 第一次移动正好落进页面 iframe 时，顶层文档收不到 pointermove，拖拽永远起不来（0.9.4 / 0.9.5 e2e 一直失败） | 小球 pointerdown 就捕获指针；面板按钮不提前捕获（0.9.5 `d9189c1`） |
| 38 | 自动隐藏按固定的 14px 换算整块 dock 的位移 | CSS 的 100% 是 dock 宽度，小球又在 dock 里居中，结果球几乎整个藏到屏幕外 | 小球水平居中，整块挪 50% = 球心贴边 = 露出半球；起拖前把这段位移折算进 host 坐标（0.9.6） |
| 39 | 自检里同步量 getBoundingClientRect 时不关过渡 | 读到的是过渡起点（style.left 已是 700、rect 还是 0），几何用例假失败 | 几何用例先关 host 的 left 过渡和 dock 的 transform 过渡再量；动画交给真实浏览器 E2E（0.9.6） |
| 40 | `data-dt-src` 一打上，`isSkipped` 就让整棵子树永远跳过 | 双语模式站点改了字，旧译文一直挂着（`refreshStale` 只在网址变化时跑）；`<li>` 只翻了直接文本，子菜单显示出来后永远不翻 | 有渲染记录的已翻译元素签名变了就重新检查；own 单元不覆盖子元素，子菜单露出来按局部段落重收（见 5.1） |
| 41 | 局部段落的形态跟着子块的翻译状态变（0.9.7） | flex 行里的按钮被原地替换、打上 `data-dt-src` 后，下一轮容器变成 own 单元：第一段译文被撤掉，新单元被最后一段的旧译文节点挡住注入失败，每轮重收、重发同一段（命中缓存也要走一趟后台，缓存没了就重复计费），日志里什么也没有 | 局部段落判定排在「子元素全被跳过」之前；`settleForm` 记形态，变了先撤双语再收；`DT.inject` 拒绝时打日志，`main.js` 记成已处理、不再原样重发（见 5.1） |
| 42 | 长段落切片切在保留区标记中间 | 一片以 `<k1>` 结尾、下一片只有 `</k1>`，两片都不成对，后台不加「原样照抄」说明；模型丢了标记，仅译文走兜底把 notranslate 的内容藏起来换成译文 | `DT.splitLong` 的句末切点和硬切点都避开 `<kN>…</kN>`，整段只剩一个超长保留区就不切 |
| 43 | 上标文献引用被当成普通文字（Nature） | 「…diseases1,2.」整句送翻：仅译文把译文写进第一个文本节点、清空链接里的数字，上标和跳转都没了，模型写的数字留在正文里；双语译文里只是普通数字。保留区原来的兜底（整句写进别的节点、隐藏保留元素）对引用也不行：藏了就丢引用，不藏就数字重复 | 上标引用当保留区；带引用的单元走 `injectCited`：仅译文在引用边界创建文本节点（词级 / 句级 / 漏标记恢复），不能安全重建就保持原文报失败；双语放上标副本（见 5.2.1） |
| 44 | 开关按「内框 = width × height」写 `top: 2px` 和 translate 行程 | 全局 `* { box-sizing: border-box }` 让 1px 描边吃掉内框：透镜上 2px 下 0px、开状态贴住右边框；它又管不到 `::before / ::after`，减少透明时 2px 描边把透镜撑出槽外；开状态填充只到透镜中心，玻璃把断口折射成偏在一边的「小球」（0.10.0） | 设置页和弹窗共用 `ui-tokens.css` 的 `.switch`：只认 `--switch-w / -h / -border / -pad / -knob-w`，填充和透镜用 top / bottom 贴内边缘、border-box，开 / 关只改 `translate`，开状态填充铺到透镜右缘；透镜尺寸改了要同步 `ensureGlassFilter` 的贴图尺寸 |
| 45 | 图表链接（Fig. 1）被当成普通行内链接（Science） | 引用和 Fig. 1 混排的段落：`hasUnsafeInlineLink` 拒绝整段引用重建（`injectCitedOnly` 返回 false），段落一直是英文；`tryInject` 又把注入失败记成跳过 + 已处理，之后再也不重试；只有图表链接的段落在仅译文下退回双语 | 图表链接是原子（`isXrefEl`），混合段落里普通链接也是原子，`injectMixed` 原地重建；`DT.inject` 给出结果分类，DOM 注入失败不算跳过、页面没变不重发（见 5.2.1） |
| 46 | 在 MSIX 打包的桌面应用（如 Claude 桌面版）的内置终端里运行 OCR 安装器 | 安装输出、`--diagnose`、终端里查的注册表都正常，Agent 自己启动的 Chrome 也能连上；使用者正常打开的 Chrome 始终「未检测到本地 OCR 组件」（`Specified native messaging host not found.`） | 写入被重定向到 `%LOCALAPPDATA%\Packages\<应用>\LocalCache`，且随应用版本 / 会话变化。按 [INSTALL 的排查](native/ocr-host/INSTALL.md#安装后仍显示未检测到本地-ocr-组件) 安装后检查，同终端卸载，由使用者在开始菜单 PowerShell 安装；不要用 Agent 启动的浏览器当证明 |

---

## 7. 调试手册

### 7.1 自检页
```
chrome-extension://<扩展ID>/selftest/index.html
```
纯前端用例覆盖切分、注入、替换（含区域判定 `DT.areaOf`）、还原、长文拆分、调度纯函数、简繁区分、近似重复闸门、YouTube 字幕解析与拼句（`DT.subs`）、趣味翻译单元判定、逐句悬停对照（`DT.hover`）、站点规则区域、网页外观（强调色 / 排版 / 明暗 / 夜间）、悬浮入口（含半隐藏：左右贴边露半球 / 展开收起 / 关闭自动隐藏 / 中间不缩进）、Aeon 风格大标题 / 首字下沉 / 紧行高 / 引用富文本 / 窄容器 / 仅译文首字下沉拆分回归、小说正文分行（`tpl-novel`：span + `<br>`、连续空行、pre-line、对白、行内强调、模型合并 / 拆分行、还原、切换模式、途中改原文）、0.9.1 青空文库式 3 段拆分与锚点、Ruby（普通 / rp / rb / 多个混合 / 未翻译不受影响 / 释放）、结构化对齐的合法 / 非法 / 一对多 / 多对一、断句（缩写 / 首字母 / 脚注号 / 小写续接）、本地句子对齐（一对多 / 多对一 / 数字锚点 / 调换语序整段合并）、悬停句级 / 行级 / 段落级（双语不弹气泡、没有模型对齐也逐句）、代际隔离与段落级 SPA 更新、真实《罗生门》夹具（单 `<br>`+全角缩进 / rb/rp/rt / 图片基字 Ruby / 只有 fixture 时也要跑）、0.9.7 容器保护（直接文本 + 块级 / 控件子元素不整块替换、句子不被拆、嵌套列表 / `<main>`、正文夹标题的注音归属、引用块前后分段、懒翻译第二轮仍收子段落、诊断一致）、已翻译元素重新检查（双语改字重收、只改样式不重翻、子菜单露出补收 / 译文挪到子菜单前、祖先 class 展开、仅译文不闪、整块改下钻不重复、行内子元素并成整段、原文藏起来撤译文）、段落里的保留区（notranslate / translate="no" / 站点规则排除：送翻标记、双语、仅译文原地分段写回、换序 / 漏标记兜底、GitHub 式行内 code、分行段落、0.9.7 局部段落、own 单元和局部段落直接子级的保留元素（隐藏 / 块级的不收、旁边已翻过的子元素不动）、还原逐字一致）、0.9.8 容器形态与保留区边界（flex / grid 块化的链接 / span 仍是一句、子块翻完后仍是局部段落并收敛、形态变化撤旧译文、碎片过滤不变形、局部段落 firstNode、长段落切片不切开标记、`!important` 下兜底藏得住、行内样式逐字还原、带链接 / 图标的保留元素不藏、少回一行时保留行不藏）、文献引用（`tpl-nature-cite` 是 nature.com 的真实段落 DOM：收集与标记、双语上标副本 / 点击跳转 / 无重复 id、仅译文原地写回、换序挪句末、丢标记降级、改号 / 抄重 / 编号不成链接、长段落切片、双语和仅译文的悬停逐句、数学上标 / 序数 / 化学式 / 站外链接 / 普通链接不误判、Wikipedia 引注与 Markdown 脚注照认，都校验还原逐字一致）、混合行内内容（Science 等价段落：引用 + Fig. 1 图表链接整段原地翻译、链接节点 / 属性不变、「图 1」标签与点击、嵌套父节点、图表链接紧挨引用、只有图表链接、`<br>` 分行、丢图表标记、引用 + 普通链接、注音段落的失败分类、切换模式 / 撤销 / 重翻 / 站点改写后重翻）。**改 `dom.js` 前后必跑。**（真实 Chrome 里自动跑：`node tools/e2e-extension.mjs` 的「自检页」一节）

命令行在两种动画偏好下各跑一遍（CDP 模拟 `prefers-reduced-motion` 为 `no-preference` / `reduce`，失败时打印失败项；CI 的 browser 任务用的就是它）：`node tools/check-selftest.mjs`。减少动画模式下悬浮入口按设计关闭位置过渡，自检对两种模式分别断言。

> 用例条数以自检页输出的 `通过 / 总数` 为准，本文不记数字：上次记数字，三个地方记成了 163 / 201 / 211。

### 7.1b Node 单测（接口层）
```
node test/engines.test.mjs     # 三种协议的请求构造 / 回包解析 / 错误映射 / 模型列表请求
node test/session-keys.test.mjs # 会话 / 设备 Key、旧配置迁移、日志恢复、并发保存与配置广播
node test/auth-pause-pipeline.test.mjs # 真实后台 + 假 API：鉴权暂停、旧请求隔离与可信恢复
node test/config.test.mjs      # 配置迁移 / 按服务商隔离 / 导入校验（含术语表）/ 删除自定义服务商 / 输入框目标语言
node test/providers.test.mjs   # 提供商模板完整性 + 关闭思考参数
node test/parse.test.mjs       # 回包解析 parseArray / parseAlignedArray（结构化句子对齐）/ 换行规范化 / 写入前校验 / 思考过程兜底 / 输出长度护栏 / 单条拆句拼回
node test/inline-protocol.test.mjs # 行内格式协议：INLINE_VERSION、标记解析 / 校验、形似标记与空标签拒绝
node test/inline-pipeline.test.mjs # 行内协议 + 真实 router/provider（可控本地模型）：标记原样、切片、降级、缓存身份
node test/output-acceptance.test.mjs # 模型回包验收：语言错误 / 空正文 / 行内标记损坏 / 正确译文与缓存
node test/cache.test.mjs       # 三层缓存：落地恢复、字节预算、删除、清空、分段落盘与旧格式迁移
node test/background-state.test.mjs # 真实 router / config / cache + 内存存储与假接口：后台状态与并发行为，不发付费请求
node test/translate-pipeline.test.mjs  # 真实 background.js + 假 fetch：多转义换行、旧缓存修复、JSON 包装拦截、可修补格式不拆批、在途请求去重、术语改动、glossary:add、命中术语才注入提示词、输入框 noCache、align 对齐 / 旧缓存降级、目标语言（align / 普通 / 坏缓存定向失效 / 不写坏缓存）、文献引用不命中旧的压平缓存且旧条目不被清空
node test/prompt.test.mjs      # 提示词：普通 vs 趣味风格、align 结构化输出、温度、保留分行规则、简繁转写、两种模式共用的唯一目标语言、保留标记（含文献引用编号）只在带标记的批次出现
node test/lang-guard.test.mjs  # 目标语言保守校验：拉丁目标回中文 / CJK 目标回整段英文 / 正常混排 / 专名清单 / 短文本
node test/language-context.test.mjs # 自定义目标语言 / 趣味强度 / AI 精翻上下文：纯函数与缓存身份回归
node test/professional-engine.test.mjs # 专业 Registry 与引擎：通用 / 医学档案注册与策略选择
node test/professional-validation.test.mjs # 本地校验规则：数字 / 单位 / 否定与因果，严格复核的触发条件
node test/professional-config-storage.test.mjs # 专业字段的旧配置迁移、导入导出与旁路缓存保留
node test/professional-pipeline.test.mjs # 真实后台 + 假付费服务：专业模式管线、缓存隔离与费用边界
node test/medical.test.mjs     # 医学数据完整性 / 术语匹配 / 用户优先级 / 提示词 / 缓存键
node test/medical-evaluation.test.mjs # 离线评测方法与构造输出（tools/evaluate-medical.mjs），不生成真实模型结论
node test/provider.test.mjs    # 思考模式吃空 content：关思考重试、错误信息、记住服务端不认的思考参数
node test/glossary.test.mjs    # 术语表：清洗 / CSV 往返 / 命中 / 提示词与指纹 / 按命中算的缓存指纹 / 一键收录 upsert
node test/glossary-notes.test.mjs # 术语说明与例外：纯数据 / 提示词 / 缓存测试，不调用模型
node test/glossary-notes-pipeline.test.mjs # 真实后台 + 存储 + provider（假模型）：说明与例外进提示词和缓存身份
node test/i18n.test.mjs        # 界面中英文：静态文案 / 动态状态 / t() / 校验提示全覆盖
node test/appearance.test.mjs  # 强调色、译文排版变量、自定义 CSS 清洗
node test/site-rules.test.mjs  # 站点规则匹配 / 校验 / 合并、夜间名单、配置导入
node test/welcome.test.mjs     # 首次安装判断 / 语言默认值 / 欢迎页资源、英文覆盖、权限与后台接线
node test/privacy.test.mjs     # 本地脱敏 / 恢复纯函数：识别、占位符、fail-closed 恢复
node test/privacy-pipeline.test.mjs # translate 路由集成：发出去的是占位符、回来已还原、映射不落盘、失败不出半截译文
node test/subtitles-session.test.mjs # 字幕运行时 A–Q：语言/视频切换、异步轨道、播放器重建、CC/开关、广告
node test/bilibili-subtitles.test.mjs # Bilibili 解析、轨道选择、bvid/cid 切换、旧响应、缓存身份、关闭恢复、URL 白名单
node test/subtitle-budget.test.mjs # 字幕付费预算纯函数：滑窗、总量、SW 重启只恢复总量、损坏数据不放额度
node test/subtitle-budget-pipeline.test.mjs # 真实 background + 假 fetch：换 cid 只请求一次、61 批起停发、标签页隔离、session 持久化
node test/usage.test.mjs       # 三协议 usage 提取 + 统计聚合
node test/usage-pipeline.test.mjs # 假 chrome/fetch：请求数、缓存、拆批、部分成功、usage 汇总
node test/hover-config.test.mjs # hover:set 严格布尔、重复写、无网络请求、并发保存不丢项
node test/content-main.test.mjs # 内容脚本调度：注入失败（模型已给译文、DOM 写不进去）不算跳过、页面没变不重发；自动翻译只在顶层页面、配置广播改模式 / 语言时整页重建、保留区送翻、注入被拒不再重发、长段落切片不切开保留区
node test/sentence-align.test.mjs # 悬停对照的断句（缩写 / 脚注号 / 小写续接）与本地句子对齐：38 段人工语料每个句界都对
node test/glass-dock.test.mjs # 液态玻璃：槽位几何 / 竖向槽位 / 橡皮筋 / 最近槽位 / 三通道滤镜
node test/dock.test.mjs        # 悬浮入口位置纯函数 DT.dockPlace / DT.dockDefault：吸附 / 悬浮 / 夹回 / 窄屏 / 坏值
node test/content-injection.test.mjs # 补注入清单与 manifest 完全一致（units / input / shadow / B 站适配器不漏、顺序不乱）
node test/switch-geometry.test.mjs # 开关：设置页 / 弹窗共用一套几何变量，透镜尺寸 = 玻璃滤镜贴图尺寸，页面里没有第二份实现
node test/ui-theme.test.mjs    # 扩展页面主题：options / popup 各自一份合并到 lib/ui-appearance.js 后行为一致
node test/package-store.test.mjs # 打包白名单：商店包与 Release 包只收运行时文件，自检页与测试不进包
```
> 每个文件的条数以 `node --test` 的输出为准，本文不维护数字。

需要 Node 18+（`tools/e2e-extension.mjs` 用内置 WebSocket，要 Node 22+）。仓库根的 `package.json` 只为了让 Node 把 `.js` 当 ESM（`type: module`），扩展本身仍然零构建。

### 7.1c 真实浏览器端到端检查（发版前）
```
node tools/e2e-extension.mjs                                                  # 文章页 / 划词 / 加入术语表 / 输入框翻译 / 仅译文 / 还原 / 文献引用（Nature 上标，真实点击）/ 混合行内（Science 引用 + 图表链接）/ Shadow DOM 夹具 / 配置广播 / 简繁 / 缓存落盘 / 设置页 / 自检页
node tools/e2e-extension.mjs --youtube "https://www.youtube.com/watch?v=iG9CE55wbtY"   # 再加 YouTube 真实页面的双语字幕
node tools/e2e-extension.mjs --bilibili-only  # 离线假 B 站页面 + 合成字幕轨，经真实页面钩子（默认整套也会跑）
node tools/e2e-extension.mjs --bilibili-subtitles "https://www.bilibili.com/video/BV1is421u7Xc/"  # 真实 B 站页面 + 合成字幕轨，同样经真实钩子
node tools/e2e-extension.mjs --chosun-live  # 真实朝鲜日报正文的韩文→中文目标字体 A/B（本地假翻译，不发真实付费请求）
node tools/e2e-extension.mjs --aozora-live   # 真实青空文库《罗生门》验收（需要能上 aozora.gr.jp；诊断写 docs/verification/）
node tools/e2e-extension.mjs --bilibili-live  # 真实 B 站视频页评论区验收（需要能上 bilibili.com；未登录只显示首屏，滚动 / 楼中楼会显示未验证）
node tools/e2e-extension.mjs --headed --science-live  # 真实 Science Advances 论文页（Cloudflare 需要 headed；只验证引用识别 / 注入 / 还原，不调用真实模型）
node tools/e2e-session-keys.mjs             # 会话 Key、设备记忆、完整浏览器重启 / 扩展重载、20 标签与鉴权暂停（RIMEFOX_TEST_UI_LANG=zh|en 指定界面语言；CI 的 Chrome 用 zh、Edge 用 en）
node tools/e2e-options-save.mjs             # 设置页保存途中改表单不被回填、保存串行、测试连接 / 悬浮窗位置入口、读配置丢包 / 被拒仍能初始化（同样认 RIMEFOX_TEST_UI_LANG）
node tools/e2e-extension.mjs --selftest-only  # 只跑离线自检页
node tools/e2e-extension.mjs --medical-only   # 只跑弹窗 + 医学专业模式
node tools/stability-audit.mjs                # 真实 Chrome 长文 / 大量段落 / 动态 / 内存基准（直接页面）
```
真实 Chrome（`--browser` 或环境变量 `RIMEFOX_BROWSER` 可换成 Edge）+ CDP `Extensions.loadUnpacked` 加载工作树 + 本地假 OpenAI 兼容接口，不需要 API Key，不进 CI（要真实浏览器，YouTube 还要能上网）。
`--verbose` 打印扩展调试日志、YouTube 字幕请求 / 响应、钩子消息和广告开始 / 结束；`--youtube-only` 跳过文章页和设置页；`--headed` 显示窗口。
YouTube 检查固定切到英文字幕轨再翻成简体中文（YouTube 会按地区自动选中文字幕，和目标语言相同时扩展按设计不接管），遇到广告能跳就跳、跳不过就等它播完；YouTube 每次的加载情况不同，失败时先加 `--verbose` 重跑看是哪一步

Chrome 156 在部分 DSH / 沙箱环境里需要只加 `--no-sandbox` 的包装脚本才能稳定加载未打包扩展。示例：

```sh
cat >/tmp/rimfox-chrome-nosandbox.sh <<'SH'
#!/bin/sh
exec "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --no-sandbox "$@"
SH
chmod +x /tmp/rimfox-chrome-nosandbox.sh
node tools/e2e-extension.mjs --browser /tmp/rimfox-chrome-nosandbox.sh
```

真实网页验收加 `--evidence-dir /tmp/...`，避免把临时截图写进仓库。

### 7.1d 确认 Chrome 加载的是最新代码

未打包扩展按**目录路径**加载，扩展 ID 由路径决定；切换分支、切换工作树或拉取新代码都不会自动更新已经加载的扩展。扩展页显示 manifest 版本号也不能证明代码包含当前分支的全部改动。

排查顺序：

1. 在 `chrome://extensions` 打开卡片详情，确认「已加载来源」目录；或打开扩展自己的 options 页，从地址栏 `chrome-extension://<id>/...` 读 ID。
2. 用 Python 算目标目录的未打包 ID，和地址栏对比（不一致就是加载了别的目录）：

```bash
python3 - <<'PY'
import hashlib
path = '/absolute/path/to/edge-bilingual'
h = hashlib.sha256(path.encode()).hexdigest()[:32]
print(''.join(chr(97 + int(c, 16)) for c in h))
PY
```

3. 在 `chrome://extensions` 点「重新加载」，关闭并重新打开设置的 options 页；至少确认一个新功能入口。仍是旧界面就再点一次重新加载。
4. 换到另一个目录加载会得到**新的扩展 ID**，原 ID 的 API Key / 配置不会共享；要保留设置就切换原目录所在分支，不要换路径。

### 7.1e 独立 QA 与假接口约定

- 独立 QA 使用隔离 clone，固定验收 HEAD；QA 不修改源码、不 commit、不 push，记录每条命令的退出码和日志。
- 不使用真实付费模型。扩展 E2E 使用本地假 OpenAI 兼容接口和独立 `user-data-dir`；真实网页（青空文库 / 朝鲜日报等）也只接假接口，用它们验证 DOM、结构和还原，不宣称真实译文质量。
- 假接口必须按目标语言回包。例如目标为中文时不能只回 `译:English`，否则新语言守卫会正确判为错误语言而不写缓存，缓存回归会被误报为产品缺陷。先确认产品行为，再调整夹具；不要为了测试变绿放宽生产校验。
- 新增下拉框、翻译生命周期、请求次数、缓存身份的改动，必须有真实 Chrome E2E 证据；Node 单测和离线自检不能单独证明「切换 0 请求」或「旧译文仍保留」。

### 7.2 页面诊断
设置页「高级 → 页面诊断」→ 选一个已打开的网页，生成 JSON 并复制到剪贴板（0.16.5 及以前在弹窗底部）。页面在扩展安装前打开时先经 `ensure` 补注入再试。**默认输出已脱敏**（`redacted: true`）：`url` 只留 origin + pathname（file: 留路径；其它协议只留协议名），`units[]` / `skipped[]` / `placements[]` 去掉文字预览。设置页复制前还会再用 `lib/diagnostics.js` 的 `redactDiagnostic()` 强制过滤旧版内容脚本可能返回的预览字段。报告包含：

- `units[]`：每个翻译单元（tag / class / display / position / 是否因过短跳过 / 是否被判成已是目标语言）
- `skipped[]`：被跳过的元素及**原因**（`display:none` / `tag-skip` / `already-translated` / `our-ui` / `our-node`）
- `placements[]`：每条译文的投放记录（`where: inside|replace`，是不是 span）
- `summary`：计数

页面控制台也能取：`copy(JSON.stringify(__DT_LAST_DIAG))`。仅在本地控制台显式调试时可调用 `DT.diagnose(limit, { raw: true })` 取回旧版的完整 URL 与文字预览；该结果不要直接粘贴到公开 Issue。

### 7.2b 局部文字样式诊断（韩文随机加粗）

对异常中文文字，在页面控制台执行：

```js
copy(JSON.stringify(__DT.inspectTextStyle('异常中文', 20), null, 2))
```

返回每个命中文本节点的实际 `getComputedStyle()`（font-weight / font-size / font-family / font-style / line-height）、祖先链（STRONG / B / SPAN / class / style）、所在翻译单元、**写入前**的 DOM 摘要与祖先链，以及当前 DOM。`__DT.styleBoundaryAware === 1` 表示加载的是含样式边界修复的 0.11.6 脚本；如果为 undefined，说明 Chrome 仍加载旧扩展实例，需要重新加载本地扩展或刷新扩展页。

### 7.3 日志
- 设置页勾选「输出调试日志」→ 网页 Console 过滤 `[凛狐]`
- API 报错原文：`chrome://extensions/`（Edge：`edge://extensions/`）→ 卡片 →「Service Worker」→ 控制台

---

## 8. 配置项（以 `lib/config.js` 为准）

> 本表是**参考快照**，权威来源永远是 `lib/config.js` 的 `DEFAULTS` 与 `mergeConfig`。
> 改了配置项就顺手改表；对不上时以代码为准，不要反过来改代码迁就文档。

| 键 | 默认 | 作用 |
|---|---|---|
| `currentProvider` | `deepseek` | 当前服务商（内置模板 id，或 `__custom__` / `custom:N`） |
| `providerConfig` | `{}` | 可信运行时合成 `{engine, baseUrl, apiKey, model, keyStorage}`；落盘布局见 §4.7，Key 不进内容脚本 |
| `customProviders` | `[]` | 用户保存并命名的自定义服务商 `[{id, name}]` |
| `temperature` | 0.2 | 采样温度，随请求发送；选了文言文 / 猫娘时由风格自带的温度覆盖（`prompt.js` 的 `temperatureFor`） |
| `timeoutMs` | 60000 | 单次请求的「多久没收到数据」超时；另有 180s 总上限（见 §6 坑 18） |
| `thinkingMode` | `off` | `auto` / `off` / `custom`，见接口层一节（0.5.1 前默认 `auto`） |
| `thinkingExtra` | `''` | `custom` 时合并进请求体的 JSON 字符串 |
| `targetLang` | `zh-CN` | 内置语言代码或 `customLanguages` 里的自定义语言 id |
| `customLanguages` | `[]` | 用户目标语言 `[{id, name, code?, note?}]`；内置语言仍在 `LANGUAGES`。id 以 `cl_` 开头；有标准代码时 `code` 是规范 BCP 47，没有代码时只存内部 id，不把内部 id 当语言标签 |
| `funStyle` | `plain` | 用户选择的默认趣味风格：`plain` / `classical` / `catgirl`；只在下一次明确翻译时应用，切换下拉框不发请求；每页仍可临时改选 |
| `funIntensity` | `standard` | 趣味风格强度：`light` / `standard` / `exaggerated`；只对非 plain 风格生效，通过提示词而非 temperature 实现 |
| `aiContextEnabled` | `false` | AI 精翻：在正常翻译请求中附带有限的相关上下文（标题 / 章节 / 缩写 / 同文章相邻正文）；不额外发起复核；隐私脱敏开启时不发送上下文；开启 / 关闭与上下文内容都进入缓存身份 |
| `batchSize` | 8 | 单批条数（屏幕外的批次用。按离屏幕距离分级：屏幕内 ≤3 条 / ≤500 字符，一屏以内 ≤1000 字符，见 `takeBatch`） |
| `maxCharsPerBatch` | 2000 | 单批字符上限 |
| `maxUnitChars` | 1200 | 长段落拆分阈值 |
| `concurrency` | 6 | 并发请求数：内容侧工作协程数和后台闸门都用它（0.4.3 前内容侧写死 3） |
| `skipSameLang` | true | 跳过已是目标语言的段落 |
| `translateOnLoad` | false | 打开页面自动翻译 |
| `lazy` | true | 懒翻译：只翻屏幕上方 1 屏 ~ 下方 2 屏（`LAZY_ABOVE/LAZY_BELOW`），滚动时节流补翻（`onViewChange`）。false = 整页一次翻完 |
| `mode` | `dual` | `dual` / `translation` |
| `theme` | `underline` | 无 / 下划线 / 虚框 / 高亮 / 半透明 |
| `chromeBilingual` | false | 界面元素也保留原文（可能溢出） |
| `hotkey` | `alt+a` | **页面级**快捷键，可在设置里录制 |
| `inputHotkey` | `alt+i` | 输入框翻译快捷键（只在可编辑区域里生效），可在设置里录制 |
| `inputTargetLang` | `auto` | 输入框翻译的目标语言：`auto` = 跟随页面 `<html lang>`（认不出来用英文），也可固定成某个 `LANGUAGES` 值 |
| `selectionTranslate` | true | 划词翻译总开关 |
| `selectionMenu` | true | 划词：右键菜单「翻译所选文字」 |
| `selectionButton` | true | 划词：选区旁「译」小按钮 |
| `selectionImmediate` | false | 划词：选中即翻译（会消耗额度，默认关） |
| `subtitleTranslate` | false | 视频字幕双语（YouTube / 哔哩哔哩）：打开字幕后接管，只翻播放位置往后约 90 秒（0.5.2 起默认关闭；已保存过设置的用户保持原值） |
| `hoverCompare` | true | 悬停对照：高亮同一处的原文和译文 |
| `ocrEngine` | `auto` | PDF 扫描页 OCR 偏好：`auto` / `system` / `paddle` / `off`；能否识别以本地组件检测为准，界面未开放，见 [OCR-INTERFACE](docs/OCR-INTERFACE.md) |
| `privacyEnabled` | false | 可选：翻译前在本地把敏感信息换成占位符，回包后还原（映射只在请求内存里） |
| `privacyMaskEmail` | true | 脱敏邮箱地址 |
| `privacyMaskPhone` | true | 脱敏电话号码 |
| `privacyMaskIdCard` | true | 脱敏 18 位身份证号（校验位通过才算） |
| `privacyMaskBankCard` | true | 脱敏银行卡号（Luhn）与带标签的银行账号 |
| `privacyMaskUserName` | false | 脱敏「姓名：」「联系人：」「我叫」等上下文里的中文姓名 |
| `uiTheme` | `auto` | 设置页 / 弹窗配色：`auto` 跟随系统，`light` / `dark` 固定；弹窗右上角按钮直接改这一项 |
| `uiLang` | `zh` | 设置页 / 弹窗界面语言：`zh` / `en`；网页里的悬浮入口和置顶小窗也跟着它 |
| `accentColor` | `violet` | 强调色：预设 id（`violet` / `blue` / `teal` / `green` / `amber` / `rose` / `slate`）或 `#rrggbb`；`violet` = 不改网页译文颜色 |
| `reduceTransparency` | false | 设置页 / 弹窗：玻璃效果改实色 |
| `disableShadow` | false | 设置页 / 弹窗：去掉投影 |
| `liquidGlass` | true | 设置页左侧导航与弹窗底部工具坞的液态玻璃；关闭后回到普通样式 |
| `typoFontScale` | 100 | 译文字号百分比（70–160，100 = 跟随原文） |
| `typoLineHeight` | 0 | 译文行高（0 = 跟随原文，最大 3） |
| `typoGap` | 3 | 段落译文与原文的间距（0.1em 为单位，0–20） |
| `typoIndent` | false | 段落译文首行缩进两格 |
| `pageDarkAdapt` | true | 深色网页上换一套译文颜色（`html[data-dt-scheme="dark"]`） |
| `siteRules` | `[]` | 用户站点规则 `[{matches, textSelectors?, excludeSelectors?, mode?, theme?}]`，优先于内置规则；最多 50 条 |
| `nightMode` | false | 网页夜间模式总开关（Beta） |
| `nightSites` | `[]` | 夜间模式生效的域名（含子域名，不带端口） |
| `customCss` | `''` | 译文自定义 CSS：只允许属性声明，后台清洗后包进 `.dt-target` |
| `dockEnabled` | false | 网页悬浮入口 |
| `dockSide` | `right` | 悬浮入口位置：`right` / `left` |
| `dockAutoHide` | true | 悬浮入口收起时半藏；贴边吸附时只露出半个小球 |
| `dockPos` | `null` | 拖拽后的位置 `{x, y}`；`null` = 按 `dockSide` 贴边 |
| `customPrompt` | `''` | 追加到系统提示词末尾，进缓存指纹（改了旧译文失效） |
| `professionalProfile` | `general` | 通用 / 医学专业策略；架构、质量与缓存规则见 [专业引擎](docs/PROFESSIONAL-TRANSLATION.md)。|
| `professionalOptions` | 见配置默认值 | 质量等级、子领域与有限严格复核预算，见 [专业引擎](docs/PROFESSIONAL-TRANSLATION.md)。|
| `medicalMode` | false | 医学开关的旧版兼容别名，与 `professionalProfile` 同步。|
| `glossary` | `[]` | 术语表 `[{source, target, category?, note?}]`，全局一份。说明、固定/语境译法、CSV/JSON 兼容和按命中失效的缓存规则见 [术语表帮助](docs/GLOSSARY.md)。划词收录仍走 `glossary:add`，覆盖译法保留原分类和说明。|
| `debug` | false | 输出调试日志 |
| `_v` | `CONFIG_VERSION` | 配置格式版本以 `lib/config.js` 为准；凭据迁移另由 §4.7 的日志与提交标记保证幂等 |

---

## 9. 已知问题（技术清单）

> 这里只记**技术上的硬限制与坑**。用户能感觉到的「不支持什么」在 [docs/ROADMAP.md](docs/ROADMAP.md) §7 与 README「支持范围」。

1. **仅译文模式下短中文会留下空白** —— 站点给容器写了固定高度，中文比英文短 40%，填不满。无通用解，只能按站点写规则或改用双语。
2. **行内格式只做有限保真** —— `strong` / `em` / `code` / `small` / `sup` / `sub`，以及 0.12.5 起的 `u` / `s` / `del` / `ins` / `mark` / `q` / `kbd` / `samp` / `var` / `abbr` / `cite` / `dfn` 与局部颜色、底色、装饰线可随译文对应；复杂链接、分行失配或无法可靠映射时保留原文。站点背景 / 边框不复制，已清空的原格式壳在事务内隐藏。段落里的 `button` / `label` / `summary` 文字是控件原子，仅译文下不能清空，否则会留下无标签按钮。
3. **`<br>` 分隔的长帖**：0.8.4 起译文保留分行（双语、仅译文都是），但双语仍是整段译文追加在段末，没做「一行原文一行译文」的逐行穿插对照。
4. ~~没有图标~~（0.4.7 已加：`icons/`，源文件是 `icon.svg` / `icon-small.svg`，PNG 用无头 Chrome 渲染）
5. **站点规则库还很小**：内置规则只有 GitHub 文件列表和 Wikipedia 语言列表两条，其余靠通用启发式和用户自己写的规则；重前端站点（SPA 框架、虚拟滚动）可能漏翻。
6. **浏览器快捷键（manifest 里的 Alt+A）只是建议**：被其它扩展占用时浏览器不会分配给我们，而且按键在浏览器层就被那个扩展拿走，页面内快捷键也收不到。扩展没法自己改浏览器快捷键，只能引导用户去 `chrome://extensions/shortcuts`（Edge：`edge://extensions/shortcuts`）；设置页和弹窗会用 `chrome.commands.getAll()` 显示实际绑定结果
7. **划词没有独立快捷键** —— 快捷键监听在 `main.js`，按计划等 P0 拆分后再统一成"有选区就划词、没选区就整页"的自适应键
8. **不支持 OpenAI Responses 协议**（`/v1/responses`）——目前只有 OpenAI 兼容（chat completions）/ Anthropic / Gemini 三种。遇到只开 responses 的第三方接口会 404，见第 10 节 P3
9. **网页夜间模式是反色实现**：`filter: invert(1) hue-rotate(180deg)` + 媒体元素反向回正；画布绘制的界面、CSS 背景图、自带深色主题的网站可能显示异常，所以默认关闭、只对名单里的网站生效。
10. **置顶小窗依赖浏览器能力**：Document Picture-in-Picture 需要 Chrome 116+；退回的 `window.open` 小窗不会置顶，网页设置了 COOP 等隔离或拦截弹窗时打不开（会提示）。
11. ~~振假名会混进原文 / 仅译文残留假名~~（0.9.2 已在真实青空文库《罗生门》验证：29 段、双语逐段、仅译文 0 个可见 `rt`、关闭后逐字恢复；Pixiv 真实注音页仍只有 fixture）
12. **Ruby 段落仅译文**：普通 Ruby 段落仍用独立译文容器（`injectRuby`）；Ruby 与引用 / 链接混排时把 `<ruby>` 整体当原子保留、周围正文重建，Ruby 基字本身不翻译，局部排版可能略有差异；竖排（縦書き）/ `writing-mode: vertical-*` 未验证
13. **真实网站覆盖**：青空文库《罗生门》和朝鲜日报正文（韩文→中文字体 A/B）有真实页面验收，证据在 `docs/verification/`；Science Advances 有 headed 真机检查（只验引用识别 / 注入 / 还原，不调真实模型）。Pixiv / GitHub / Aeon / OWID / YouTube 仍只过了本地 fixture 或旧版检查，B 站评论区未登录只覆盖首屏，都不能当成已验证；0.12 起的行内格式改动只用假模型与离线回放覆盖，真实模型与在线页面未复核（见 §14「限制」）
14. **结构化句子对齐依赖模型遵守输出格式**：不遵守时自动降级为行 / 段落级（页面照常显示）；真实模型下的遵守率与译文质量尚未用 API Key 验证
15. **目标语言校验是保守的定向失效**：覆盖「拉丁目标却整段回中日韩」和「中日韩目标却整段回拉丁」两种高置信度情况；短文本、专名 / 术语清单、合法中英混排不做自动失效；无标准代码的自定义语言没有可靠语言标签，仍可能漏判。坏结果仍显示一次但不写缓存，下次重新请求；旧缓存里的这类条目可能保留，重新翻译即可覆盖
16. **文献引用已改为通用行内识别**：不再只认 `<sup>`；Science 的 `<a role="doc-biblioref"><i>1</i></a>`、citation span、无链接但带强提示的上标、`<a><sup>2</sup></a>` 均可识别；数学 / 图表 / 章节 / 站外数字链接有反例保护。仅译文模式保留原文引用节点并重建文本节点；普通链接混合段落、注音 + 引用 / 链接、pre-wrap 文本里的硬换行都走混合行内渲染，原地翻成译文。仍不支持原地重建的：模型把分行合并 / 拆开后行数对不上、或结构确实无法安全重建（保持原文，注入结果写明原因，不退回双语）。混合段落里的普通链接默认保留原文字，只有图表 / 补充材料等可靠标签做本地化（任意链接文字翻译仍需链接级标记，见 ROADMAP P1-2）。真实模型能否原样照抄 `<kN>` 标记、所有未知出版社结构仍只用假模型 / 夹具覆盖。
17. **0.12.0 独立 QA 的剩余低优先项**：模型自然语言前言、普通文本里的形似 `<fN>` / `<kN>`、截断输出提示、无链接纯数字上标、仅由 `font-family` 表达的局部差异尚未自动处理；当前分别按保留原文 / 保守失败处理，不引入高误杀启发式，也不因此追加付费请求。Chrome 156 的 E2E 仍可能需要 `--no-sandbox` 包装脚本，见 §7.1c。
18. **阿拉伯语维基百科仍有部分段落无法翻译**（0.12.3）：0.12.4 修复的包装链接问题（§14）是已证实的一个原因：「ذكاء اصطناعي」条目离线回放中 2 段 `atom-slot-order` 失败在 0.12.4 归零。尚未在真实页面与真实模型下复核；若仍有段落不翻，请用 `dt:diagnose` 记录失败原因与段落结构。
19. **字幕付费预算按标签页 + 跨标签页计（YouTube 与 B 站共用，0.16.3 起）** —— 5 分钟滑窗 90 次 HTTP / 9 万字符，单页 2400 次 / 200 万字符，跨标签页每窗口 360 次 / 36 万字符；超限后本页暂停自动翻译（换视频或刷新后恢复），目前没有「手动继续」按钮。阈值是保守估计而不是实测基线，正常观看远低于它。它只保证「费用不会无限放大」：页面脚本仍能让来源层换轨道（伪造 cid / id_str），只是同一段文字不再重复计费、不同文字被预算卡住；来源消息本身仍然无法证明真伪（见 §5.4「费用边界」）。
20. **YouTube 直播 CC 字幕可能完全不翻译**（2026-10-30 反馈）—— 点播是「播放器拉一次整轨」，直播会反复轮询同一条轨道、内容逐段增长，代码里三处假设与它不符：同一轨道再次到达会被整体丢弃（`subtitles.js` 的 identity 早退）、直播响应可能整段是 `aAppend`（解析成 0 句）、`responseType=json` 的回包没被转发。修正在 `fix/youtube-live-captions` 分支（同轨道追加、aAppend 兜底、json 回包），**尚未用真实直播验证**，没有真实直播证据前不合进发版。
21. **PDF 阅读：canvas 渲染卡住（已定位并修复，2026-10-31）** —— 根因是 **pdf.js 的 render 依赖 `requestAnimationFrame` 推进，标签页在后台（`document.hidden`）时 rAF 暂停，render 永远不 resolve**；探针页正常只是因为它是唯一前台标签。修复：阅读器监听 `visibilitychange`，回到前台时补渲染；E2E 在导入前用 `Page.bringToFront` 让页面可见，并断言 `visibilityState === 'visible'`。同时修掉一处漏 import 导致的 `ReferenceError`（`findRepeatedBandTexts`）。完整渲染断言（首页 canvas、文本块、滚动后第二页）现已默认跑在 `tools/e2e-pdf-reader.mjs`。
22. **PDF 长文档实测（OBP 书，131 MB / 165 页）** —— 解析与取文本正常：首页渲染 146–308 ms、取文本 3–13 ms、加载 30 页文本约 130 ms、JS 堆 2–4 MB。三个产品级问题：① **导入上限**默认 100 MB，这本书会被拒绝；设置里已可改（50–500 MB，`maxBookBytes`）；② **目录三档兜底已实现**：内嵌 outline → 印刷版目录页（OBP 实测 51 条）→ 页列表；③ 版式复杂的页（作者小传 + 西班牙语摘要并排）会被合并成一段，已改为「栏起点聚类 + 空隙」双判据（图鉴页 3 块 → 10 块），仍有一类页被 pdf.js 编码成单个 text item，需要文本级兜底。页眉页脚（页码 / 章名）能被 6% 边距过滤掉。
23. **PDF 批量实测（11 份新样本，2026-10-31）** —— eLife 4 份 + Scientific Reports 7 份，全部解析成功：11–39 页、首页 256–4592 字、块 4–9 个、总耗时 128–213 ms；30 页连续取文本 146 ms、JS 堆 5–6 MB（图多的文件首页堆可到 23–30 MB）。eLife 两栏被正确识别（栏区间 [37,153]/[169,573]），Nature 单栏。栏目标题横幅（RESEARCH ARTICLE / OPEN）与跨页页眉已修（整行重复 + 顶部横幅词表 + 卷期行）；印刷版目录已要求页码位于右侧 45% 外，避免把图注当条目。
24. **PDF 扫描件 / 中文书 / 教材实测（5 份，2026-10-31）** —— ① 蠶書（NLC 扫描，8 页）：全文 **0 字**，纯图片 PDF，不 OCR 无法翻译；阅读器逐页显示「本页没有可提取的文字（可能是扫描页）」。② Pro Git（501 页，中文）：CJK 文本提取正常、outline 22 条、30 页文本 69 ms、堆 7 MB；封面 0 字。③ 中文期刊（11 页）：**双栏正确识别** [54,287]/[308,541]、每页 1700–2000 字；行/栏改按内容流拼接后不再串栏。④ Pacific Food Systems 教材（545 页 ×2，print 版）：outline 18 条、单栏、每页约 1250 字、30 页 33 ms、堆 4 MB；项目符号名单已改为逐条分段（2 块 → 18 块）。扫描件 OCR 已拍板排到未来版本（ROADMAP P2-11），候选评估见 [docs/archive/2026-10-31-ocr-candidates.md](docs/archive/2026-10-31-ocr-candidates.md)。
25. **PDF 译文叠加已接入（2026-10-31，PDF 分支）** —— `lib/reader/pdf-translate.js` 按页分块（≤16 段 / 3600 字）调用 `translate`，译文写在原文块下方；三种模式：原文隐藏译文、双语同时显示、仅译文隐藏原文。译文缓存复用 reader IndexedDB（key = `pdf|bookId|page:N|块序号|FNV`），目标语言用阅读器自己的 `readerTarget`，与网页翻译隔离。`tools/e2e-pdf-reader.mjs` 起本地假 API 验证：译文出现、来自接口、模式切换与可见性，共 18 项断言。
26. **PDF 0.14.0 剩余已知限制（维护交接见 [docs/PDF-HANDOFF.md](docs/PDF-HANDOFF.md)）** —— ① 印刷版目录页码是「书内页码」，跳转可能差前目录的页数（没有做页偏移映射）；② 极少数页可能被 pdf.js 编码成单个 text item，坐标上无法拆，只提示、不静默切；2026-11-02 复核 OBP 第 20 页实际是 4 栏页，已按行首聚类修正，不再作为单 item 示例；③ 扫描件系统 OCR 预览与当前平台验收状态见 [OCR-INTERFACE](docs/OCR-INTERFACE.md) 和 [组件 README](native/ocr-host/README.md)；④ 跨栏 / 跨页段落仍按页分块，段落会在页边界断开；⑤ 高倍缩放需要横向滚动页面（不自动换行）；⑥ 流式 / 双列 / 版式预览的范围与限制统一见 PDF-HANDOFF，不把画布当成可任意重排的正文；⑦ 表格 / 公式 / 脚注低风险清洗已落地（2026-11-02，见 ROADMAP P2-12），表格结构重建与公式识别仍未做。
27. **PDF 可用性补丁（2026-11-01）** —— 加密 / 损坏 PDF 的明确错误提示；目录面板增加「跳页」与「全文搜索」（最多 50 条，跨页搜索）；翻译进度条增加「停止」（PdfTranslator epoch 作废旧批次）；文本块过大或碎块过多的页面在页标签上标注「复杂版式，文本顺序可能不准确」（真正拆栏仍待样本验证后排期）。
28. **PDF 译文缓存未隔离目标语言 / 翻译配置（已修，纳入 0.15.0）** —— 升级缓存身份并隔离阅读器任务代际；目标语言 / 配置变化不再误用旧译文，关闭 / 停止后的旧响应不写回。契约与旧缓存处理只在 [PDF 维护交接](docs/PDF-HANDOFF.md#pdf-译文缓存与任务生命周期0142-本地修复) 维护；验证见 [0.15 归档](docs/archive/2026-11-01-session-keys-0.15.0.md)。

---

## 10. 下一步路线

> **唯一主人在 [docs/ROADMAP.md](docs/ROADMAP.md)** —— 待办、优先级、版本安排、明确不做，全在那里维护。
> 本文不再重复列表（以前这里有第二份，已经和 ROADMAP 吵过架）。技术债与坑单独记在 §6 和 §9。

---

## 11. 发版流程

1. 改 `manifest.json` 的 `version`
2. 改 `content/core.js` 的 `DT.VERSION`（保持两者一致，不一致时 Actions 会直接报错），`package.json` 的 `version` 也一起改。
   取号规则见 [AGENTS.md](AGENTS.md)「版本号规则」（唯一主人，本文不复述）
3. 扩展管理页 → 点重新加载 → 刷新页面（`F5` / Mac `⌘R`）
4. 跑自检页：全部通过（条数以页面输出的 `通过 / 总数` 为准）
4b. 跑 Node 单测：`node --test test/*.test.mjs`（按退出码判定，应全部通过；CI 发版前跑同一条命令）
5. 手动过一遍三个站点：普通文章页、纯俄语页、SPA 帖子流
6. 更新 `CHANGELOG.md`（标题、条数、写法规则见 [AGENTS.md](AGENTS.md)「发版说明」——唯一主人，本文不复述）。
   发版前跑 `python3 tools/check-release-notes.py <版本号>`，CI 也会跑，不合规就不发布
6b. 实现细节、取舍、内部重构、测试变化写进本文件末尾的「本版技术记录」（整节替换成这一版），以及 commit message
7. 推送到 `main`：`.github/workflows/release.yml` 依次校验三处版本号、发版说明格式、跑全部 Node 单测（`node --test`）和离线自检，
   再用 `node tools/package-store.mjs --release` 打 `Rimefox-v<版本号>.zip`（与商店包同一份白名单）、检查安装包清单，全部通过才创建 `v<版本号>` 的 Release。
   同一版本只发一次；没改版本号的推送不会发版。也可以在 GitHub 的 Actions 页面手动运行
   发版会等同一提交由推送触发的 Checks 与 System OCR preview checks 都通过（`tools/wait-release-checks.mjs`），手动运行等不到这两项。检查失败、Release 被拒时，修好 `test/`、`selftest/` 或 `checks.mjs browser` 跑的浏览器检查脚本再推，即可为同一版本重新校验并补发；这些脚本列在 `release.yml` 与 `ocr-preview.yml` 两边的 push 路径里，两边须保持一致

---

## 12. 代码约定

- 内容脚本用 **ES5 风格**（`var` / `function`），避免任何构建期语法转译需求
- 后台与设置页可以用 ESM + 现代语法（`let`/`const`/箭头函数）
- 所有 DOM 注入必须带 `data-dt-*` 属性，便于诊断与还原
- 新增"跳过规则"前先想清楚：会不会把**可见内容**也跳过（坑 6、7）
- 新增"替换规则"前先想清楚：会不会把**正文**也替换（坑：Tarkov 全页 flex）
- 任何改动都先跑自检页，再上真实站点
- **界面结构约定（0.9.5 UI 重构）**：
  - 弹窗：主按钮文字写 `#toggleLabel`（按钮里还有图标和快捷键键帽 `#toggleKbd`，不能整体改 `#toggle.textContent`）；状态卡分成标题 `#statusTitle` / 计数胶囊 `#statusCount` / 详情 `#stat`（空时不占位）；趣味风格是下拉框 `#styleSelect`；分段控制器的滑块是 `.seg::before`，靠 `:has(.active)` 平移，不需要 JS。
  - 设置页：服务商胶囊（`provider-list.js` 的 `renderProviderPills`）照着 `#provider` 下拉框的选项渲染，点胶囊 = 在下拉框里选它，切换逻辑仍只走下拉框的 change；排版滑块（`appearance-ui.js` 的 `enhanceTypoSelect`）只是隐藏下拉框的镜像，`select.value` 仍是唯一数据来源；保存栏是悬浮岛，`#saveResult` 有字时（保存结果、别处改了配置）靠 `data-flash` 短暂弹出；搜索命中用 CSS Highlight（`rimefox-settings-search`）。
  - 网页内：划词气泡和「译」按钮在网页 DOM 里只能用行内样式，配色走 `selection.js` 的 `paletteOf()`（深色网页 / 夜间模式换深色玻璃）；e2e 依赖 `span[aria-label="加入术语表"]` 和按钮文字「保存 / 覆盖」，别改；页面级 `scroll` 捕获监听要忽略 `[data-dt-ui]` 里的滚动（`input.select()` 会横向滚动）。悬浮入口小球的状态点读 `DT.control.status()`（开着翻译时 700ms 一次）。
- **扩展页面的样式只用 `lib/ui-tokens.css` 的变量**（`--bg-canvas / --bg-card / --bg-subtle / --bg-elevated`、`--text-1/2/3`、`--accent` 及其派生 `--accent-hover / -soft / -ring / -border / -grad / -fill`、`--r-lg / -md / -sm`、`--shadow-card / -raise / -pop`、`--font-mono`）。不要在页面里另写一套深色变量：深色、自定义强调色、减少透明、关闭阴影都只改 ui-tokens.css。页面里的 `--bg / --card / --line / --muted …` 只是旧名别名。多层阴影里的「空阴影」写 `0 0 #0000`，不能写 `none`（整条声明会失效）；最低 Chrome 114，不能用 `light-dark()`
- **我们加到网页上的界面**（悬浮入口、置顶小窗、气泡、提示条）都带 `data-dt-ui`，切分 / 观察器 / 点击补扫都会跳过；大块界面放进 closed Shadow DOM，不受网页样式影响。文案用 `DT.uiText(zh, en)` 跟随界面语言
- **悬浮入口首帧**：首次挂载 / body 重建 / 关闭后再打开时，host 先带 `data-init`（`visibility:hidden` + `transition:none`）插入，强制布局拿到真实宽高，由 `render()` / `place()` 写入最终坐标、贴边和半隐藏状态后再撤掉 `data-init`；保存坐标越界由 `DT.dockPlace` 直接 clamp。body 直接子节点用轻量 MutationObserver 监听并重挂，不观察整棵子树；正常拖拽 / 吸附 / 展开仍走原来的 left/top 与 transform 过渡
- **配置变了要跟着变的模块**用 `DT.onConfig(fn)` 订阅（外观、站点规则、悬浮入口），`main.js` 的 `loadConfig` 读完后统一 `DT.emitConfig`
- **调度用的纯函数放 `core.js`，挂成 `DT.*`**（自检页能直接测）。约定：不读 `window`、不调 `getBoundingClientRect`、不碰 DOM 状态，矩形/时间等全部由调用方传参。现有：`distanceOf` / `nearView` / `batchLimits` / `nextRetry` / `joinSlots` / `matchesHotkey` / `keyFromCode` / `isEditableTarget`

---

## 13. Anthropic / Gemini 实机验证记录

2026-10 已由海外协作者实机验证通过：模型列表、测试连接、整页翻译、划词翻译都正常；「思考模式 → 尽量关闭」也没有出现“带思考过程”的提示。

下面保留回归清单。以后改引擎层、升级协议或服务商换接口时，按这几步过一遍；报错时仍然回传四项。

### Anthropic Claude

1. 设置 → 提供商 `Anthropic Claude` → 填 Key（`sk-ant-...`）
2. 「获取模型列表」→ 应看到 claude-* 列表（走 `GET /v1/models`）
3. 「测试连接」→ 期望「连接正常 · xxx ms」
4. 打开英文页面 `Alt+A` 整页翻译；再划词翻译一段
5. 把「思考模式」切到「尽量关闭」再测试 → **不应**出现“带思考过程”的提示

### Google Gemini

1. 设置 → 提供商 `Google Gemini` → 填 Key（`AIza...`）
2. 「获取模型列表」→ 应只出现能对话的模型（embedding 会被过滤）
3. 「测试连接」
4. 整页翻译 + 划词
5. 如果报「当前网络所在地区不被 Gemini 支持」→ 出口 IP 仍被判定为不支持地区，换节点再试

### 报错时请回传这四项

| 项 | 在哪看 |
|---|---|
| 引擎 | 设置页「接口协议」 |
| 地址 | 设置页「API 地址」 |
| HTTP 状态 / 错误码 | 「测试连接」的结果，或 `edge://extensions` → Service Worker 控制台 |
| 错误原文 | 同上 |

### 预期行为（不是 bug）

- Anthropic 已带 `anthropic-dangerous-direct-browser-access: true`（浏览器直连必需）
- Gemini 3 用 `thinkingLevel`、2.5 用 `thinkingBudget`，由模型名自动选择
- 「尽量关闭」发送的参数：Anthropic `thinking.type=disabled`、Gemini `thinkingConfig`
- 服务返回 400 且提示不认识参数时，扩展会自动去掉参数重试一次（会成功，但思考没关掉）

---

## 14. 本版技术记录（0.19.2）

- **隐私与诊断**。严格复核补传 `inlineMarkers: inlineProtocol`，行内格式切开的邮箱 / 卡号在复核请求前也脱敏；`cache.set` 支持 `{ noDisk: true }`，隐私保护开启时的译文只进内存 / 会话缓存。新增 `lib/stable-hash.js`，AI 精翻与专业上下文的缓存身份改为带版本前缀的摘要，不把标题 / 相邻正文 / 缩写原文放进缓存键。`DT.diagnose` 默认输出 `redacted: true`，URL 只留 origin + pathname，去掉 `text/directText` 预览；设置页复制前再用 `lib/diagnostics.js` 兜底脱敏。仅在页面控制台显式 `DT.diagnose(limit, { raw: true })` 才返回旧版完整字段。隐私说明与英文隐私文档同步。
- **限流、超时与费用边界**。新增 `lib/retry.js`：解析秒数与 HTTP-date 形式的 `Retry-After`，指数退避加抖动，等待上限 30s；`chat` 使用 180s 绝对 deadline 并限制每次 fetch 的 AbortController 总时长，到点后不可重试；`background.js` 让同一 translate 消息的排队 / 重试 / 思考回退 / 复核共用该 deadline。普通页面 / 阅读器新增独立于字幕的按 tab 请求 / 字符滑窗预算，持久化 `storage.session`，账本读失败时失败关闭；响应新增 `rateLimited` / `retryAfterMs` 与 `rate_limited` / `budget_exhausted` errorCode，内容与字幕对其封存失败单元，不再自动多轮重试；EPUB / PDF 客户端补 190s 超时与限流后冷却。QA 假接口覆盖 429、deadline、预算与阅读器超时；真实服务商 429 与预算耗尽未真人触发。
- **启停与配置读取**。`content/main.js` 只在首次启用时挂全文档观察器、补扫监听与 URL 轮询，`stopScanning()` 随禁用 / 还原全部停掉并清除计时器；看门狗改为只在运行时存在的 200s 单次计时器。字幕 200ms tick 随字幕开关启停，`DT.onConfig` 晚到也能同步；悬停监听在未启用时直接早退。`credentialVault.read()` 无待提交候选时只开 readonly 事务，有 pending 时才进 readwrite promote；`configStore.get()` 加本地内容探针 + 共享代数缓存，保存 / 暂停 / 恢复 / 存储事件会失效。配置与 Key 的并发语义不变。
- **英文界面与弹窗**。补齐设置页 / 弹窗 / 欢迎页漏翻和错误详情的英文正则，自动扫描三个扩展页的静态文案；英文目标语言与趣味风格选择框改为单列，状态标题放不下计数胶囊时自动换行，顶栏副标题与悬停磁贴使用短英文。弹窗忙碌按钮改为「停止并还原原文 / Stop & restore original」并断言不被截断。输入地址或 Key 时只作废旧模型列表并清提示，不发请求；自动获取失败不显示错误，手动点「获取模型列表」/「测试连接」才显示失败原因。相关提示文案同步。
- **验证与验收**。Node 全量检查、`check-selftest.mjs`（两种动画偏好）、真实 Chrome 假接口 E2E（含弹窗真实点击、429 失败可见且不自动重试、隐私不落盘、英文布局、鉴权暂停后手动获取模型）全过；`e2e-reader.mjs`、`e2e-pdf-reader.mjs` 全过。真实 Edge 手工验收：Yahoo Japan 长文滚动补翻 / 还原重开 / 悬停对照、错误 Key 仅测试连接后报错、修正 Key 保存后免刷新恢复、隐私保护随手翻译假邮箱还原、YouTube 与 B 站双语字幕、关闭扩展字幕后原生字幕恢复、页面诊断 JSON 脱敏。真实 429、严格复核 PII、超时 / 预算故障注入仍只有假接口 / 单测证据。

### 0.19.1 记录

- **划词合成事件守卫（审计 P1-1）**。`content/selection.js` 的全部用户手势入口统一加 `isTrusted` 守卫：「译」小按钮 click、document mouseup（含「选中即翻」的付费路径）、气泡本体的点击复制、复制 / 置顶 / 加术语三个胶囊、术语表单 input 的 Enter、保存 / 覆盖按钮。合成事件一律静默忽略，口径与 main.js 快捷键守卫（QA F5）一致。胶囊 Enter/Space 的无障碍路径：keydown 先过真按键守卫，再自己派发合成 click，用闭包变量 `keyboardTarget` 只放行这条 click 的原目标——页面脚本伪造不了闭包，把合成事件重定向到别的元素不通过。closed shadow 重构与普通 translate 路径的预算闸门本轮不做，另行排期。回归：`test/selection-gesture.test.mjs` 在假页面逐入口断言合成 mouseup / 合成 click「译」/ 合成点击胶囊 / 改写 input `.value` 后合成保存与覆盖 / 合成 Enter 全部不产生 `translate` 或 `glossary:add`，真手势路径不回归坏。
- **Edge 商店域排除（P2-1）**。`manifest.json` 的 `exclude_matches` 与 `background.js` `ensureInjected` 的域判定两处一致补 `*://microsoftedge.microsoft.com/*`；注入清单一致性测试只对文件列表，不涉及域名。
- **PRIVACY 字幕缓存措辞对齐（P2-2）**。改为「哔哩哔哩按字幕内容（内容键 `subtitle-v1:content`）、YouTube 按视频与轨道，仍仅在会话内、不落盘」，`PRIVACY.md` 与 `docs/privacy.en.md` 同步，实现不动。
- **EPUB 外链修复（P2-3）**。`lib/reader/sanitize.js` 的 `link()` 对带 scheme 的 href（https / mailto 等）直接走外链分支（原 href + `target="_blank"` + `rel`）；此前 `resolveHref` 把 host 段当路径拼出非空 `sectionHref`，外链落成 `href="#"`。txt / markdown 的 textAnchor 锚点路径不变。`test/reader-smoke.html` 补 https 与 mailto 两条断言。**验收后加固（`ff0fef4`）**：外链 scheme 收成 `http/https/mailto` 白名单——原实现放行除 `javascript:`/`data:` 外任意 scheme，恶意 EPUB 可借自定义协议链接在点击时唤起本机 handler；白名单外回落内部 inert 分支（`href="#"`），smoke 补「未知 scheme 保持 inert」断言。
- **术语表 CSV 公式转义（P2-4）**。`lib/glossary.js` 的 `csvCell` 对以 `= + - @` 开头的单元格加 `'` 前缀；`test/glossary.test.mjs` 断言转义生效。导入端不剥 `'`（本轮只做导出侧，往返原样保留前缀）。
- **验证**。`for f in test/*.test.mjs` 全绿（新增 selection-gesture 7 条）；离线自检 270/270（两种动画偏好）；`test/reader-smoke.html` 无头 Chrome 全过。scheme 白名单加固后复跑：单测 241 过 0 失败、自检双模式 270/270、smoke PASS（含未知 scheme 断言）。CI `2e8c18c` 的 macos 偶发误报经 re-run（attempt 2）转绿。未验收：真实浏览器里的划词真人路径（维护者 UAT 后再发）。

### 0.19.0 记录

- **PDF 校订与导出**。校订独立保存于阅读器本地库，按原文段落定位，阅读、版式预览与打印共用校订后的译文。导出默认复用已保存的译文，可选择补译并检查原文回退。两种排版与数据边界见 [PDF 维护交接](docs/PDF-HANDOFF.md#编辑和导出译文)。
- **网页扫描与浮层**。网页采集使用可恢复的遍历位置分片推进，浮层打开后走现有增量队列。同步收集入口继续用于阅读器和自检。见 [翻译引擎交接](docs/TRANSLATION-ENGINE-HANDOFF.md)。
- **站点补译范围**。补译选择器与排除规则一起应用。组件与 HTTP(S) 嵌入文档按主页面的站点规则开启，切换显示模式与还原由主页面同步到嵌入文档。见 [站点规则示例](docs/SHADOW-DOM-ADAPTER.md#站点规则示例)。
- **字幕布局与 B 站身份**。字幕布局按播放器所在主机保存，位置与宽度按播放器比例记录，字号使用像素。调布局不触发翻译。B 站将 av 与 BV 统一到同一视频身份，并保留分 P 的 cid。复用算法的出处和许可见 [第三方声明](THIRD-PARTY-NOTICES.md#bilibili-thread-ripper)。
- **验证**。Node 单测、DOM 自检、假服务的 Chrome 网页和 PDF 回归覆盖浮层、封闭组件、跨域嵌入页导航、字幕编辑以及校订后导出的实际 PDF。YouTube 在线视频用假翻译接口核对了字幕显示、布局入口和缓存。OCR 宿主版本沿用此前的预览版。

### 0.18.0 记录

- **PDF 版式预览改为按块判定**：`pageBlocks` 的每个块带自己的定位行与方向，`layoutRect` 把文字坐标投影到实际视口并给出旋转框；一处旋转或斜排文字只影响它自己，页面 `/Rotate` 与文字旋转分别合成。90°／270° 的块按框中心旋转覆盖层，旋转框与其他块外框相交时两边都保留原文；斜排、原生竖排保留原文。实现与限制见 [PDF 维护交接](docs/PDF-HANDOFF.md#版式译文预览)。
- **目录页**：无点线目录靠目录标题，或「左侧章号 + 标题 + 右侧对齐页码」的连续条目识别；条目只送标题，章号和页码从原文拼回，右栏页码单独右对齐。目录条目的缓存原文从整条变成标题，升级后这些条目首次翻译不命中旧缓存。
- **未放入版式的提示**：`reader/pdf-layout.js` 的 `layoutNoticeText` 生成「已替换 / 保留原文（原因）/ 尚未翻译」，`noTranslate` 的页码和公式不计入；提示和「查看本页完整译文」在页标题下、两张页图上方（`reader.css` 把版式模式的页图放到网格第 4 行），未放入的段落带 `data-layout-skip`。`data-layout-skips` 计数不变。
- **图片多的页面**：识别逻辑未改；新增合成样本 `layout-figure.pdf` 固定现有行为（图注、短正文、竖排署名、纯色色带栏目名进入版式，压在图上的文字因背景检查保留原文，纯数字页码不送翻）。`dropMarginLines` 对上下 6% 边带小字的过滤未放宽，原因见 PDF 维护交接。
- **TXT 分章**：`lib/reader/text.js` 的 `isChapterHeading` 识别整行章节标题，`plainTextBlocks` 在命中两处以上时把标题输出为 `h2` 块并进目录。书库里的 TXT 每次打开都重新解析，带章节标题的旧书分节会变：已存的阅读进度可能落到别处，这些书的译文缓存（键含节）需要重新请求。
- **阅读器界面语言**：`applyUiLang` 在读到配置后调用 `applyI18n`；`lib/i18n.js` 增加「跳过区域里的界面岛」（`data-i18n-skip` 内只翻 `data-i18n`），观察器对新增节点和文字变化用同一规则；模式替换允许函数。约定见 §4.6。
- **字体上限**：`READER_LIMITS.maxFontBytes`（64 MB），提示文字随常量显示。
- **YouTube 人工中文字幕**：`subs.unitsOf` 对 `zh*` 轨道不再按句末标点合并，每条字幕保留原始起止时间（中文人工字幕常省略句末标点，合并后一条显示几十秒）。自动字幕和其他语言不变。
- **验证**：macOS + Chrome 157 本机跑 Node 全量用例、离线自检、`e2e-reader`、`e2e-pdf-reader`、`e2e-extension`、`e2e-session-keys`、`e2e-options-save`。CI（提交 `dcf3e54`）的 browser 任务在 Ubuntu / macOS / Windows 的 Chrome 与 Edge 上跑了自检、阅读器与 PDF E2E，全部通过；System OCR preview checks 通过（macOS 两种架构含 Chrome / Edge OCR E2E，Windows 构建、倾斜识别与安装器）。**未验收**：真实 PDF（交接里点名的样本不在本机）；Windows 上浏览器与 OCR 宿主的端到端（CI 只跑宿主与安装器）。
- **原生组件**：沿用 [0.17.5 Windows OCR](https://github.com/Suethekitten/Rimefox/releases/tag/v0.17.5) 和 [0.17.2 macOS OCR](https://github.com/Suethekitten/Rimefox/releases/tag/v0.17.2) 附件，本版没有改动组件。

### 0.17.6 记录

- **字幕费用保护**：只有成功读取且没有账本时才从零计量。单标签页或全局账本读取失败时，保留已有缓存和在途结果，拒绝本次新的字幕模型请求。失败的读取 Promise 会从内存中移除，后续请求可以重读；字幕运行时按普通失败退避，额度耗尽时仍走现有暂停机制。
- **回归**：`test/subtitle-budget-pipeline.test.mjs` 注入单标签页和全局读取故障。真实 Chrome 的 `node tools/e2e-extension.mjs --bilibili-only` 使用假接口，验证故障期间零 HTTP、恢复后沿用原计数。
- **欢迎页**：文档阅读、密钥和设置步骤按现有产品行为说明，隐私链接随界面语言更新。审计中的内部整理与验证见 [0.17.5 审计记录](docs/archive/2026-11-07-conservative-audit.md)。

### 0.17.5 记录

- **Windows OCR 组件 0.2.0-preview.2**：两处连接器修复进入实际二进制——倾斜扫描件按 `OcrResult.TextAngle` 绕图像中心把每个单词框转回原图坐标再求外接矩形；安装器在 MSIX 重定向的 `%LOCALAPPDATA%` / HKCU 下自检并停止。组件源码提交 `5c909909`，输入摘要 `9ed084b0f6eeb612de31b8a7ed3e5f11223a07e63e0e7d5b01dcf6d715fb71ac`；Windows x64 自包含单文件（未签名），`--diagnose` 报 `0.2.0-preview.2`、`apiStatus: ready`、`en-US` / `zh-Hans-CN`。
- **组件包**：`tools/package-ocr-preview.mjs --platform windows` 生成 `Rimefox-OCR-0.2.0-preview.2-windows-x64.zip`（36,697,008 字节，SHA-256 `62b86ebcb6314480f131d0a7103d6281c12d4a4e253b5218d35f38f706f7c7db`，解压 93,050,372 字节），`preview.json` 为 `publisherSignature: not-verified`、`dirtyWorktree: false`。
- **扩展元数据**：`lib/ocr/feature.js` 的 Windows 入口指向 v0.17.5 附件并写入实际 SHA-256、下载字节与解压字节；macOS 入口保持 v0.17.2。`tools/package-ocr-experience.mjs` 的默认组件路径同步到 preview.2。
- **发布方式**：Windows 组件 ZIP 不提交到 `release-assets/ocr/`（避免 36 MB 二进制进仓库），Release 工作流按 `tools/ocr-release-assets.mjs` 的规则保留草稿，由维护者上传独立组件与 Windows 体验包后公开。体验包用 `tools/package-ocr-experience.mjs --component <ZIP>` 生成，内含扩展 ZIP、组件 ZIP、其 `.sha256` 和「安装说明.md」。
- **验证**：`RIMEFOX_REQUIRE_NATIVE=1 node test/ocr-native-host.test.mjs` 6/6；`node tools/ocr-release-assets.mjs v0.17.5` 报 `draft: true`（Windows 待上传）；体验包生成器校验组件来源、扩展版本与下载元数据。未签名；干净机器、MOTW / SmartScreen、Windows ARM64 仍未验收。
- **仍是预览**：签名继续推迟；已安装 preview.1 的用户不会自动更新，需要重新下载安装。

### 0.17.4 记录

- **设置页保存途中的改动**：所有写配置的入口经 `queueSave()` 串行，轮到时才按最新表单算补丁；应答回来由 `settleSaved(saved, base)` 收尾，等待期间表单没变才整页回填，变了只挪已保存基线、途中改动保持未保存。保存在途时忽略 `watchConfig` 的外部更新。实现与边界见 §4.7「保存途中的改动」。
- **扩展页读写配置限时**：`lib/config.js` 的 `configRequest()`：读每次 4 s、最多 3 次退避重试；保存只发一次、15 s 超时、不重试。失败时 `init()` 记 `data-options-init-error` 并在保存岛提示。见 §4.7「读写超时」。
- **外部改动不丢**：读配置有了时限后，`watchConfig()` 的读取失败不再静默放弃：按 1 / 2 / 4 / 8 s 退避重读，新的存储变化重新排队，扩展重载则停止（`test/watch-config.test.mjs`）。起因：推送 0.17.4 后 CI 的 Ubuntu Edge 在会话 Key E2E 中「界面语言没有切换」（外部写入 uiLang 后设置页没收到），本机未复现。
- **测试**：新增 `test/config-request.test.mjs`（超时、重试次数、保存不重试）与 `tools/e2e-options-save.mjs`（真实 Chrome + 假 API，扣住保存应答 / 丢弃读请求；修复前 8/22，修复后 22/22，zh、en），后者加入 `checks.mjs browser`，并同步加入 `release.yml` 与 `ocr-preview.yml` 的 push 路径（见 §11 发版步骤 7）。
- **验证（macOS，Chrome 157）**：见本版提交说明。未测：Edge、Windows（仅 CI）。

## 15. 专业翻译引擎

专业策略通过静态 Registry 接入共用翻译管线，医学是首个实现；配置迁移、数据、上下文、质量与费用边界统一见 [专业引擎文档](docs/PROFESSIONAL-TRANSLATION.md)。当前本地实施与验收证据见 [开发报告](docs/archive/2026-10-23-professional-engine-v2.md)。DOM 引用的插入安全独立于专业模式，见 [翻译引擎渲染契约](docs/TRANSLATION-ENGINE-HANDOFF.md#33-仅译文)。
