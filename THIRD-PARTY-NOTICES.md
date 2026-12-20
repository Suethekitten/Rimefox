# 第三方许可证与来源说明

凛狐（Rimefox）的原创内容采用 [MITNC-1.0](LICENSE) 许可。下列第三方代码、模型与素材沿用各自的许可条款。商店包（Chrome / Edge）也会随包分发本文件、LICENSE 和 licenses/。

## OneAIFW

- 项目：OneAIFW — <https://github.com/funstory-ai/aifw>
- 版本：`main` @ `74ee556`（评估时）
- 许可证：MIT，Copyright (c) 2025 Funstory.ai Limited
- 许可证全文：[licenses/oneaifw-MIT.txt](licenses/oneaifw-MIT.txt)（与上游根目录 `MIT-LICENSE.txt` 逐字节一致）

### 实际复用的内容

实现位置：[`lib/privacy.js`](lib/privacy.js)；评估与取舍见归档的 [`docs/archive/AIFW-PRIVACY-EVAL.md`](docs/archive/AIFW-PRIVACY-EVAL.md)（商店包不包含 docs/）。

| 上游文件 | 复用的内容 | 修改说明 |
|---|---|---|
| `core/aifw_core.zig` | 占位符格式 `__PII_<TYPE>_<n>__`；span 按「分数 → 长度 → 位置」去重；掩码/恢复流程 | 用纯 JS 重写，未使用 Zig/WASM；恢复从「找不到只告警」改为 fail-closed |
| `core/RegexRecognizer.zig` | 邮箱、电话、身份证号、银行卡号 / 银行账号的识别与打分思路 | 改写为 JS 正则并按凛狐场景收紧（Luhn、身份证校验位、电话号码形态），未移植 URL、验证码、密码、助记词、私钥；中文姓名用凛狐自己的「姓氏 + 标签」保守规则，不来自上游 |
| `tests/test_zh_pii.txt` 等 | 测试用例思路（中英混合、银行账号、占位符格式） | 重新编写测试，未直接复制夹具 |

**未复用**：Zig/WASM 核心、Rust `regex-automata` 静态库、`libs/aifw-js` 打包产物、`onnxruntime-web`、Transformers.js、任何 ONNX 模型、`py-origin` 服务端代码。

### 上游依赖的许可（仅记录，凛狐不随包分发）

| 依赖 | 许可 |
|---|---|
| `regex-automata` / `regex-syntax` | MIT OR Apache-2.0 |
| `@xenova/transformers` | Apache-2.0 |
| `opencc-js` | MIT AND Apache-2.0 |
| `js-sha3` | MIT |
| `onnxruntime-web` | MIT |
| `ckiplab/bert-tiny-chinese-ner` | **GPL-3.0**（因此明确不引入） |
| `funstory-ai/neurobert-mini` | 未公开（Hugging Face 私有） |

## fflate

- 项目：fflate — <https://github.com/101arrowz/fflate>
- 版本：`0.8.2`（浏览器 ESM 构建）
- 许可证：MIT，Copyright (c) 2023 Arjun Barrett
- 许可证全文：[licenses/fflate-MIT.txt](licenses/fflate-MIT.txt)
- 实际复用位置：[lib/vendor/fflate.browser.mjs](lib/vendor/fflate.browser.mjs)

### 实际复用的内容

EPUB 是 ZIP 容器；只使用 fflate 的同步解压（`unzipSync`）读取 `mimetype`、`META-INF/container.xml`、OPF、XHTML 和图片。保留上游代码，未修改；解压前由 `lib/reader/epub.js` 限制单条大小、总展开大小和压缩比，并拒绝路径穿越。未使用 fflate 的压缩、Worker、Node 文件系统或网络功能。

## Bilibili-thread-ripper

