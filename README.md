<p align="center">
  <img src="icons/source.png" width="96" height="96" alt="凛狐 Rimefox" />
</p>

<h1 align="center">凛狐 Rimefox · 双语对照翻译</h1>

<p align="center"><strong>简体中文</strong> · <a href="README.en.md" hreflang="en">English</a></p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MITNC--1.0-red.svg" alt="MITNC-1.0" /></a>
  <img src="https://img.shields.io/badge/manifest-v3-6f42c1" alt="Manifest V3" />
  <img src="https://img.shields.io/badge/Chrome%20%2F%20Edge-114%2B-4285F4" alt="Chrome / Edge 114+" />
</p>

<p align="center">用自己的 API Key 做整页双语对照翻译，不经过任何作者服务器。</p>

凛狐（Rimefox）是一个 Chrome / Edge 通用的网页翻译扩展（Manifest V3）：**只用你自己的 API Key**，不接第三方免费端点，也不向作者服务器发送任何内容。纯原生 JavaScript，零构建，改完刷新即可使用。

## 核心功能

- **整页双语对照** —— 原文与译文分层显示，多种译文样式，双语 / 仅译文一键切换
- **行内格式保真** —— 局部加粗、斜体、代码、删除线、高亮、引号、按键、上下标和普通链接随译文保留，参考文献与图表链接仍可点击
- **自己的接口** —— 支持 OpenAI 兼容、Anthropic Claude 和 Google Gemini 接口。可选 DeepSeek、智谱 GLM、通义千问、Kimi、硅基流动、OpenRouter 等服务，也可连接 Ollama、LM Studio 或自定义网关
- **省 token、防限流** —— 懒翻译（只翻屏幕附近）、批量合并、并发控制、三层缓存、429/5xx 自动重试
- **动态页面** —— 翻译开启时自动补翻动态内容，在单页应用中切换页面后继续翻译
- **阅读辅助** —— 悬停对照、划词翻译、输入框翻译（`Alt+I`）、置顶翻译小窗、网页悬浮入口（默认关闭）
- **视频字幕双语（YouTube / 哔哩哔哩）** —— 在设置页开启「双语视频字幕」后，打开播放器的字幕轨即可显示「原文 + 译文」（非官方兼容功能，默认关闭）
- **EPUB 阅读与翻译** —— 导入本地无 DRM 的 EPUB 2/3，可上传本机字体，支持字号/行高/字距/段距/页宽、主题、全屏，支持目录、脚注、图片和阅读进度；双语 / 仅译文按需翻（原书不上传）
- **文本文档与双列对照** —— 支持 TXT、Markdown、LOG 的本地导入和翻译；文档阅读的显示模式中可选择“双列对照”，左侧原文、右侧译文；PDF 左侧保留原页，右侧显示文字译文。格式与编码范围见 [阅读器契约](docs/READER-ARCHITECTURE.md#txt--markdown)。
- **可选隐私保护** —— 发请求前在本地把邮箱、电话、身份证号、银行卡号换成占位符，译文回来后还原（默认关闭）
- **术语表与提示词** —— 设置首选译法，可加说明区分适用语境与例外；无说明的旧词条保持固定译法，详见[术语表帮助](docs/GLOSSARY.md)。也支持追加措辞要求和趣味风格
- **自定义目标语言** —— 内置语言之外可添加名称、标准代码和说明；无代码的虚构语言安全降级，阿拉伯语等 RTL 排版正常
- **AI 精翻** —— 可选地把标题、章节和同文章相邻段落作为有限上下文并入正常请求，不额外增加模型调用；隐私脱敏开启时不发送（默认关闭）
- **医学专业模式** —— 全局开关，优先使用已审核的医学 / 临床研究术语，保留剂量、统计结果和临床结论（默认关闭）
- **外观可调** —— 浅色 / 深夜配色、强调色、液态玻璃（导航 / 滑块 / 开关）、译文字号与行高、深色网页适配、站点规则、网页夜间模式（Beta）、译文自定义 CSS
- **中英文界面** —— 设置页、弹窗和欢迎页支持中文 / English
- **零构建** —— 不需要 npm、webpack 或编译步骤，直接加载本目录即可

## 安装

从 [GitHub Releases](https://github.com/Suethekitten/Rimefox/releases/latest) 下载 `Rimefox-v<版本号>.zip`，解压后按下表加载 `Rimefox` 文件夹。也可以直接加载含有 `manifest.json` 的仓库目录。

| | Chrome | Edge |
|---|---|---|
| 1. 打开扩展管理页 | 地址栏输入 `chrome://extensions/` | 地址栏输入 `edge://extensions/` |
| 2. 开启开发者模式 | 打开「开发者模式」 | 打开「开发人员模式」 |
| 3. 加载扩展 | 「加载已解压的扩展程序」，选择解压出的 `Rimefox` 文件夹 | 「加载解压缩的扩展」，选择解压出的 `Rimefox` 文件夹 |

> **升级**：把新版本覆盖到同一个文件夹再点「重新加载」。路径不变，设置与设备记忆密钥才能保留；会话密钥的保留期见 [隐私说明](PRIVACY.md#保存在本机的数据)。

从 **0.4.7 或更早的 DualTrans** 升级、或想用配置导出 / 导入迁移，见 [docs/UPGRADING.md](docs/UPGRADING.md)。

## 快速开始

1. 首次安装会自动打开欢迎页，点「打开设置」。在「提供商」里选择服务或新建自定义服务商，填写 API 地址和 Key。
2. 点「获取模型列表」选一个模型，也可以手动填写模型名。「测试连接」会先保存当前表单，再发出测试请求。
3. 打开普通网页，在工具栏的凛狐弹窗点「翻译此页」，也可以按默认快捷键 `Alt+A`（Mac 上为 `Option+A`）。再次按快捷键可还原。要翻译输入框内容，按默认快捷键 `Alt+I`（Mac 上为 `Option+I`），可用浏览器的撤销操作恢复。
4. 快捷键无效时，到设置页「快捷键」查看「浏览器快捷键」。如果显示「未设置」，点「去浏览器里设置」分配一个快捷键。

> Chrome 会把新扩展收进工具栏的拼图图标里，点旁边的图钉固定出来更方便。想翻本地 `file://` 页面，需要在扩展「详细信息」里打开「允许访问文件网址」。
>
> 欢迎页只在首次安装时自动打开。之后可以从设置页侧栏的「使用指南」重新查看。

阅读本地文件时，从弹窗底部点「文档阅读」，再导入文件。

## 文档

| 文档 | 内容 |
|---|---|
| [HANDOFF.md](HANDOFF.md) | 开发交接：架构、消息协议、踩坑清单、调试与发版流程 |
| [docs/TRANSLATION-ENGINE-HANDOFF.md](docs/TRANSLATION-ENGINE-HANDOFF.md) | 翻译引擎：单元模型、渲染事务、句子对齐、接手指南 |
| [docs/SHADOW-DOM-ADAPTER.md](docs/SHADOW-DOM-ADAPTER.md) | 开放 Shadow DOM / Bilibili 评论区适配与后续站点接入 |
| [docs/PROFESSIONAL-TRANSLATION.md](docs/PROFESSIONAL-TRANSLATION.md) | 医学专业模式：开关、词库来源、提示词、缓存隔离、测试与限制 |
| [docs/ROADMAP.md](docs/ROADMAP.md) | 优先级、已完成 / 待办、明确不做的清单 |
| [docs/UPGRADING.md](docs/UPGRADING.md) | 从旧版 DualTrans 升级与配置迁移 |
| [docs/VIDEO-SUBTITLES.md](docs/VIDEO-SUBTITLES.md) | YouTube / 哔哩哔哩字幕双语的限制、风险与隐私说明 |
| [docs/READER-ARCHITECTURE.md](docs/READER-ARCHITECTURE.md) | 文档阅读器、支持格式、双列对照、BookDocument 接口、翻译缓存与安全限制 |
| [docs/archive/](docs/archive/README.md) | 归档：审计报告、评估、历史验证记录（不是现状） |
| [PRIVACY.md](PRIVACY.md) · [English](docs/privacy.en.md) | 隐私说明：会发送什么、保存在哪里 |
| [SECURITY.md](SECURITY.md) | 安全问题如何私下报告 |
| [docs/STORE.md](docs/STORE.md) · [STORE-EDGE.md](docs/STORE-EDGE.md) | 上架材料：Chrome 与 Edge |
| [CHANGELOG.md](CHANGELOG.md) | 每个版本的变更 |

## 支持范围

- Chrome 114+ / Edge 114+，Manifest V3
- 视频字幕支持 YouTube 的 CC 字幕轨道，以及哔哩哔哩公开视频已提供的官方字幕轨道（人工 / AI）；需要站点提供可合法访问的字幕轨，画面硬字幕、图片 OCR 不做
- 文档阅读支持本地无 DRM、可重排 EPUB 2/3，以及 TXT / Markdown / LOG；PDF 阅读与翻译为 Beta，提供双列及版式译文预览，限制见 [PDF 说明](docs/PDF-HANDOFF.md)。固定版式 EPUB、漫画、MOBI/AZW3、DRM 暂不支持
- 扫描 PDF 可按需接入 [系统 OCR 预览](native/ocr-host/README.md)，需另装本机组件并主动授权；当前安装与平台验收边界以该说明为准
- 1.0 基础支持范围与验收门槛见[支持与验收](docs/SUPPORT.md)；直播字幕仍为实验功能，医学模式尚未证明稳定优于通用模式
- 行内格式做有限保真：局部加粗、斜体、代码、删除线、高亮、下划线、引号、按键、小字、上下标、局部颜色和普通链接可随译文保留；复杂链接或无法可靠对应的结构会保留原文，必要时在设置页写站点规则
- 开放 Shadow DOM：已适配 B 站新版评论区正文；closed Shadow Root、shadow root 直接文本、iframe 内评论区暂不支持
- B 站未登录时只展示首屏评论和“登录后查看”提示，滚动加载 / 楼中楼展开需要在登录态下验证

完整清单见 [ROADMAP.md 的「已知限制」](docs/ROADMAP.md) 与 [HANDOFF.md 的「已知问题」](HANDOFF.md)。

## 反馈问题

1. 先升级到[最新版本](https://github.com/Suethekitten/Rimefox/releases)，确认问题还在。
2. 网页翻译出错或错位时，打开「设置 → 高级 → 页面诊断」，选出问题的网页，点「生成诊断」，诊断 JSON 会复制到剪贴板。这一步不发翻译请求。
3. 到 [Issues](https://github.com/Suethekitten/Rimefox/issues/new/choose) 选「问题反馈」，填写版本、浏览器和复现步骤，并粘贴诊断信息。诊断默认已去掉页面地址的查询参数与片段以及文字预览，但仍含页面路径，粘贴前请检查并删去隐私内容。不要贴出 API Key。

安全漏洞请按 [SECURITY.md](SECURITY.md) 私下报告，不要公开提交。

## 声明

本项目独立开发。第三方来源与许可（含阅读器内置的 PDF.js）统一见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。YouTube 与哔哩哔哩字幕都是**非官方兼容**功能，与 YouTube、Google、哔哩哔哩无关联。YouTube 是 Google LLC 的商标，哔哩哔哩是其权利人的商标。

所有翻译请求只发往**你自己配置的接口**，不经过本项目作者的服务器；API Key 默认仅在本次浏览器会话中保留，也可选择在设备上记住，具体见 [隐私说明](PRIVACY.md#保存在本机的数据)。

## 致谢

弹窗底部的液态玻璃工具坞复用自 [Sak（@Saknutella）的 Liquid Glass Slider](https://github.com/Saknutella/liquid-glass-slider)（MIT）。感谢 Sak 把位移折射、三通道色散和这套弹簧手感开源出来。

## 许可

凛狐的原创内容采用 [MIT + NO CLAUDE（MITNC-1.0）](LICENSE) 许可，源码公开。第 2 条排除了 Anthropic 及条款列明的其他主体。其他用户可按许可使用、修改、分发和商用，分发时须保留版权声明、许可声明和第 2 条限制。

第三方组件沿用各自的许可证，详见 [第三方声明](THIRD-PARTY-NOTICES.md)。