- 项目：[Bilibili-thread-ripper](https://github.com/MrTangLuyao/Bilibili-thread-ripper)
- 许可证：MIT，Copyright (c) 2026 Bilibili-thread-ripper contributors
- 许可证全文：[licenses/bilibili-thread-ripper-MIT.txt](licenses/bilibili-thread-ripper-MIT.txt)
- 复用 [`src/bilibili-site.js`](https://github.com/MrTangLuyao/Bilibili-thread-ripper/blob/main/src/bilibili-site.js) 的 `avToBv()`，适配为 [B 站字幕来源层](content/bilibili-subtitles-source.js) 内的本地编号转换。

## PDF.js

- 项目：PDF.js — <https://github.com/mozilla/pdf.js>（npm 包 `pdfjs-dist`）
- 版本：`4.10.38`（`legacy/build` 构建，兼容 Chrome / Edge 114）
- 许可证：Apache License 2.0，Copyright Mozilla Foundation
- 许可证全文：[reader/vendor/pdfjs/LICENSE](reader/vendor/pdfjs/LICENSE)（与 `pdfjs-dist@4.10.38` 根目录 `LICENSE` 逐字节一致）
- 实际复用位置：[reader/vendor/pdfjs/](reader/vendor/pdfjs/)

### 实际复用的内容

PDF 阅读器用 `pdf.min.mjs` 与 `pdf.worker.min.mjs` 解析、渲染 PDF 页面并读取文本层。两个文件取自 `pdfjs-dist@4.10.38/legacy/build/`，未修改。未使用 PDF.js 的查看器界面（`web/`）或 Node 构建，也未随包分发标准字体数据（`standard_fonts/`）。

### 随包的 CMap 数据

- 内容：`pdfjs-dist@4.10.38/cmaps/` 的全部 CMap 文件（`.bcmap`，中日韩字符编码），用于正确解码 CJK 编码的 PDF 文字；未修改
- 来源与许可证：Adobe Systems Incorporated，BSD 3-Clause 风格许可（Copyright 1990-2009）
- 许可证全文：[reader/vendor/pdfjs/cmaps/LICENSE](reader/vendor/pdfjs/cmaps/LICENSE)（与上游 `cmaps/LICENSE` 逐字节一致）

## Liquid Glass Slider

- 项目：Liquid Glass Slider — <https://github.com/Saknutella/liquid-glass-slider>
- 作者：Sak（GitHub [@Saknutella](https://github.com/Saknutella)）
- 版本：`main` @ `4ac99f2`（2026-10-21，上游 package.json 3.0.0）
- 许可证：MIT，Copyright (c) 2026 Liquid Glass Slider contributors
- 实际复用位置：[lib/liquid-glass/](lib/liquid-glass/)（`filter.js` / `material.js` / `dock.js` / `nav.js` / `geometry.js`）、[popup/popup.css](popup/popup.css) 的 `.foot` / `.glass-dock__*` 样式，以及 [options/options.css](options/options.css) 的 `.nav` / `.glass-nav__*` 样式

### 实际复用的内容

| 上游文件 | 复用的内容 | 修改说明 |
|---|---|---|
| `glass-filter.js` | 位移贴图与三通道色散（R/G/B 依次错开 2cab / 1cab / 0）的 SVG 组织 | 改成 ESM，去掉全局 `window`；参数与滤镜结构保留 |
| `glass-material.js` | 每个实例独立滤镜 id、按尺寸重建、WebKit / 减少透明降级 | 改成 ESM `createGlassMaterial()`，并新增 `ensureGlassFilter()` 给设置页开关 / 排版滑块共用 30×20、弹窗小开关 20×14 的固定滤镜；接入「减少透明」 |
| `liquid-glass.js` | 槽位几何、弹簧积分、拖动 / 回弹 / 放大、`requestAnimationFrame` 调度 | 弹窗改成命令工具坞（没有常驻选中项，透镜跟随 hover / 焦点，拖动不提交命令）；设置页改成竖向导航（透镜跟随当前分组 / 悬停）；滑块透镜复用同一套折射 |
| `liquid-glass.css` | 底座 / 透镜的图层顺序与材质参数 | 用 `lib/ui-tokens.css` 的变量重写为 54px 高的弹窗工具坞、220px 宽的设置页导轨和 30px 的滑块透镜 |

**未复用**：`liquid-glass-slider.standalone.html`、`dist/` 构建产物、示例页与预览素材。扩展里没有引入任何第三方运行时依赖，仍是零构建。

### 上游算法的来源

Liquid Glass Slider 的位移贴图与三通道色散又改编自 [nikdelvin/liquid-glass](https://github.com/nikdelvin/liquid-glass)（MIT，Copyright (c) 2025 Nikita Stadnik），上游修订 `49251869805a117db87c70998e3f7b83719c690e`。两份 MIT 许可全文如下。

```text
MIT License

Copyright (c) 2026 Liquid Glass Slider contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

```text
MIT License

Copyright (c) 2025 Nikita Stadnik

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Medical terminology / translation rules

- 项目：**medical-literature-translation**（Claude Skill，不是 Hugging Face 数据集）— <https://github.com/qitong/medical-literature-translation>
- 作者：Qitong Hu
- 版本：`11c9604e758fe9bbcfc25ca90e14ae1a2d1c5176`（2026-08-27）
- 许可证：MIT，Copyright (c) 2026 Qitong Hu
- 许可证全文：[licenses/qitong-medical-literature-MIT.txt](licenses/qitong-medical-literature-MIT.txt)
- 实际复用：`references/glossary.md` 的 44 条中英双向术语（3 条含多译法 / DNT 的条目未纳入）与 `references/translation-conventions.md` 中适合浏览器实时翻译的规则，改编为 `lib/medical/data/en-zh-CN.js` 和 `lib/medical/profile.js`；未引入 Python Skill、脚本运行时或上游仓库代码。

### 数据来源说明

- **Wikidata**：主命名空间结构化数据为 CC0 1.0；本项目的 56 条常见医学概念使用 Wikidata 中文标签 + P486（MeSH descriptor ID）锁定概念，并做了人工简繁 / 术语规范化。Wikidata 标签不是官方医学译名，详见 [docs/MEDICAL-DATA-AUDIT.md](docs/MEDICAL-DATA-AUDIT.md)。
- **MeSH**：只使用 P486 概念 ID 作为交叉引用，**没有打包 MeSH 数据文件**；MeSH 英文数据如未来直接使用，需按 NLM 条款署名 “Courtesy of the National Library of Medicine” 且不得暗示 NLM 背书。
- **AIX-Text/TerminologyDataset**：数据集卡声称 MIT，但仓库没有 LICENSE 文件，且内容可追溯到第三方索引 / 标准；**没有打包任何条目**，只作为候选审计对象。详见审计文档。
- **HPO / UMLS**：本轮未使用。

## 凛狐自身的第三方依赖

扩展运行时不从 npm、CDN 或远程地址加载脚本和模型；打包产物只含仓库内文件，随包或改编的第三方代码与数据均已在上文列出。开发期的 Node 只用于本地测试脚本，不进入发布包。

## 商标

YouTube 是 Google LLC 的商标，哔哩哔哩是其权利人的商标。凛狐与 YouTube、Google、哔哩哔哩无关联。
