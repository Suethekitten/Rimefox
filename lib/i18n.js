// 设置页 / 弹窗 / 欢迎页 / 文档阅读器的界面文案（中文 → English）。
// 只翻译界面，不碰网页正文与书的内容：书的正文、目录、用户数据所在的区域标 data-i18n-skip，
// 其中夹带的界面文字（页标签、版式提示等）再标 data-i18n，只翻这些「界面岛」。
//
// 用法：
//   applyI18n(document, 'en')  // 切英文
//   applyI18n(document, 'zh')  // 切回中文（从缓存的原文恢复）
// 语言设置存在 config.uiLang；设置页和弹窗各自在 init 里调用。

export const UI_LANGS = [
  { value: 'zh', label: '中文' },
  { value: 'en', label: 'English' }
];

// 键是界面里原样的中文（trim 后），值是英文
const EN = {
  '预览版': 'Preview',
  '系统 OCR ': 'System OCR ',
  '当前浏览器扩展 ID': 'Extension ID in this browser',
  '安装组件时填写此 ID；Chrome 和 Edge 的 ID 不同时需一并填写。': 'Enter this ID when installing the component. Include both IDs if Chrome and Edge use different IDs.',
  '预览版仅提供系统 OCR。扫描图像只发给本机组件；识别文字送翻时会发给你配置的翻译服务商。': 'This preview provides system OCR only. Scan images go only to the local component; recognized text is sent to your configured provider when translated.',
  '本地组件为未签名 / 未公证预览版，系统安全设置或组织策略可能阻止安装或启动。没有预览包时请保持 OCR 关闭。': 'The local component is an unsigned / unnotarized preview. System security or organization policy may prevent installation or startup. Keep OCR off if you do not have a preview package.',
  '尚未检测到中文 OCR 语言包。请打开 Windows 设置 → 时间和语言 → 语言和区域，添加简体或繁体中文及其 OCR 可选功能，再点击「重新检测」。可能需要管理员协助，凛狐不会代为安装。': 'No Chinese OCR language pack was detected. Open Windows Settings → Time & language → Language & region, add Simplified or Traditional Chinese and its OCR optional feature, then click Recheck. You may need an administrator; Rimefox will not install it for you.',
  '安装系统 OCR 预览组件': 'Install the system OCR preview component',
  '尚未发布': 'Not published yet',
  '以预览包说明为准': 'See the preview package instructions',
  '下载后先按预览包说明核对 SHA-256，再安装。': 'Verify SHA-256 as described in the preview instructions before installing.',
  '当前平台的预览组件尚未发布。请仅使用维护者提供的完整预览包及校验值；没有预览包时请保持 OCR 关闭。': 'The preview component for this platform has not been published. Use only a complete preview package and checksum from the maintainer; keep OCR off if you do not have one.',
  '解压完整 Windows 预览包，核对校验值后运行 install.ps1，填写上方的扩展 ID。无需管理员权限。': 'Extract the complete Windows preview package, verify its checksum, run install.ps1 and enter the extension ID above. Administrator privileges are not required.',
  'Windows 可能拦截未签名组件；请阅读预览包说明和系统提示，凛狐不会自动绕过安全保护。': 'Windows may block an unsigned component. Read the preview instructions and system prompts; Rimefox does not automatically bypass security protections.',
  '解压完整 macOS 预览包，核对校验值后按包内说明运行 install.sh，填写上方的扩展 ID。组件安装到用户 Library。': 'Extract the complete macOS preview package, verify its checksum and follow its instructions to run install.sh with the extension ID above. The component is installed in your user Library.',
  'macOS 可能拦截未公证组件；仅在确认来源和校验值后，按系统「隐私与安全性」中的单个程序提示处理。不要关闭 Gatekeeper。': 'macOS may block an unnotarized component. Verify the source and checksum before following the individual-program prompt in Privacy & Security. Do not disable Gatekeeper.',
  '当前平台没有系统 OCR 预览组件，请保持 OCR 关闭。': 'No system OCR preview component is available for this platform. Keep OCR off.',
  '安装后回到此页，授权连接本地组件并点击「重新检测」。': 'After installing, return here, grant permission to connect to the local component and click Recheck.',
  '全部识别语言': 'All recognition languages',
  '文档阅读': 'Documents',
  '打开文档阅读器': 'Open document reader',
  '恢复升级前设置': 'Restore pre-upgrade settings',
  '没有可恢复的升级前配置。': 'No pre-upgrade configuration is available.',
  '已恢复升级前设置，请检查接口配置并测试连接。': 'Pre-upgrade settings restored. Check your API configuration and test the connection.',
  '恢复最近一次升级前的设置？建议先导出当前配置。书库不受影响；备份不含密钥，接口地址不同的服务商需要重新填写 Key。': 'Restore the settings from before the last upgrade? Export your current configuration first. Your library is unaffected. The backup contains no keys; providers with different API addresses need their keys re-entered.',
  '接口地址已更改。请确认并保存新地址，或填写对应的 Key 后再获取模型列表。': 'The API address has changed. Confirm and save it, or enter its key, before loading models.',
  '在此设备上记住密钥': 'Remember the key on this device',
  '默认保留在当前会话中，关闭浏览器或重载扩展后需重新填写；勾选后保存到本机。': 'Kept for this session by default; enter it again after closing the browser or reloading the extension, or select to save it on this device.',
  '旧版本曾在本机保存密钥，要改为仅本次会话吗？': 'An earlier version saved your keys on this device. Keep them only for this session?',
  '改为仅本次会话': 'Use session only',
  '继续在设备上记住': 'Keep remembering on this device',
  '鉴权失败，翻译已暂停；更新密钥或测试连接后恢复。': 'Translation is paused after an authentication failure. Update the key or test the connection to resume.',
  '本次会话尚未配置密钥。': 'No key is configured for this session.',
  '翻译已暂停': 'Translation paused',
  '请先保存当前更改，再选择密钥保存方式。': 'Save your changes before choosing where to keep keys.',
  '凛狐 设置': 'Rimefox Settings',
  '左侧分类导航：点击滚到对应分组，滚动时高亮当前分组': 'Left navigation: click to jump to a section; the current section is highlighted while scrolling.',
  '设置分类': 'Sections',
  'Key 只保存在本机浏览器里，只发给你自己填的接口地址。':
    'Your key stays in this browser and is sent only to the API URL you configure.',
  '接口': 'API',
  '用你自己的接口：OpenAI 兼容 / Anthropic / Gemini。填好地址和 Key 后，点「获取模型列表」挑一个，或直接手填。':
    'Use your own API: OpenAI-compatible / Anthropic / Gemini. After entering the URL and key, click Fetch models to choose one, or type a model name manually.',
  '服务商': 'Provider',
  '提供商': 'Provider',
  '选中后自动填好地址和协议；自定义服务商保存后会出现在列表里，随时可以切回来。':
    'Selecting one fills in the URL and protocol. Custom providers appear here after saving and can be switched back anytime.',
  '服务商名称': 'Provider name',
  '删除': 'Delete',
  '名称只影响列表里怎么显示。': 'The name only affects how it appears in the list.',
  '例如：我的中转 A': 'e.g. My relay A',
  '接口协议': 'Protocol',
  '地址、Key、模型都按服务商分别保存，切换不会丢。': 'URL, key, and model are saved per provider and kept when switching.',
  'API 地址': 'API URL',
  'OpenAI 兼容的 base URL，通常以 /v1 结尾。程序会自动补 /chat/completions。':
    'OpenAI-compatible base URL, usually ending in /v1. /chat/completions is appended automatically.',
  'API Key': 'API key',
  '去申请 →': 'Get one →',
  'DeepSeek / 智谱 / 硅基流动 / 通义 等都可以，填对应平台的 Key。':
    'DeepSeek, Zhipu, SiliconFlow, Qwen and others work; use that platform’s key.',
  '模型': 'Model',
  '模型名': 'Model name',
  '填好 API 地址和 Key 后，点「获取模型列表」获取可用模型；也可以直接手填。':
    'Enter the API URL and key, then click Fetch models to load available models; you can also type a model name manually.',
  '选择 ▾': 'Select ▾',
  '获取模型列表': 'Fetch models',
  '搜索模型…': 'Search models…',
  '列表里没有？直接在上面输入模型名即可': 'Not listed? Type the model name above.',
  '思考模式': 'Thinking mode',
  '自动：不发送额外参数。尽量关闭：按服务商发送对应的关闭参数；服务不支持时会自动去掉参数重试。':
    'Auto: send no extra parameters. Off: send the provider-specific disable flags; if unsupported, retry without them.',
  '自定义参数（JSON）': 'Custom parameters (JSON)',
  '会原样合并进请求体，用于千问 / GLM 这类非标准参数；写错会被忽略。':
    'Merged into the request body for non-standard flags (Qwen / GLM); invalid values are ignored.',
  '测试连接': 'Test connection',
  '会先保存当前表单，再用它发一次很小的请求。': 'Saves the form first, then sends a tiny request.',
  '翻译': 'Translation',
  '开始翻译': 'Translate',
  '目标语言、显示方式和请求节奏。': 'Target language, display, and request cadence.',
  '语言与显示': 'Language & display',
  '目标语言': 'Target language',
  '译文样式': 'Translation style',
  '双语模式下译文的标记方式。': 'How translations are marked in bilingual mode.',
  // 弹窗磁贴只有半格宽，英文用短标签避免被截断；设置页的说明文字仍写全称
  '悬停对照': 'Hover',
  '悬停时显示对应原句；无法准确匹配时回退到行或段落。可在网页悬浮入口中快速开关。':
    'Shows the matching source sentence on hover; falls back to the line or paragraph when no reliable match exists. You can also toggle it from the on-page quick actions.',
  '开启悬停对照': 'Enable hover compare',
  '关闭悬停对照': 'Disable hover compare',
  '段落级对应': 'Paragraph-level match',
  '行级对应': 'Line-level match',
  '原文节选': 'excerpt',
  '展开全文': 'Show full text',
  '收起': 'Collapse',
  '关闭原文提示': 'Close source text',
  '原文内容，可滚动查看': 'Source text, scrollable',
  '设置保存失败，请重试': 'Could not save the setting — please retry',
  '鼠标移到已翻译的段落上，同时高亮这一处的原文和译文；仅译文模式下弹气泡显示原文。':
    'Hover a translated paragraph to highlight its source and translation; in translation-only mode, a bubble shows the source.',
  '专业翻译': 'Professional translation',
  '专业翻译质量': 'Professional translation quality',
  '快速：提示词与术语；标准：增加本地检查；严格：允许复核高风险片段。':
    'Fast: instructions and terms. Balanced: adds local checks. Strict: allows review of high-risk segments.',
  '快速': 'Fast',
  '标准（推荐）': 'Balanced (recommended)',
  '严格': 'Strict',
  '严格模式默认关闭；复核会额外调用您配置的 API，增加 Token 用量与费用。模型复核不等于医学专家审核。':
    'Strict mode is off by default. Reviews make extra calls to your configured API and increase token usage and cost. Model review is not medical expert review.',
  '严格模式额外请求上限': 'Strict mode extra request limit',
  '每个翻译批次最多允许 0–3 次额外请求（含网络重试）；整页可能包含多个批次。0 表示不额外调用。快速与标准模式不增加复核请求。':
    'Allow 0–3 extra requests per translation batch, including network retries. A page may contain multiple batches. 0 disables extra calls. Fast and balanced modes add no review requests.',
  '医学专业模式': 'Medical mode',
  '优先使用已审核的医学术语；保留剂量、统计结果和临床结论。默认关闭。':
    'Prefer reviewed medical terminology; preserve doses, statistics, and clinical conclusions. Off by default.',
  '医学专业模式：优先使用已审核的医学术语；保留剂量、统计结果和临床结论':
    'Medical mode: prefer reviewed medical terminology; preserve doses, statistics, and clinical conclusions.',
  '跳过已是目标语言的段落': 'Skip paragraphs already in the target language',
  '比如中文页翻中文时不重复翻。': 'For example, don’t retranslate a Chinese page into Chinese.',
  '界面元素也保留原文': 'Keep original UI text too',
  '导航、按钮、标签也中英对照。默认关闭：固定高度的导航条可能换行或溢出。':
    'Nav, buttons, and labels are bilingual too. Off by default: fixed-height nav bars can wrap or overflow.',
  '请求与性能': 'Requests & performance',
  '只翻屏幕附近的内容': 'Translate near the viewport only',
  '滚动到时再翻，长页面省钱；关掉则整页一次翻完。':
    'Translate on scroll to save money on long pages; turn off to translate the whole page at once.',
  '打开页面后自动翻译': 'Auto-translate on page load',
  '谨慎开启，会消耗较多额度。': 'Use with care; it consumes more quota.',
  '并发请求数': 'Concurrent requests',
  '越高整页翻完越快。DeepSeek 可设 6–10；频繁提示限流（429）时调低。':
    'Higher finishes pages faster. 6–10 works for DeepSeek; lower it if you see frequent 429s.',
  '单批条数': 'Batch size',
  '一次请求最多合并多少段。越多越省 token，但延迟更高。':
    'Maximum paragraphs per request. More saves tokens but adds latency.',
  '单批字符上限': 'Characters per batch',
  '超过就自动拆成多批。': 'Split into more batches when exceeded.',
  '长段落拆分阈值': 'Long paragraph split threshold',
  '单段超过该字符数时按句子切开分别翻译。': 'Paragraphs longer than this are split into sentences.',
  '自定义提示词': 'Custom prompt',
  '追加到系统提示词末尾；只影响措辞和术语，不会改变输出格式、条数或目标语言。留空不生效。':
    'Appended to the system prompt; it only affects wording and terminology, not output format, item count, or target language. Leave empty to disable.',
  '例如：保留代码注释原文；产品名统一译作……': 'e.g. keep code comments in the source language; always localize the product name as…',
  '术语表': 'Glossary',
  '设置术语的首选译法；可展开「术语说明」填写适用语境和例外。不填说明时固定使用指定译法。只发送命中词条，分类仍可折叠。CSV 支持 source,target,category,note 四列，兼容旧格式。':
    'Set preferred translations and expand Term note for context and exceptions. Entries without notes keep their fixed translations. Only matching entries are sent. Categories remain collapsible. CSV supports source,target,category,note and older formats.',
  '首选译法': 'Preferred translation',
  '首选译法，如 战令': 'Preferred translation, e.g. Battle Pass',
  '术语说明': 'Term note',
  '已填写': 'Has note',
  '可选。告诉 AI 首选译法适用于什么语境，以及什么时候可以使用其他表达。':
    'Optional. Tell the AI when the preferred translation applies and when another expression may be used.',
  '术语说明不能超过 500 个字符；输入内容未被截断。':
    'Term notes cannot exceed 500 characters. Your input has not been truncated.',
  '术语说明有错误，改好再保存': 'Fix term note errors before saving',
  '这个 CSV 里没有可用的原文 / 首选译法两列（分类与术语说明可选）。':
    'No usable source/preferred translation columns found (category and note are optional).',
  '指定某些词必须怎么翻（比如 Battle Pass → 战令）。全局一份，只把本页命中的词加进提示词。术语按「分类」分组折叠，CSV 第三列可以写分类。':
    'Force specific translations (e.g. Battle Pass → Battle Pass). One global list; only terms found on the page are added to the prompt. Terms are grouped and collapsible by category; the third CSV column can hold a category.',
  '＋ 添加一行': '+ Add row',
  '导入示例': 'Import sample',
  '导入 CSV': 'Import CSV',
  '关闭': 'Close',
  '编辑本页译文': 'Edit page translation',
  '导出 PDF': 'Export PDF',
  '原 PDF 页码': 'Source PDF page',
  '导出格式': 'Export format',
  '例如 2-5': 'e.g. 2-5',
  '全部页': 'All pages',
  '保存译文': 'Save translation',
  '保留原版式': 'Preserve layout',
  '可搜索译文（重排）': 'Searchable text (reflowed)',
  '补译缺失段落（会调用当前翻译服务）': 'Translate missing paragraphs using the current provider',
  '检查导出内容': 'Review export',
  '打开打印窗口': 'Open print dialog',
  '正在读取本页译文…': 'Loading this page’s translations…',
  '段落译文': 'Paragraph translation',
  '恢复机器译文': 'Restore machine translation',
  '本页没有可编辑的文字。': 'There is no editable text on this page.',
  '无法读取本页译文。': 'Could not read this page’s translations.',
  '译文未保存。': 'Edits were not saved.',
  '请输入有效页码或连续范围，例如 2-5。': 'Enter a valid page or a continuous range, such as 2-5.',
  '正在准备 PDF 页': 'Preparing PDF page',
  '翻译请求失败。可关闭补译选项，用已有译文重新准备。': 'Translation failed. Uncheck the translation option to prepare the export with existing translations.',
  '无译文': 'Missing translations',
  '无法放入版式': 'Does not fit the layout',
  '无可提取文字，保留原页图像': 'No extractable text, original page image kept',
  '以下内容将保留原文。请核对后继续。': 'The items below will keep the original content. Review them before continuing.',
  '已准备好。请在打印窗口选择「另存为 PDF」。': 'Ready. Choose “Save as PDF” in the print dialog.',
  '所选范围没有可导出的译文，请先生成或编辑译文。': 'This range has no exportable translations. Translate or edit it first.',
  '无法准备 PDF。': 'Could not prepare the PDF.',
  '无法生成 PDF 页面图像。': 'Could not create a PDF page image.',
  '导出 CSV': 'Export CSV',
  '清空': 'Clear',
  '原文': 'Source',
  '译法': 'Translation',
  '分类': 'Category',
  '未分类': 'Uncategorized',
  '原文，如 Battle Pass': 'Source, e.g. Battle Pass',
  '译法，如 战令': 'Translation, e.g. Battle Pass',
  '展开全部': 'Expand all',
  '收起全部': 'Collapse all',
  '还没有术语。可以「添加一行」手动加，或「导入示例」用现成的 109 条。':
    'No terms yet. Add one manually or import the built-in sample.',
  '通用UI': 'General UI',
  '战争雷霆': 'War Thunder',
  '塔科夫': 'Tarkov',
  '保留原文': 'Keep source',
  '二次元': 'Anime',
  '划词与字幕': 'Selection & subtitles',
  '不翻整页时，按需翻一句话或一段视频。': 'Translate a phrase or a video on demand without translating the whole page.',
  '划词翻译': 'Selection translation',
  '选中文字后按下面的方式触发，气泡里显示译文（点击气泡复制）。':
    'Select text and use one of the triggers below; the translation appears in a bubble (click to copy).',
  '右键菜单': 'Context menu',
  '「凛狐：翻译所选文字」，只有选中文字时才出现。': '“Rimefox: Translate selection”, shown only when text is selected.',
  '鼠标旁的「译」按钮': '“译” button near the cursor',
  '点击才翻译，推荐，不误触。': 'Translate on click; recommended and less accidental.',
  '选中后立即翻译': 'Translate immediately on selection',
  '选中就发请求，会消耗额度，默认关闭。': 'Sends a request as soon as text is selected; consumes quota; off by default.',
  '视频字幕': 'Video subtitles',
  '双语视频字幕': 'Bilingual video subtitles',
  '在 YouTube 或哔哩哔哩打开字幕时显示「原文 + 译文」，支持人工字幕和站点自动字幕；只翻播放位置往后约 90 秒，看多少翻多少。':
    'When captions are on in YouTube or Bilibili, show “source + translation” for manual and site-generated subtitles; only the next ~90 seconds are translated.',
  '默认关闭。非官方兼容功能，与 YouTube / Google、哔哩哔哩均无关联；依赖站点现有字幕轨道和未公开接口，改版后可能失效。':
    'Off by default. Unofficial and unaffiliated with YouTube / Google or Bilibili; it relies on existing site subtitle tracks and undocumented APIs that may break.',
  '隐私保护': 'Privacy',
  '可选：发请求前先在本地把敏感信息换成占位符，译文回来后再换回原文。默认关闭。':
    'Optional: replace sensitive data with placeholders locally before sending, then restore it after the reply. Off by default.',
  '本地脱敏': 'Local masking',
  'AI 隐私保护翻译': 'AI privacy-protected translation',
  '翻译前用占位符替换能可靠识别的敏感信息，翻译在本地还原。映射只存在本次请求的内存里，不上传、不写入设置或缓存。':
    'Before translating, reliably detectable sensitive data is replaced with placeholders and restored locally. The mapping lives only in this request\u2019s memory; it is not uploaded or written to settings or cache.',
  '只覆盖有固定格式的数据；姓名和地址仍需人工确认，模型漏掉占位符时对应段落会按翻译失败处理，不会输出错乱内容。':
    'Covers fixed-format data only; names and addresses still need review. If the model drops a placeholder, that segment fails instead of showing corrupted text.',
  '邮箱地址': 'Email addresses',
  '例如 user@example.com。': 'e.g. user@example.com.',
  '电话号码': 'Phone numbers',
  '中国手机号、座机、带 + 的国际号码；日期和订单号不会被当成电话。':
    'Chinese mobile and landline numbers and international numbers with +; dates and order numbers are not treated as phones.',
  '身份证号': 'ID card numbers',
  '18 位，校验位不正确的号码不会脱敏。': '18 digits; numbers with an invalid checksum are not masked.',
  '银行卡号': 'Bank card numbers',
  '13–19 位，通过 Luhn 校验才脱敏；订单号一般不会被误判。':
    '13\u201319 digits, masked only when the Luhn check passes; order numbers are unlikely to be caught.',
  '中文姓名': 'Chinese names',
  '只识别「姓名：」「联系人：」「我叫」等明确上下文里的姓名，默认关闭，避免把普通词当人名。':
    'Only names in explicit contexts such as “Name:”, “Contact:” or “I am …”. Off by default to avoid treating ordinary words as names.',
  '快捷键': 'Shortcuts',
  '翻译 / 还原当前页面，或翻输入框。': 'Translate / restore the page, or translate a text box.',
  '浏览器快捷键': 'Browser shortcut',
  '检测中…': 'Checking…',
  '去浏览器里设置': 'Set in browser',
  '页面内快捷键': 'In-page shortcut',
  '点击右边的按钮，然后直接按下组合键（Esc 取消）。': 'Click the button on the right, then press the shortcut (Esc to cancel).',
  '输入框翻译': 'Text box translation',
  '目标语言': 'Target language',
  '跟随页面语言': 'Follow the page language',
  '输入框快捷键': 'Text box shortcut',
  '点击右边的按钮，然后直接按下组合键（Esc 取消）。只在输入框里有光标时生效。':
    'Click the button on the right, then press the shortcut (Esc to cancel). Only works while the cursor is in a text box.',
  '「跟随页面语言」= 用页面 lang 属性认得出的语言；认不出来时用英文。':
    '“Follow the page language” uses the language in the page’s lang attribute; falls back to English.',
  '光标在输入框或可编辑区域里时，按下快捷键把这段文字翻成目标语言后原地写回；也可以右键 →「凛狐：翻译输入框内容」。有选区时只翻选中的部分，翻完按 Ctrl+Z（Mac：⌘Z）能回到原文。密码框和支付类字段不翻译，输入法拼字中不会打断。输入框里多是草稿和私信，这类翻译不写进翻译缓存。':
    'With the cursor in a text box or editable area, press the shortcut to translate that text in place; the right-click menu has “Rimefox: translate the text box” too. A selection translates only the selected part, and Ctrl+Z (⌘Z on Mac) brings the original back. Password and payment fields are skipped, and composing input is never interrupted. Drafts and private messages are not written to the translation cache.',
  '缓存与迁移': 'Cache & migration',
  '翻过的内容记在本机；换电脑或换版本时把设置带走。': 'Translations are cached locally; take settings with you when switching machines or versions.',
  '翻译缓存': 'Translation cache',
  '翻过的文字会记下来，再遇到直接用，不再请求接口。本次会话的缓存在关闭浏览器时清空；短文本（按钮、标题、导航）另存一份到磁盘，重启浏览器后还能用。缓存按网站和模型分开存；换了模型后旧译文不会再命中，会按新模型重新翻译。':
    'Translated text is cached and reused without another request. Session cache clears when the browser closes; short texts (buttons, headings, nav) are also stored on disk. Cache is separated by site and model; after switching models, old translations are not reused.',
  '当前缓存': 'Current cache',
  '正在读取…': 'Reading…',
  '刷新': 'Refresh',
  '配置迁移': 'Config migration',
  '把 API 地址、Key、模型和各项设置导出成一个 JSON 文件；换电脑或换扩展版本时导入，不用重填。':
    'Export the API URL, key, model, and settings as a JSON file; import it on another machine or version instead of re-entering everything.',
  '导出时包含 API Key': 'Include API key on export',
  '跨电脑 / 跨版本迁移必须勾选。文件里是明文，迁移完请删掉，不要外传。':
    'Required for cross-machine / cross-version migration. The file is plaintext; delete it afterwards and do not share it.',
  '导出 / 导入': 'Export / import',
  '导入会立即保存并生效。': 'Import saves and applies immediately.',
  '导出': 'Export',
  '导入': 'Import',
  '高级': 'Advanced',
  '排查问题时用。': 'For troubleshooting.',
  '输出调试日志': 'Debug logging',
  '网页控制台会打印 [凛狐] 前缀的段落切分 / 批处理信息。':
    'The page console logs paragraph splitting / batching with a [Rimefox] prefix.',
  '界面主题': 'Theme',
  '界面语言': 'Interface language',
  '只影响设置页和弹窗的界面文字；网页正文的翻译目标语言在上面的「翻译」里设置。':
    'Affects the settings and popup UI only; set the page translation target under Translation above.',
  '设置页和弹窗的配色；自动会跟随系统。不改网页内译文的样式。':
    'Colors for settings and popup; Auto follows the system. Does not change translation styles on web pages.',
  '自动': 'Auto',
  '浅色': 'Light',
  '深色': 'Dark',
  '切换到深色': 'Switch to dark',
  '切换到浅色': 'Switch to light',
  '无样式': 'None',
  '下划线': 'Underline',
  '虚线框': 'Dashed box',
  '高亮': 'Highlight',
  '半透明': 'Semi-transparent',
  '普通': 'Plain',
  '文言文': 'Classical Chinese',
  '猫娘': 'Catgirl',
  '傲娇猫娘': 'Tsundere catgirl',
  '简体中文': 'Simplified Chinese',
  '繁體中文': 'Traditional Chinese',
  '日本語': 'Japanese',
  '한국어': 'Korean',
  'Français': 'French',
  'Deutsch': 'German',
  'Español': 'Spanish',
  'Русский': 'Russian',
  'Português': 'Portuguese',
  '趣味风格强度': 'Fun style intensity',
  '轻度': 'Light',
  '标准': 'Standard',
  '夸张': 'Exaggerated',
  '仅对文言文、傲娇猫娘等趣味风格生效，普通翻译不受影响。保存后不会立刻重译；下次翻译或点「重新翻译」时生效。':
    'Applies only to fun styles such as Classical Chinese or Tsundere catgirl; plain translation is unaffected. Saving does not retranslate immediately; it applies on the next translate or Retranslate.',
  '自定义目标语言': 'Custom target languages',
  '无需改代码即可添加模型支持的语言。有标准代码时优先填写 BCP 47 标签（如 yue-Hant-HK）；虚构语言可只填名称。最多 20 种。':
    'Add languages the model supports without editing code. Use a valid BCP 47 tag when one exists (e.g. yue-Hant-HK); fictional languages may use a name only. Up to 20.',
  '显示名称': 'Display name',
  '语言代码（可选）': 'Language code (optional)',
  '翻译说明（可选）': 'Translation note (optional)',
  '例如：粤语（香港）': 'e.g. Cantonese (Hong Kong)',
  '例如：yue-Hant-HK': 'e.g. yue-Hant-HK',
  '例如：使用自然的香港粤语书面表达，以繁体字为主，避免机械转换为普通话书面语。':
    'e.g. Use natural written Hong Kong Cantonese, mainly traditional Chinese, without mechanically converting to standard written Chinese.',
  '添加': 'Add',
  '编辑': 'Edit',
  '保存修改': 'Save changes',
  '取消编辑': 'Cancel editing',
  '还没有自定义语言。添加后会出现在整页翻译、输入框翻译和弹窗的语言选择器里。':
    'No custom languages yet. Added languages appear in page translation, input translation, and the popup language selector.',
  '语言信息格式不正确': 'Invalid language data',
  '语言内部 ID 无效': 'Invalid internal language ID',
  '请填写显示名称': 'Enter a display name',
  '显示名称不能超过 40 个字符': 'Display name cannot exceed 40 characters',
  '语言代码不能超过 35 个字符': 'Language code cannot exceed 35 characters',
  '语言代码不是有效的 BCP 47 标签': 'Language code is not a valid BCP 47 tag',
  '翻译说明不能超过 300 个字符': 'Translation note cannot exceed 300 characters',
  '已有同名语言': 'A language with this name already exists',
  '已有相同语言代码': 'A language with this code already exists',
  '最多添加 20 种自定义语言': 'Up to 20 custom languages',
  '语言信息不合法': 'Invalid language data',
  '已加入表单；点「保存」后生效': 'Added to the form; click Save to apply',
  '已取消编辑': 'Editing cancelled',
  '正在编辑，修改后点「保存修改」': 'Editing; click Save changes when done',
  'AI 精翻': 'AI-enhanced translation',
  '开启后将向你配置的翻译 API 发送有限的相关上下文，可能增加输入 Token 消耗，但默认不额外发起复核请求。':
    'When enabled, limited relevant context is sent to your configured translation API. This may increase input token usage, but no extra review request is made by default.',
  '上下文只来自当前文章标题、章节、缩写定义和同文章内相邻正文，并作为不可信参考数据发送。开启不会自动启用严格质量复核；已开启的严格复核仍按原预算运行。隐私脱敏开启时整段上下文都不发送。':
    'Context comes only from the current article title, headings, abbreviation definitions, and adjacent body text in the same article, and is sent as untrusted reference data. Enabling it does not turn on strict quality review; an existing strict review still follows its own budget. When privacy masking is on, no context is sent.',
  '自动（不发额外参数）': 'Auto (no extra parameters)',
  '尽量关闭': 'Off (preferred)',
  '自定义参数': 'Custom parameters',
  '恢复默认设置': 'Reset to defaults',
  '把表单填回默认值（已保存的 API Key 保留），确认后点底部「保存」才生效。':
    'Fill the form with defaults (saved API key is kept); click Save at the bottom to apply.',
  '恢复默认': 'Reset',
  '离线自检': 'Offline self-test',
  '不联网、不调接口；改完代码后跑一遍，应显示「全部通过」。':
    'No network or API calls; run it after code changes and it should show “all passed”.',
  '打开自检页': 'Open self-test',
  '所有更改已保存': 'All changes saved',
  '放弃更改': 'Discard',
  '保存': 'Save',

  // 弹窗
  '凛狐': 'Rimefox',
  // 顶栏还要放版本、语言、主题按钮，英文副标题保持短而完整
  '双语对照翻译 · Rimefox': 'Bilingual translator',
  '翻译此页': 'Translate this page',
  '显示': 'Display',
  '双语对照': 'Bilingual',
  '仅译文': 'Translation only',
  '译成': 'To',
  '趣味翻译：选择会保留，只对当前页生效，下次明确翻译时应用':
    'Fun style: your choice is kept for this page and applies on the next explicit translate',
  '趣味': 'Fun',
  '只改写正文，只对当前页生效；选择会保留，切换下拉框不会立即重译，下次明确翻译时生效':
    'Rewrites body text only, current page only. Your choice is kept; changing the menu does not retranslate and applies on the next explicit translate.',
  '目标语言已更新；当前页面译文保持不变，点「重新翻译」后应用。':
    'The target language has changed. Existing translations are unchanged; click Retranslate to apply it.',
  '页面上下文已更新；已译内容保持不变，重新翻译后使用新上下文。':
    'Page context has changed. Existing translations are unchanged; Retranslate will use the new context.',
  '随手翻译': 'Quick translate',
  '粘贴 / 输入要翻译的文字…（Ctrl+Enter 翻译）': 'Paste or type text… (Ctrl+Enter to translate)',
  '复制结果': 'Copy result',
  '重新翻译': 'Retranslate',
  '清缓存': 'Clear cache',
  '诊断': 'Diagnose',
  '设置': 'Settings',
  '快捷操作': 'Quick actions',

  // 弹窗 · 动态状态（JS 运行时拼出来的文案，走 translateText / t）
  // busy 状态由标题「翻译中…」显示；主按钮只写动作，避免和快捷键徽章一起被截断
  '停止并还原原文': 'Stop & restore original',
  '还原原文': 'Restore original',
  '未开启': 'Off',
  'PDF 暂不支持': 'PDF not supported',
  '这是浏览器自带的 PDF 阅读器，扩展无法在里面翻译。':
    'This is the browser’s built-in PDF viewer; extensions can’t translate inside it.',
  '本地文件需要授权': 'File access needed',
  '无法连接页面脚本': 'Cannot reach the page script',
  '当前页面不支持': 'Page not supported',
  '浏览器内置页、扩展商店页、扩展自身页面无法注入脚本。请切换到普通网页（http/https）。':
    'Browser-internal pages, extension stores and extension pages can’t be injected. Open a normal http/https page.',
  '状态同步失败（页面可能正在切换）。重新打开本面板即可。':
    'Lost sync with the page (it may be navigating). Reopen this panel.',
  '正在开始翻译…': 'Starting translation…',
  '正在还原…': 'Restoring…',
  '失败原因：': 'Last error: ',
  '链接顺序无法安全重排，已保留原文。可切换双语模式查看译文。': 'Link order could not be preserved safely. The original was kept; switch to bilingual mode to view the translation.',
  '操作失败：': 'Operation failed: ',
  '切换失败：': 'Switch failed: ',
  '诊断失败：': 'Diagnostics failed: ',
  '翻译失败：': 'Translation failed: ',
  '已复制': 'Copied',
  '复制失败，请手动选中复制。': 'Copy failed; select the text and copy it manually.',
  '未知错误': 'Unknown error',
  '没有可用标签页': 'No active tab',
  '诊断信息已复制到剪贴板，直接粘贴给我。': 'Diagnostics copied to the clipboard; paste it here.',
  '当前服务商和模型': 'Current provider and model',
  // ---- 0.9.5：弹窗控制中心 ----
  '本站夜间': 'Night mode',
  '去设置 →': 'Settings →',
  '切换界面语言': 'Switch interface language',
  // 弹窗宽度固定 340px，占位文字右侧还有 Ctrl+Enter 键帽；英文短句要在 Linux 字体下也放得下
  '随手翻译：粘贴或输入文字…': 'Paste or type text…',
  // ---- 0.9.5：设置页体验打磨 ----
  '快速切换服务商': 'Quick provider switch',
  '预览深色网页': 'Preview on a dark page',
  '连接正常': 'Connected',
  '连接失败': 'Connection failed',
  '连接正常，但较慢': 'Connected, but slow',
  '这个模型带"思考"过程：每批都要先想一阵再输出，整页翻译会慢很多。建议换成不带思考的模型，或在服务商那边关闭思考模式。':
    'This model "thinks" before answering, so every batch waits first and whole-page translation is much slower. Use a non-thinking model, or turn thinking off at your provider.',
  '会话缓存': 'Session cache',
  '磁盘缓存': 'Disk cache',
  '命中率': 'Hit rate',
  '思考模型 · 较慢': 'Thinking · slower',
  // ---- 0.7.0：搜索、外观、站点与兼容性、悬浮入口 ----
  '凛狐 Rimefox': 'Rimefox',
  '搜索设置': 'Search settings',
  '没有匹配的设置，换个词试试。': 'No matching settings. Try another word.',
  '可能降低性能': 'May slow pages down',
  '可能影响页面布局': 'May affect page layout',
  '可能破坏部分页面': 'May break some pages',
  '高级参数': 'Advanced',
  '外观': 'Appearance',
  '设置页、弹窗的配色，以及网页里译文的样子。': 'Colors of the settings page and popup, and how translations look on web pages.',
  '界面': 'Interface',
  '只影响设置页和弹窗的界面文字；网页正文的翻译目标语言在「翻译」里设置。':
    'Only changes the text of the settings page and popup; the target language for web pages is set under Translation.',
  '强调色': 'Accent color',
  '设置页和弹窗的主色；网页里译文的下划线、悬停高亮和原文气泡也跟着变。':
    'Main color of the settings page and popup; translation underlines, hover highlights and source bubbles on web pages follow it too.',
  '紫罗兰': 'Violet',
  '海蓝': 'Blue',
  '青绿': 'Teal',
  '松绿': 'Green',
  '琥珀': 'Amber',
  '玫红': 'Rose',
  '石墨': 'Slate',
  '自定义颜色': 'Custom color',
  '减少透明和模糊': 'Reduce transparency and blur',
  '半透明的玻璃效果改成实色背景，弱机、外接屏和视力不佳时更清楚。':
    'Replaces the translucent glass effect with solid backgrounds; clearer on slow machines, external displays and for low vision.',
  '关闭阴影': 'Turn off shadows',
  '去掉卡片和浮层的投影，界面更平。': 'Removes shadows from cards and overlays for a flatter look.',
  '液态玻璃': 'Liquid glass',
  '设置页左侧导航和弹窗底部的液态玻璃透镜；关闭后回到普通导航和按钮，更省电。':
    'Liquid-glass lens for the settings sidebar and popup footer; turn it off for plain navigation and buttons to save power.',
  '译文排版': 'Translation typography',
  '只影响网页里插入的译文，原文不变。全部保持默认时，译文沿用原文的排版。':
    'Only affects translations inserted into web pages; the original text is unchanged. With all defaults, translations follow the original layout.',
  '字号': 'Font size',
  '跟随原文': 'Same as original',
  '行高': 'Line height',
  '与原文的间距': 'Gap below original',
  '段落译文和上面原文之间的空隙。': 'Space between a translated paragraph and the original above it.',
  '紧凑': 'Compact',
  '默认': 'Default',
  '宽松': 'Relaxed',
  '很宽': 'Wide',
  '首行缩进': 'First-line indent',
  '段落译文首行空两格。': 'Indents the first line of translated paragraphs by two characters.',
  '悬浮入口': 'Floating button',
  '在网页边上显示悬浮入口': 'Show a floating button at the page edge',
  '一个小按钮：开关翻译、切换双语 / 仅译文、查看当前服务商、翻译选中的文字、打开置顶小窗。':
    'A small button to toggle translation, switch bilingual / translation only, see the current provider, translate selected text and open the pinned window.',
  '位置': 'Position',
  '没拖拽过时贴在哪一边；在网页上拖过之后以拖拽位置为准。':
    'Which edge it sticks to before you drag it; once dragged on a page, the dragged position wins.',
  '拖拽后的位置': 'Dragged position',
  '在网页上按住小球拖动：靠近左 / 右边缘松手会吸附到边上，其它位置保持悬浮。':
    'Press and drag the ball on any page: release near the left or right edge and it snaps there; anywhere else it keeps floating.',
  '右侧': 'Right',
  '左侧': 'Left',
  '自动隐藏': 'Auto-hide',
  '平时只露出一小截，鼠标移过去再展开。': 'Mostly tucked away; expands when you hover over it.',
  '置顶翻译窗': 'Pinned translation window',
  '置顶小窗': 'Pinned window',
  '在悬浮入口或划词气泡里点「置顶」，划词译文会固定在一个始终在最上层的小窗里，看 PDF、全屏视频或多窗口阅读时用。需要 Chrome 116 以上；不支持时改用普通小窗。':
    'Click Pin in the floating button or the selection bubble to keep selection translations in an always-on-top window, handy for PDFs, full-screen video or multi-window reading. Needs Chrome 116+; otherwise a normal small window is used.',
  '站点与兼容性': 'Sites & compatibility',
  '会改变网页外观的开关集中在这里；某个网站翻得不好时，用站点规则单独调整。':
    'Switches that change how web pages look live here; if a site translates poorly, adjust it with a site rule.',
  '页面适配': 'Page adaptation',
  '深色网页自动调整译文颜色': 'Adjust translation colors on dark pages',
  '检测到网页是深色背景时，译文下划线、高亮和气泡换成适合夜读的颜色。':
    'When a page has a dark background, translation underlines, highlights and bubbles switch to night-friendly colors.',
  '站点规则': 'Site rules',
  '按网址指定只翻哪些区域、跳过哪些区域，或固定显示方式。内置规则随版本更新；你自己的规则写在下面，优先生效。':
    'Choose by URL which areas to translate or skip, or fix the display mode. Built-in rules update with new versions; your own rules go below and take priority.',
  '内置规则': 'Built-in rules',
  'GitHub：文件列表里的文件名不翻译': 'GitHub: file names in file lists are not translated',
  'Wikipedia：语言切换列表（上百个语言名）不翻译': 'Wikipedia: the language switcher (hundreds of language names) is not translated',
  '我的规则（JSON）': 'My rules (JSON)',
  'matches 匹配网址。textSelectors 只翻指定区域，supplementSelectors 额外补译，excludeSelectors 排除区域。translateComponents 开启组件翻译，frameMatches 指定可翻译的嵌入页网址。还可设置 mode 和 theme。':
    'matches selects pages. textSelectors limits translation, supplementSelectors adds areas, and excludeSelectors skips areas. translateComponents enables component translation and frameMatches selects embedded documents. mode and theme are optional.',
  '网页夜间模式（Beta）': 'Web night mode (Beta)',
  '启用网页夜间模式': 'Enable web night mode',
  '把网页反色成深色，图片和视频保持原样。只在下面列出的网站生效；用画布绘制的界面、复杂背景图可能显示异常。':
    'Inverts pages to dark while keeping images and video as they are. Only applies to the sites listed below; canvas-drawn interfaces and complex background images may look wrong.',
  '生效的网站': 'Sites',
  '一行一个域名，包含子域名，例如 example.com。也可以在弹窗里一键加入当前网站。':
    'One domain per line, subdomains included, e.g. example.com. You can also add the current site from the popup.',
  '译文自定义 CSS': 'Custom translation CSS',
  '只作用于网页里的译文，站点适配坏掉时临时救急。只能写属性声明，例如 color: #555; font-size: 0.95em; 不支持选择器、@ 规则和 url()。':
    'Applies only to translations on web pages, as a quick fix when a site looks wrong. Declarations only, e.g. color: #555; font-size: 0.95em; no selectors, @ rules or url().',
  '设置在别的页面被修改过；保存时会以这里的内容为准': 'Settings were changed on another page; saving here will overwrite them',
  '站点规则有错误，改好再保存': 'Site rules have errors; fix them before saving',
  '译文自定义 CSS 有错误，改好再保存': 'Custom translation CSS has errors; fix it before saving',
  '站点规则必须是一个 JSON 数组': 'Site rules must be a JSON array',
  '不能包含 { } @ < \\ 这些字符（只写属性声明，不写选择器和 @ 规则）':
    'Can’t contain { } @ < \\ (declarations only, no selectors or @ rules)',
  '不能引用外部资源（url() / image-set()）': 'Can’t reference external resources (url() / image-set())',
  '不能包含脚本相关写法': 'Can’t contain script-like code',
  '不能包含注释': 'Can’t contain comments',
  '夜间': 'Night',
  '本站夜间模式（Beta）：把网页反色成深色，图片和视频保持原样': 'Night mode for this site (Beta): inverts the page to dark, keeping images and video as they are',
  '把网页反色成深色，只对这个网站生效（Beta）': 'Inverts the page to dark, for this site only (Beta)',
  // 0.6.2 起漏掉的几处
  '＋ 新建自定义服务商': '+ New custom provider',
  'OpenAI 兼容': 'OpenAI-compatible',
  '智谱 GLM': 'Zhipu GLM',
  '月之暗面 Kimi': 'Moonshot Kimi',
  '阿里云百炼（千问）': 'Alibaba Cloud Model Studio (Qwen)',
  '硅基流动': 'SiliconFlow',
  'Ollama（本地）': 'Ollama (local)',
  'LM Studio（本地）': 'LM Studio (local)',
  '浏览器快捷键：读取失败': 'Browser shortcut: could not read it',

  // ---- 首次安装欢迎页 / 新手引导 ----
  '凛狐 · 新手引导': 'Rimefox · Getting started',
  '跳到主要内容': 'Skip to main content',
  '双语对照翻译': 'Bilingual translation',
  '版本': 'Version',
  '切换界面语言为英文': 'Switch interface language to English',
  '切换界面语言为中文': 'Switch interface language to Chinese',
  '引导步骤': 'Guide steps',
  '欢迎': 'Welcome',
  '认识凛狐': 'Meet Rimefox',
  '功能': 'Features',
  '能做什么': 'What it does',
  '配置': 'Set up',
  '连接翻译服务': 'Connect a translator',
  '开始': 'Start',
  '基本用法': 'Basic usage',
  '大约 2 分钟即可完成。': 'Takes about 2 minutes.',
  '密钥默认仅在本次浏览器会话有效。': 'By default, your key lasts for this browser session.',
  '首次安装 · 欢迎': 'First install · Welcome',
  '让跨语言阅读': 'Make reading across languages',
  '自然发生。': 'feel natural.',
  '凛狐把原文和译文放在一起，不打断你的阅读节奏。用你自己的 API Key，选择你信任的翻译模型。':
    'Rimefox keeps the original and the translation together without breaking your reading flow. Use your own API key and choose the model you trust.',
  '整页双语对照': 'Bilingual pages',
  '无遥测': 'No telemetry',
  '开始配置': 'Set up translation',
  '先看看功能': 'See what it does',
  '原文与译文同屏': 'Original and translation together',
  '页面文字只发给你配置的接口': 'Page text goes only to the endpoint you configure',
  '支持中文 / English 界面': 'Chinese / English interface',
  '译文': 'Translation',
  '已翻译': 'Translated',
  '划词翻译': 'Selection translation',
  '示意图 · 实际界面以扩展为准': 'Illustration · actual interface may differ',
  '主要功能': 'Main features',
  '翻译网页、文档和视频字幕': 'Translate web pages, documents and video subtitles',
  '按阅读场景选择整页翻译、划词翻译或双语对照。': 'Translate a full page or a selection, or read the original and translation together.',
  '整页双语翻译': 'Full-page bilingual translation',
  '原文与译文分层显示，可切换双语或仅译文；动态加载的内容会继续补翻。':
    'Original and translation are layered together, with bilingual or translation-only views; dynamically loaded content keeps getting translated.',
  '从弹窗底部打开「文档阅读」，导入本地文件，按需翻译或切换双列对照。PDF 翻译目前为测试功能。':
    'Open “Documents” at the bottom of the popup to import local files, translate as needed, or switch to side-by-side view. PDF translation is in beta.',
  '支持的格式': 'Supported formats',
  '划词即时翻译': 'Instant selection translation',
  '选中文字后点旁边的「译」或使用右键菜单，气泡里显示译文，可复制或置顶。':
    'Select text, then click “Translate” or use the context menu. The result appears in a bubble and can be copied or pinned.',
  '视频字幕双语': 'Bilingual video subtitles',
  '在 YouTube 或哔哩哔哩打开字幕时显示原文和译文。默认关闭，非官方兼容功能，依赖平台接口，可能随平台更新失效。':
    'Show source and translation when captions are on in YouTube or Bilibili. Off by default, unofficial compatibility feature; it depends on site interfaces and may break after site updates.',
  '多模型 API 支持': 'Bring your own model',
  '支持 OpenAI 兼容接口、Anthropic Claude 和 Google Gemini，也可连接 Ollama 或 LM Studio 等本地服务。':
    'Use an OpenAI-compatible endpoint, Anthropic Claude or Google Gemini, or connect to a local service such as Ollama or LM Studio.',
  '术语表与自定义提示词': 'Glossary and custom prompts',
  '指定术语的固定译法，追加自己的措辞要求，让译文更贴近你的习惯。':
    'Fix how key terms are translated and add your own wording preferences so results match your style.',
  '配置翻译服务': 'Set up translation',
  '使用你自己的 API Key': 'Use your own API key',
  '凛狐采用 BYOK（Bring Your Own Key）模式：扩展不内置翻译额度，也不经过作者服务器。你需要准备一个兼容服务的 API Key，翻译才会工作。':
    'Rimefox uses BYOK (Bring Your Own Key): no translation quota is bundled, and requests never pass through the author’s server. You need an API key from a compatible provider before translation can work.',
  '为什么需要 API Key？': 'Why do I need an API key?',
  '翻译由你自己选择的模型完成，请求直接发往你填写的接口。':
    'Translation is done by the model you choose, and requests go directly to the endpoint you configure.',
  '服务商可能按用量收费，价格和数据处理方式以服务商为准。':
    'Providers may charge by usage; pricing and data handling are set by the provider.',
  '没有内置免费额度；换服务商或模型只需在设置里修改。':
    'No free translation quota is included; to switch providers or models, just change it in settings.',
  '可以选择哪些服务': 'Which providers can I use?',
  '通义千问': 'Qwen',
  '自定义 / 兼容网关': 'Custom / compatible gateway',
  '也可以填入自定义的 OpenAI 兼容网关。不确定选哪个？先确认服务商支持你需要的语言，以及价格是否合适。':
    'You can also enter a custom OpenAI-compatible gateway. Check that your provider supports the languages you need and fits your budget.',
  '三步完成配置': 'Set up in three steps',
  '打开扩展设置': 'Open extension settings',
  '点下面的按钮，或从扩展菜单进入设置。': 'Use the button below, or open settings from the extensions menu.',
  '选择服务商，填写密钥并选择模型': 'Choose a provider, enter your key and select a model',
  '优先使用预填的 API 地址。可以获取模型列表，也可以手动输入模型名。':
    'Start with the prefilled API URL. Fetch the model list or enter a model name manually.',
  '点「测试连接」': 'Click “Test connection”',
  '扩展会先保存当前表单，再发出一次测试请求。连接正常后就可以去翻译网页了。':
    'Rimefox saves the form before sending a test request. Once the connection works, you can start translating pages.',
  '打开设置': 'Open settings',
  '没有 Key？先到你选择的服务商控制台创建，再回到这里填写。':
    'No key yet? Create one in your provider’s dashboard, then come back and enter it here.',
  '关于隐私': 'About privacy',
  '新填的 API Key 默认只在本次浏览器会话有效，关闭浏览器或重新加载扩展后需要重新填写。开启「在此设备上记住密钥」后，密钥会保存在本机的扩展凭据库。':
    'By default, a new API key lasts for the current browser session. Enter it again after closing the browser or reloading the extension. Turn on “Remember the key on this device” to store it in the extension’s local credential store.',
  '待翻文本直接发往你配置的接口，密钥只发给该接口用于认证。凛狐没有作者服务器，也不收集遥测数据。':
    'Rimefox sends the text directly to your configured endpoint and sends the key there only for authentication. Rimefox has no author-operated server and collects no telemetry.',
  '可选的本地脱敏默认关闭，开启后会在发请求前把可识别的邮箱、电话、身份证号和银行卡号换成占位符。第三方服务商的数据处理以其隐私政策为准。':
    'Optional local masking is off by default. When enabled, detectable emails, phone numbers, ID card numbers and bank card numbers are replaced with placeholders before sending. Third-party providers process data under their own privacy policies.',
  '阅读隐私说明': 'Read the privacy policy',
  '开始使用': 'Start using Rimefox',
  '四步开始第一次翻译': 'Four steps to your first translation',
  '配置完成后，打开任意普通网页就能试。': 'Once set up, open any regular web page and try it.',
  '打开任意普通网页': 'Open any regular web page',
  '支持 http / https 页面。浏览器内置页和扩展商店页不能翻译。':
    'http / https pages work. Browser-internal pages and extension store pages cannot be translated.',
  '点击工具栏里的凛狐图标': 'Click the Rimefox icon in the toolbar',
  '默认按 Alt + A（Mac：Option + A）可翻译或还原。按键无效时，在设置页的「快捷键」中查看浏览器绑定。':
    'The default shortcut is Alt + A (Option + A on Mac). If it doesn’t work, check the browser binding under “Shortcuts” in Settings.',
  '选择整页翻译或划词翻译': 'Translate the whole page or just a selection',
  '整页翻译在弹窗里点「翻译此页」；划词时选中文字再点「译」。':
    'Click “Translate this page” in the popup for the whole page, or select text and click “Translate” for a selection.',
  '想试字幕就打开 CC': 'For captions, turn on CC',
  '在设置页的「划词与字幕」中开启「双语视频字幕」，再到 YouTube 或哔哩哔哩播放器里打开字幕。':
    'Enable “Bilingual video subtitles” under “Selection & subtitles” in Settings, then turn on captions in the YouTube or Bilibili player.',
  '把凛狐固定到工具栏': 'Pin Rimefox to the toolbar',
  'Chrome 和 Edge 会把新扩展收进拼图（扩展）菜单。点旁边的图钉就能固定；扩展无法替你自动固定。':
    'Chrome and Edge tuck new extensions into the puzzle (extensions) menu. Click the pin next to Rimefox to keep it visible; extensions cannot pin themselves automatically.',
  '准备好了': 'You’re all set',
  '可以随时从设置页侧栏打开「使用指南」。':
    'You can reopen the guide anytime from the Settings sidebar.',
  '查看详细文档': 'View documentation',
  '上一步': 'Back',
  '下一步': 'Next',
  '用你自己的 Key，不经过作者服务器。': 'Your own key. No author server.',
  '相关链接': 'Related links',
  '隐私说明': 'Privacy',
  '源码': 'Source',
  '文档': 'Docs',
  '界面语言已切换为英文': 'Interface language set to English',
  '界面语言已切换为中文': 'Interface language set to Chinese',
  '请在扩展环境中打开设置页。': 'Open this page inside the extension to reach settings.',
  '无法打开设置页，请从扩展菜单进入。': 'Could not open settings; use the extensions menu instead.',
  '已打开设置页': 'Settings opened',
  '使用指南': 'User guide',
  '指南': 'Guide',
  '重新查看首次安装时的功能介绍和配置步骤。': 'Revisit the feature tour and setup steps from your first install.',
  '打开使用指南': 'Open the user guide',
  // —— OCR（设置页区块） ——
  '识别 PDF 扫描页里的文字。需要安装凛狐本地 OCR 组件；扩展不会自动下载或安装任何程序。': 'Recognize text on scanned PDF pages. Requires the Rimefox local OCR component; the extension never downloads or installs programs on its own.',
  '扫描页文字识别': 'Scanned page text recognition',
  'OCR 引擎': 'OCR engine',
  '识别在本机完成，无需 API Key；识别出的文字送翻时仍会发给你配置的翻译服务商。自动选择会优先使用系统 OCR。': 'Recognition runs on this device and needs no API key; recognized text is still sent to your translation provider when translated. Automatic prefers the system OCR.',
  '识别在本机完成，无需 API Key；识别出的文字送翻时仍会发给你配置的翻译服务商。': 'Recognition runs on this device and needs no API key; recognized text is still sent to your translation provider when translated.',
  '自动选择': 'Automatic',
  '系统 OCR': 'System OCR',
  '本地 PaddleOCR': 'Local PaddleOCR',
  '关闭 OCR': 'Turn off OCR',
  '组件状态': 'Component status',
  '尚未检测。': 'Not checked yet.',
  '正在检测…': 'Checking…',
  '授权连接': 'Allow connection',
  '安装说明': 'How to install',
  '重新检测': 'Check again',
  '安装本地 OCR 组件': 'Install the local OCR component',
  '安装本地 PaddleOCR': 'Install local PaddleOCR',
  '当前平台': 'Platform',
  '下载大小': 'Download size',
  '所需空间': 'Disk space',
  '解压大小': 'Unpacked size',
  '点击「下载」获取安装包，并按系统提示完成安装。': 'Click Download to get the installer, then follow the system prompts to install it.',
  '回到此页，点击「重新检测」。': 'Come back to this page and click Check again.',
  '下载': 'Download',
  '系统 OCR（macOS 文本识别）': 'System OCR (macOS Text Recognition)',
  '系统 OCR（Windows OCR）': 'System OCR (Windows OCR)',
  '已就绪': 'Ready',
  '未配置OCR': 'No OCR configured',
  '需要授权连接本地 OCR 组件': 'Permission is needed to connect to the local OCR component',
  '未检测到本地 OCR 组件': 'Local OCR component not found',
  '所选引擎尚未安装': 'The selected engine is not installed',
  '所选引擎缺少模型': 'The selected engine is missing its model',
  '所选引擎缺少识别语言': 'The selected engine is missing the recognition language',
  '本地 OCR 组件版本不兼容，请更新组件': 'The local OCR component is incompatible; please update it',
  '当前系统不支持所选 OCR': 'The selected OCR is not available on this system',
  '检测失败，可点击「重新检测」重试': 'Check failed; click Check again to retry',
  'OCR 已关闭': 'OCR is turned off',
  '自动选择：': 'Automatic: ',
  '可识别：': 'Languages: ',
  '设备：': 'Device: ',
  '已连接本地组件': 'Connected to local component',
  '尚未授权连接本地组件。': 'Not yet allowed to connect to the local component.',
  '未连接本地组件。': 'Not connected to the local component.',
  '未知平台': 'Unknown platform',
  '以发布页为准': 'See the release page',
  '当前平台的安装包尚未发布。开发者可按仓库 native/ocr-host 的说明自行构建。': 'No installer has been published for this platform yet. Developers can build it from native/ocr-host in the repository.',
  '取消': 'Cancel',
  // —— 设置页：页面诊断（0.16.5 之后从弹窗移来） ——
  '页面诊断': 'Page diagnostics',
  '选一个已打开的网页，生成段落切分与跳过原因的诊断信息并复制到剪贴板，反馈问题时直接粘贴。不发翻译请求。': 'Pick an open web page to generate diagnostics on paragraph splitting and skip reasons, copied to the clipboard for bug reports. No translation requests are sent.',
  '要诊断的网页': 'Web page to diagnose',
  '生成诊断': 'Run diagnostics',
  '没有已打开的网页': 'No open web pages',
  '该网页还没加载凛狐，刷新网页后再试。': 'Rimefox is not loaded on this page yet. Reload the page and try again.',
  // —— 文档阅读器 ——
  '凛狐阅读器': 'Rimefox Reader',
  '返回书库': 'Back to library',
  '← 书库': '← Library',
  '显示模式': 'Display mode',
  '双语': 'Bilingual',
  '翻译当前章节': 'Translate the current chapter',
  '翻译本章': 'Translate chapter',
  '在译文页和原页之间切换': 'Switch between the translated page and the original page',
  '显示原文': 'Show original',
  '显示译文': 'Show translation',
  '导航': 'Navigation',
  '目录': 'Contents',
  '页面视图': 'Page view',
  '缩小': 'Zoom out',
  '放大': 'Zoom in',
  '适合宽度': 'Fit width',
  '单栏放大': 'Zoom to one column',
  '单栏': 'One column',
  '窗口': 'Window',
  '全屏阅读': 'Full screen',
  '退出全屏': 'Exit full screen',
  '阅读设置': 'Reading settings',
  '把文档放进凛狐': 'Bring your documents into Rimefox',
  '原书只保存在本机。导入后可阅读、翻译、记住进度；不上传原书，不读取账号信息。': 'Books stay on this device. After importing you can read, translate and keep your place. Books are never uploaded, and no account information is read.',
  '选择 EPUB / PDF / TXT / Markdown 或拖到这里': 'Choose an EPUB / PDF / TXT / Markdown file or drop it here',
  '支持 EPUB、PDF、TXT、Markdown；文本文档最大 16 MB，其他格式上限可在设置里调整': 'Supports EPUB, PDF, TXT and Markdown. Text documents can be up to 16 MB; the limit for other formats can be changed in settings.',
  '取消导入': 'Cancel import',
  '我的书': 'My books',
  '页码': 'Page',
  '跳页': 'Go',
  '搜索全文': 'Search the full text',
  '搜索': 'Search',
  '当前为纯文字重排，图表 / 公式请切回「原版版面」查看。': 'This is a text-only reflow. Switch back to “Original layout” to see figures and formulas.',
  '切换原版版面': 'Switch to original layout',
  '停止': 'Stop',
  '脚注': 'Footnotes',
  '完成': 'Done',
  '字体大小': 'Font size',
  '页宽': 'Page width',
  '字间距': 'Letter spacing',
  '段间距': 'Paragraph spacing',
  '单本上限': 'Per-book limit',
  'MB（超过不导入）': 'MB (larger files are not imported)',
  '书库容量上限': 'Library limit',
  '默认 1 GB，可自行调整。只限制新导入，不会删除已有文档；不预分配磁盘空间，浏览器实际可用空间可能更少。': 'Default 1 GB, adjustable. It only limits new imports and never deletes existing documents. No disk space is reserved in advance, and the browser may have less space available.',
  '主题': 'Theme',
  '跟随扩展': 'Follow extension',
  '纸张': 'Sepia',
  '正文字体': 'Body font',
  '我的字体（本机上传）': 'My font (uploaded on this device)',
  '系统宋体': 'System serif',
  '系统黑体': 'System sans-serif',
  '本机字体': 'Local font',
  '未上传': 'Not uploaded',
  '上传字体': 'Upload font',
  '移除': 'Remove',
  '字体只保存在本机，不会上传；请确保你有该字体的使用授权。': 'Fonts are stored only on this device and are never uploaded. Make sure you are licensed to use the font.',
  '原版版面': 'Original layout',
  '双列对照': 'Side by side',
  '双列版式（预览）': 'Side-by-side layout (preview)',
  '流式原版': 'Reflow: original',
  '流式双语': 'Reflow: bilingual',
  '流式仅译文': 'Reflow: translation only',
  '这个 PDF 有密码保护，凛狐不会绕过。': 'This PDF is password-protected. Rimefox does not bypass passwords.',
  '这个 PDF 已损坏或不是有效的 PDF 文件。': 'This PDF is damaged or is not a valid PDF file.',
  'PDF 文件不完整（可能下载中断）。': 'The PDF file is incomplete (the download may have been interrupted).',
  '这不是可读取的 EPUB 文件。': 'This is not a readable EPUB file.',
  '这本 EPUB 有 DRM / 加密保护，凛狐不会绕过。': 'This EPUB has DRM / encryption. Rimefox does not bypass it.',
  '暂不支持固定版式 EPUB（0.13.0 只支持可重排文字书）。': 'Fixed-layout EPUBs are not supported yet; only reflowable books are.',
  '文件或解压后的内容超过安全上限，请缩小文件后重试。': 'The file or its unpacked contents exceed the safety limit. Use a smaller file and try again.',
  'EPUB 结构损坏或缺少必要文件。': 'The EPUB structure is damaged or required files are missing.',
  'EPUB 压缩包异常，已拒绝导入。': 'The EPUB archive is malformed and was rejected.',
  'EPUB 缺少章节内容。': 'The EPUB has no chapter content.',
  'EPUB 含有不支持的媒体资源。': 'The EPUB contains unsupported media.',
  '导入失败。': 'Import failed.',
  '接口鉴权失败，翻译已暂停；请在设置中更新密钥或测试连接。': 'API authentication failed, so translation is paused. Update the key or test the connection in settings.',
  '翻译配置已变化；请选择双语或点「翻译本章」使用新配置。': 'Translation settings changed. Choose Bilingual or click “Translate chapter” to use the new settings.',
  '无法读取扩展配置，请重新打开阅读器。': 'Could not read the extension settings. Reopen the reader.',
  '目标语言已切换（只影响阅读器）；点「双语」或「翻译本章」按新语言翻译 PDF。': 'Target language changed (reader only). Choose Bilingual or click “Translate chapter” to translate the PDF into the new language.',
  '目标语言已切换，正在按新语言重新翻译。': 'Target language changed; translating again in the new language.',
  '目标语言已切换，正在保持双列版式重新翻译。': 'Target language changed; translating again in the side-by-side layout.',
  '目标语言已切换（只影响阅读器）；点「双语」或「翻译本章」按新语言翻译。': 'Target language changed (reader only). Choose Bilingual or click “Translate chapter” to translate into the new language.',
  '我的字体': 'My font',
  '字体已保存到本机。': 'Font saved on this device.',
  '格式不支持': 'unsupported format',
  '已移除本机字体。': 'Local font removed.',
  '书': 'Book',
  '还没有导入 EPUB / PDF。选择一本无 DRM 的书开始。': 'No books imported yet. Choose a DRM-free book to start.',
  '尚未开始': 'Not started',
  '打开': 'Open',
  '纯文本文档最大支持 16 MB。': 'Text documents can be up to 16 MB.',
  '正在解析…': 'Parsing…',
  '这本书已导入，直接打开。': 'This book is already imported, so it was opened.',
  '已导入。': 'Imported.',
  '已取消导入。': 'Import cancelled.',
  '正在解析 PDF…': 'Parsing PDF…',
  '搜索中…': 'Searching…',
  '本页有文字层，但没有可翻译的正文。': 'This page has a text layer but no text to translate.',
  '本页没有可提取的文字（可能是扫描页）。': 'No text could be extracted from this page (it may be a scan).',
  '正在本机识别本页文字…': 'Recognizing text on this page on this device…',
  '本页没有识别到文字。': 'No text was recognized on this page.',
  '书文件丢失，请重新导入。': 'The book file is missing. Import it again.',
  '目录来自 PDF 书签': 'Contents from PDF bookmarks',
  '目录来自书内目录页（页码为书内页码）': 'Contents from the book’s contents page (page numbers are printed page numbers)',
  '本页渲染失败，点击重试。': 'This page failed to render. Click to retry.',
  '章节为空': 'The chapter is empty',
  '原文已经是目标语言，未发送翻译请求。': 'The text is already in the target language, so no translation request was sent.',
  '尚未配置翻译 API。': 'No translation API is configured yet.',
  '当前环境不支持全屏。': 'Full screen is not supported here.',
  '还没有配置翻译 API，流式视图可看原文。': 'No translation API is configured yet. You can read the original in the reflow view.',
  '还没有配置翻译 API，无法显示译文。': 'No translation API is configured yet, so translations cannot be shown.',
  '已停止翻译。': 'Translation stopped.',
  '版式预览：本页没有可定位的文字，原页保留。': 'Layout preview: no text on this page could be located, so the original page is kept.',
  '版式预览：本页译文尚未生成，暂时显示原页。': 'Layout preview: this page has not been translated yet, so the original page is shown for now.',
  '保留版式的译文页（预览）': 'Translated page in the original layout (preview)',
  '查看本页完整译文': 'Show the full translation of this page',
  '无法解码文档，请另存为 UTF-8 文本后再导入。': 'The document could not be decoded. Save it as UTF-8 text and import it again.',
  '文本文档内容过大，请分成多个文件。': 'The text document is too large. Split it into several files.',
  '文件包含二进制内容，不是可读取的文本文档。': 'The file contains binary data and is not a readable text document.',
  'Markdown 表格列数过多。': 'The Markdown table has too many columns.',
  '请选择 TXT 或 Markdown 文档。': 'Choose a TXT or Markdown document.',
  '这个文档没有可阅读的文字。': 'This document has no readable text.',
  '文档行数过多，请拆分后再导入。': 'The document has too many lines. Split it and import again.',
  '文档段落过多，请拆分后再导入。': 'The document has too many paragraphs. Split it and import again.',
  'EPUB 解压超时，请检查文件后重试。': 'Unpacking the EPUB timed out. Check the file and try again.',
  'EPUB 解压失败，请检查文件后重试。': 'Unpacking the EPUB failed. Check the file and try again.',
  '阅读器数据库升级被其他标签页占用，请关闭其他阅读器标签页后重试。': 'Another reader tab is blocking the database upgrade. Close other reader tabs and try again.',
  '翻译请求失败': 'Translation request failed',

  // ---- 设置页 / 弹窗：模型获取、测试连接与提示 ----
  '趣味翻译': 'Fun translation',
  '测试中…': 'Testing…',
  '先填好 API 地址和 Key。': 'Enter the API URL and key first.',
  '正在获取模型列表…': 'Loading models…',
  '按下组合键…': 'Press a shortcut…',
  'Alt 或 Ctrl': 'Alt or Ctrl',
  'Option 或 Control': 'Option or Control',
  '已取消，快捷键没变。': 'Cancelled; the shortcut is unchanged.',
  '悬浮窗位置已恢复默认': 'Floating window position reset to default',
  '翻译缓存已清空': 'Translation cache cleared',
  '后台没有响应': 'No response from the background',
  '后台没有返回结果': 'The background returned no result',
  '无法读取或保存扩展配置': 'Could not read or save the extension settings',
  '扩展页面必须提交配置补丁': 'Extension pages must submit a settings patch',
  '文件内容不是一个 JSON 对象': 'The file is not a JSON object',
  '这不是凛狐的配置文件（缺少 app="rimefox" 标记）': 'This is not a Rimefox settings file (missing the app="rimefox" marker)',
  '配置文件缺少 schema 版本号': 'The settings file is missing a schema version',
  '配置文件版本比当前扩展新，请先升级扩展': 'The settings file is newer than this extension; update the extension first',
  '配置文件里没有 config 对象': 'The settings file has no config object',
  '允许访问文件网址': 'Allow access to file URLs',
  '允许访问文件 URL': 'Allow access to file URLs',
  '没有匹配的模型': 'No matching models',
  '还没有拉取到模型列表': 'No models loaded yet',
  '先点「获取模型列表」把可用模型拉下来。': 'Click “Fetch models” first to load the available models.',
  '填好 API 地址和 Key 后，点「获取模型列表」获取可用模型；也可以直接手填模型名。':
    'Enter the API URL and key, then click Fetch models to load available models; you can also type a model name manually.',
  '术语表是空的，没有可导出的内容。': 'The glossary is empty; there is nothing to export.',
  '新的自定义服务商：填地址和 Key，测试通过后改个名字点「保存」。':
    'New custom provider: enter the URL and key, test the connection, then rename it and click Save.',
  '自定义服务商：地址、Key、模型都会单独记住；默认按 OpenAI 通用协议，需要时可改「接口协议」。':
    'Custom providers keep their own URL, key and model; OpenAI-compatible is used by default and you can change the protocol if needed.',
  '已删除该自定义服务商（点底部「保存」后生效）。': 'Custom provider deleted (click Save at the bottom to apply).',
  '已导出（含 API Key，用完请删除这个文件）': 'Exported (includes the API key; delete the file when you are done)',
  '已导出（不含 API Key，迁移后需要手动填 Key）': 'Exported (no API key; enter the key manually after migrating)',
  '不是合法的 JSON 文件': 'Not a valid JSON file',
  '自定义': 'Custom',
  'Anthropic 的地址，通常填 https://api.anthropic.com/v1（程序会自动补 /messages）。':
    'Anthropic URL, usually https://api.anthropic.com/v1 (/messages is appended automatically).',
  '在 console.anthropic.com 申请，形如 sk-ant-...': 'Create one at console.anthropic.com; it looks like sk-ant-...',
  'Google 的地址，通常填 https://generativelanguage.googleapis.com/v1beta（模型名会拼进 URL）。':
    'Google URL, usually https://generativelanguage.googleapis.com/v1beta (the model name is added to the URL).',
  '在 aistudio.google.com 申请，形如 AIza...': 'Create one at aistudio.google.com; it looks like AIza...',
  // 弹窗医学模式开关的 title（与设置页「医学专业模式：…」不是同一条文案）
  '优先使用已审核的医学术语；保留剂量、统计结果和临床结论':
    'Prefer reviewed medical terminology; preserve doses, statistics and clinical conclusions',

  // ---- 接口 / 模型列表 / 测试连接错误 ----
  // describeError 会把服务商原文用全角括号接在固定消息后面；模式只翻固定部分，括号里的技术细节保持原样。
  '未填写 API 地址': 'No API URL entered',
  '还没有配置 API Key': 'No API key configured',
  '还没有填写 API Key': 'Enter an API key first',
  '还没有配置模型名': 'No model name configured',
  '接口返回的不是合法 JSON': 'The API did not return valid JSON',
  '翻译失败': 'Translation failed',
  'API Key 无效或没有权限': 'Invalid API key or no permission',
  '接口地址或模型名不存在': 'API URL or model name not found',
  '账户余额不足': 'Insufficient account balance',
  '触发限流，请降低并发或稍后重试': 'Rate limited; lower concurrency or try again later',
  '服务端错误': 'Server error',
  'Anthropic 服务过载，请稍后重试': 'Anthropic is overloaded; try again later',
  '当前网络所在地区不被 Gemini 支持 —— 请使用代理或换用其它引擎':
    'Gemini is not available in your region — use a proxy or another engine',
  '内容被 Gemini 的安全策略拦截': 'Content blocked by Gemini’s safety policy',
  '输出被截断（达到 maxOutputTokens），请调小单批长度':
    'Output was truncated (maxOutputTokens reached); shorten the batch',
  '这个接口不提供模型列表，请直接手填模型名': 'This API does not provide a model list; type the model name manually',
  '这个接口不提供模型列表，请直接手填模型名。': 'This API does not provide a model list; type the model name manually.',
  '模型列表不是合法 JSON': 'The model list is not valid JSON',
  '模型没有输出译文': 'The model returned no translation',
  '模型没有按 JSON 数组返回': 'The model did not return a JSON array',
  '测试连接仅限扩展设置页': 'Connection tests are only available from the extension settings page',
  '此操作仅限扩展设置页': 'This action is only available from the extension settings page',
  '此操作仅限扩展页面': 'This action is only available from extension pages',
  '接口凭据已变化，请重新翻译。': 'The API credentials changed; translate again.',
  '翻译配置已变化，请重新翻译。': 'Translation settings changed; translate again.',
  '还没有配置 API Key，请先打开「设置」填写。': 'No API key is configured. Open Settings and enter one first.',
  '暂时无法读取字幕翻译额度，请稍后重试。': 'Could not read the subtitle translation budget; try again later.',
  '暂时无法读取本页翻译额度，请稍后重试。': 'Could not read this page’s translation budget; try again later.',
  '请求超过截止时间，已停止重试': 'The request exceeded its deadline; retries stopped',
  // 后台按段返回的失败原因，会经 describeError 作为弹窗的「失败原因」详情显示
  '行内格式输入不完整，已保留原文': 'Inline formatting input is incomplete; the original was kept',
  '本地隐私保护无法为这段文字生成占位符，已跳过':
    'Local privacy protection could not create placeholders for this text; skipped',
  '模型返回无法解析': 'The model response could not be parsed',
  '其中一部分译文失败，稍后重试': 'Some translations failed; try again later',
  '本地隐私保护无法还原这段译文，已跳过':
    'Local privacy protection could not restore this translation; skipped',
  '模型返回空译文，已保留原文': 'The model returned an empty translation; the original was kept',
  '模型返回内容异常偏长，已保留原文': 'The model returned unusually long content; the original was kept',
  '模型返回的行内格式不完整，已保留原文':
    'The model returned incomplete inline formatting; the original was kept',
  '模型返回的译文里混进了 JSON 格式，已丢弃':
    'The model’s translation contained JSON formatting and was discarded',
  '模型返回的目标语言不符，已保留原文': 'The model returned the wrong target language; the original was kept',
  // 后台预算 / 限流提示（英文模式下面板里显示为英文）
  '本页翻译请求已达本页上限，已暂停自动翻译':
    'This page has reached its translation request limit; automatic translation is paused.',
  '当前网页翻译请求已达上限，已暂停自动翻译':
    'This page has reached its translation request limit; automatic translation is paused.',
  '当前标签页翻译请求已达上限，已暂停自动翻译':
    'This tab has reached its translation request limit; automatic translation is paused.',
  '字幕翻译请求已达本页上限，已暂停自动翻译':
    'Subtitle translation requests have reached this page’s limit; automatic translation is paused.',
  '字幕翻译已达本页上限，本页已暂停自动翻译（换视频或刷新后恢复）':
    'Subtitle translation has reached this page’s limit; automatic translation is paused for this page (switch videos or reload to resume).'
};
const TEXT_ORIG = new WeakMap();
const ATTR_ORIG = new WeakMap();
const SELF = new WeakSet();
let current = 'zh';
let observer = null;
let applying = false;
const ATTRS = ['placeholder', 'title', 'aria-label'];

// describeError() 会在固定错误消息后用全角括号接服务商原文。
// 只有下面这些已知错误消息才走通用「消息（详情）」规则；其它带括号的界面文案不动，
// 避免把「第 2 页（共 10 页）」这类文案部分翻译成中英混合。
const ERROR_DETAIL_HEADS = new Set([
  '未填写 API 地址',
  '还没有配置 API Key',
  '还没有填写 API Key',
  '还没有配置模型名',
  '接口返回的不是合法 JSON',
  '翻译失败',
  'API Key 无效或没有权限',
  '接口地址或模型名不存在',
  '账户余额不足',
  '触发限流，请降低并发或稍后重试',
  '服务端错误',
  'Anthropic 服务过载，请稍后重试',
  '当前网络所在地区不被 Gemini 支持 —— 请使用代理或换用其它引擎',
  '内容被 Gemini 的安全策略拦截',
  '模型列表不是合法 JSON',
  '模型没有输出译文',
  '模型没有按 JSON 数组返回',
  '这个接口不提供模型列表，请直接手填模型名',
  '行内格式输入不完整，已保留原文',
  '本地隐私保护无法为这段文字生成占位符，已跳过',
  '模型返回无法解析',
  '其中一部分译文失败，稍后重试',
  '本地隐私保护无法还原这段译文，已跳过',
  '模型返回空译文，已保留原文',
  '模型返回内容异常偏长，已保留原文',
  '模型返回的行内格式不完整，已保留原文',
  '模型返回的译文里混进了 JSON 格式，已丢弃',
  '模型返回的目标语言不符，已保留原文',
  '本页翻译请求已达本页上限，已暂停自动翻译',
  '当前网页翻译请求已达上限，已暂停自动翻译',
  '当前标签页翻译请求已达上限，已暂停自动翻译',
  '字幕翻译请求已达本页上限，已暂停自动翻译',
  '暂时无法读取字幕翻译额度，请稍后重试。',
  '暂时无法读取本页翻译额度，请稍后重试。',
  '请求超过截止时间，已停止重试',
  '测试连接仅限扩展设置页',
  '此操作仅限扩展设置页',
  '此操作仅限扩展页面'
]);

// 服务商原文里的脱敏标记是产品自己加的，跟着界面语言走；其它技术细节原样保留。
function cleanErrorDetail(text) {
  return String(text).replace(/\[密钥已隐藏\]/g, '[key hidden]').replace(/\[已隐藏\]/g, '[hidden]');
}

// 动态状态文案（带数字 / 时间 / 错误原文），用正则替换；匹配不到就保持中文
const PATTERNS = [
  [/^已保存（(.+)）$/, 'Saved ($1)'],
  [/^已保存，但还没有填 API Key，翻译会失败。$/, 'Saved, but no API key yet; translation will fail.'],
  [/^已放弃未保存的更改$/, 'Discarded unsaved changes'],
  [/^无法读取扩展配置：后台没有响应（已尝试 (\d+) 次），请刷新页面重试$/, 'Could not read extension settings: the background did not respond ($1 attempts). Reload the page and try again.'],
  [/^后台没有响应（等待超过 (\d+) 秒）$/, 'No response from the background (waited over $1 s)'],
  [/^保存没有得到后台确认（等待超过 (\d+) 秒），设置可能没有保存；请刷新页面确认后再试$/, 'Save was not confirmed by the background within $1 s; settings may not have been saved. Reload the page to check, then try again.'],
  [/^只认出 (\d+) 项配置，可能不是凛狐的配置文件$/, 'Only $1 setting(s) were recognized; this may not be a Rimefox settings file'],
  [/^有 (\d+) 处未保存的更改$/, '$1 unsaved change(s)'],
  [/^已填入默认值，点「保存」后生效$/, 'Defaults filled in; click Save to apply'],
  [/^已删除 (\d+) 条（点「保存」后生效）$/, 'Deleted $1 term(s); click Save to apply'],
  [/^已导入 (\d+) 条（新增 (\d+) 条，点「保存」后生效）$/, 'Imported $1 term(s) ($2 new); click Save to apply'],
  [/^已导入示例 (\d+) 条（分类已分好，再点一次「导入示例」可收起）$/, 'Imported $1 sample term(s); click Import sample again to remove'],
  [/^已收起示例（回到导入前，点「保存」后生效）$/, 'Sample removed (back to before import); click Save to apply'],
  [/^已清空（点「保存」后生效）$/, 'Cleared; click Save to apply'],
  [/^已导出 (\d+) 条（含分类）。$/, 'Exported $1 term(s) with categories.'],
  [/^已导出 (\d+) 条（含分类与术语说明）。$/, 'Exported $1 term(s) with categories and notes.'],
  [/^(\d+) \/ 500 · 术语说明不能超过 500 个字符；输入内容未被截断。$/, '$1 / 500 · Term notes cannot exceed 500 characters. Your input has not been truncated.'],
  [/^第 (\d+) 条术语说明超过 500 个字符；请缩短后重试，输入内容未被截断。$/, 'Term note $1 exceeds 500 characters. Shorten it and retry; your input has not been truncated.'],
  [/^第 (\d+) 条术语说明必须是文本。$/, 'Term note $1 must be text.'],
  [/^这个 CSV 里没有可用的原文 \/ 译法两列（第三列分类可选）。$/, 'No source/target columns found in this CSV (category is optional).'],
  [/^读取失败：([\s\S]+)$/, (m, why) => 'Read failed: ' + translateText(why)],
  [/^正在编辑「(.+)」$/, 'Editing “$1”'],
  [/^已删除「(.+)」（点「保存」后生效）$/, 'Deleted “$1” (click Save to apply)'],
  // 同时删掉了整页和输入框在用的自定义语言：两个后缀会一起出现，必须先于单后缀模式匹配
  [/^已删除「(.+)」；目标语言已回到(.+)；输入框目标语言已回到跟随页面语言（点「保存」后生效）$/,
    (m, name, label) => 'Deleted “' + name + '”; target language reset to ' + translateText(label) + ' and input target reset to follow page language (click Save to apply)'],
  [/^已删除「(.+)」；目标语言已回到(.+)（点「保存」后生效）$/,
    (m, name, label) => 'Deleted “' + name + '”; target language reset to ' + translateText(label) + ' (click Save to apply)'],
  [/^已删除「(.+)」；输入框目标语言已回到跟随页面语言（点「保存」后生效）$/, 'Deleted “$1”; input target reset to follow page language (click Save to apply)'],
  [/^正在生成诊断信息…$/, 'Generating diagnostics…'],
  [/^正在翻译…$/, 'Translating…'],
  [/^正在还原…$/, 'Restoring…'],
  [/^翻译中…$/, 'Translating…'],
  [/^缓存已清空，下次翻译会重新请求。$/, 'Cache cleared; the next translation will request again.'],
  [/^切换失败：([\s\S]+)$/, (m, why) => 'Switch failed: ' + translateText(why)],
  [/^操作失败：([\s\S]+)$/, (m, why) => 'Operation failed: ' + translateText(why)],
  [/^诊断失败：([\s\S]+)$/, (m, why) => 'Diagnostics failed: ' + translateText(why)],
  [/^已翻译$/, 'Translated'],
  [/^未翻译$/, 'Not translated'],
  [/^专业翻译有 (\d+) 段需要核对；请对照原文确认数值与结论。$/, '$1 professional translation segment(s) need review. Check numbers and conclusions against the original.'],
  [/^译文有 (\d+) 段需要核对；请对照原文确认链接、引用与语义。$/, '$1 translated segment(s) need review. Check links, citations and meaning against the original.'],
  [/^保留原文 (\d+)$/, '$1 kept original'],
  [/^输出异常 (\d+)$/, '$1 output error(s)'],
  [/^安全调整 (\d+)$/, '$1 safely adjusted'],
  [/^有 (\d+) 段因格式或结构问题保留原文。$/, '$1 paragraph(s) kept original because formatting or structure could not be verified.'],
  [/^有 (\d+) 段模型输出异常(?:（(目标语言不符|返回空译文|内容异常偏长)）)?，已保留原文。$/, (m, n, why) => {
    const detail = why === '目标语言不符' ? ' (wrong target language)' : why === '返回空译文' ? ' (empty output)' : why === '内容异常偏长' ? ' (unusually long output)' : '';
    return n + ' paragraph(s) kept original due to unusable model output' + detail + '.';
  }],

  [/^不是合法的 JSON：(.+)$/, 'Not valid JSON: $1'],
  [/^格式正确，共 (\d+) 条规则$/, 'Looks good: $1 rule(s)'],
  [/^会应用到译文：(.+)$/, 'Will apply to translations: $1'],
  [/^第 (\d+) 条规则的 (\w+) 必须是数组$/, 'Rule $1: $2 must be an array'],
  [/^第 (\d+) 条规则的 (\w+) 里有不合法的项：(.+)$/, 'Rule $1: invalid item in $2: $3'],
  [/^第 (\d+) 条规则不是对象$/, 'Rule $1 is not an object'],
  [/^第 (\d+) 条规则的网址写法不对：(.+)$/, 'Rule $1: invalid URL pattern: $2'],
  [/^第 (\d+) 条规则没有可用的 matches$/, 'Rule $1 has no usable matches'],
  [/^第 (\d+) 条规则的 translateComponents 必须是布尔值$/, 'Rule $1: translateComponents must be a boolean'],
  [/^第 (\d+) 条规则的 mode 只能是 dual \/ translation$/, 'Rule $1: mode must be dual / translation'],
  [/^第 (\d+) 条规则的 theme 取值不认识$/, 'Rule $1: unknown theme'],
  [/^第 (\d+) 条规则的选择器写错了：(.+)$/, 'Rule $1: invalid selector: $2'],
  [/^最多 (\d+) 条规则，多出的已忽略$/, 'At most $1 rules; the rest were ignored'],
  [/^超过 (\d+) 字$/, 'Longer than $1 characters'],
  [/^「(.+)」不是「属性: 值」的写法$/, '“$1” is not in “property: value” form'],
  [/^「(.+)」不是合法的属性名$/, '“$1” is not a valid property name'],
  [/^最多 (\d+) 条声明$/, 'At most $1 declarations'],
  [/^已获取 (\d+) 个模型。点「选择」挑一个，或直接手填；别忘了保存。$/, 'Loaded $1 models. Click Select to pick one, or type it in; remember to save.'],
  [/^已获取 (\d+) 个模型，但「(.+)」不在列表里，请确认拼写或点「选择」挑一个。$/,
    'Loaded $1 models, but “$2” is not in the list; check the spelling or click Select to pick one.'],
  [/^浏览器快捷键：未设置。(.+) 可能已被其它扩展占用，点右边按钮给「翻译 \/ 还原当前页面」设一个键。$/,
    'Browser shortcut: not set. $1 may be taken by another extension; use the button on the right to assign a key to “Translate / restore current page”.'],
  [/^浏览器快捷键：(.+)$/, 'Browser shortcut: $1'],
  [/^本次会话：(\d+) 条 · (.+?)（上限 (\d+) 条 \/ (.+?)）　磁盘：(\d+) 条 · (.+?)（上限 (.+?)）　命中率：(\d+)%（(\d+) \/ (\d+)）$/,
    'This session: $1 entries · $2 (limit $3 entries / $4)　Disk: $5 entries · $6 (limit $7)　Hit rate: $8% ($9 / $10)'],
  [/^本次会话：(\d+) 条 · (.+?)（上限 (\d+) 条 \/ (.+?)）　磁盘：(\d+) 条 · (.+?)（上限 (.+?)）　命中率：—$/,
    'This session: $1 entries · $2 (limit $3 entries / $4)　Disk: $5 entries · $6 (limit $7)　Hit rate: —'],

  // 弹窗动态状态：带数字 / 快捷键 / 页面地址的句子
  [/^未开启。按 (.+) 可直接翻译。$/, 'Off. Press $1 to translate the page.'],
  [/^未开启。浏览器快捷键没有设置成功（(.+) 可能被其它扩展占用），可在「设置」里重新设置。$/,
    'Off. The browser shortcut could not be assigned ($1 is probably taken by another extension); set it in Settings.'],
  [/^翻译中… 已译 (\d+) \/ (\S+) 段（(\d+)%）$/, 'Translating… $1 / $2 paragraphs ($3%)'],
  [/^翻译中… 已译 (\d+) \/ (\S+) 段$/, 'Translating… $1 / $2 paragraphs'],
  [/^已译 (\d+) 段$/, '$1 paragraphs translated'],
  [/^与原文相同 (\d+) 段$/, '$1 identical to source'],
  [/^失败 (\d+) 段$/, '$1 failed'],
  [/^跳过 (\d+)$/, '$1 skipped'],
  [/^失败 (\d+)$/, '$1 failed'],
  [/^共 (\d+) 段$/, '$1 total'],
  // $2 是 Chrome / Edge 的「允许访问文件网址 / URL」界面标签，英文模式下按词典翻。
  [/^打开 (.+) → 本扩展的「详细信息」→ 开启「(.+)」，然后按 (.+) 刷新这个页面。$/,
    (m, page, label, key) => 'Open ' + page + ' → this extension’s Details → enable “' + translateText(label) + '”, then press ' + key + ' to reload this page.'],
  [/^浏览器内置页、扩展商店页无法翻译。如果这是本地文件，请打开 (.+) → 本扩展的「详细信息」→ 开启「(.+)」，然后按 (.+) 刷新。$/,
    (m, page, label, key) => 'Built-in browser pages and the extension store can’t be translated. If this is a local file, open ' + page + ' → this extension’s Details → enable “' + translateText(label) + '”, then press ' + key + ' to reload.'],
  [/^自动补注入失败。请在网页上按 (.+) 刷新后重新打开本面板；仍然失败请按 (.+) 打开控制台看红色报错。$/,
    'Auto re-injection failed. Press $1 on the page, then reopen this panel; if it still fails, press $2 to open the console and look for red errors.'],
  [/^粘贴 \/ 输入要翻译的文字…（(.+) 翻译）$/, 'Paste or type text… ($1 to translate)'],
  [/^翻译失败：([\s\S]+)$/, (m, why) => 'Translation failed: ' + translateText(why)],
  [/^翻译单元 (\d+) 个 · 被跳过 (\d+) 个$/, '$1 translation unit(s) · $2 skipped'],
  [/^其中：文本过短 (\d+) 个 · 判定为目标语言 (\d+) 个$/, 'Of which: $1 too short · $2 detected as target language'],
  [/^复制失败：在网页上按 (.+) 打开控制台，把左上角的「top」切换成本扩展，再执行 copy\(JSON\.stringify\(__DT_LAST_DIAG\)\) 然后粘贴给我。$/,
    'Copy failed: open the console with $1, switch the “top” context to this extension, run copy(JSON.stringify(__DT_LAST_DIAG)), and paste it here.'],
  // —— 文档阅读器 ——
  [/^支持 EPUB \/ PDF（最大 (\d+) MB）、TXT \/ Markdown \/ LOG（最大 16 MB）。文档只保存在本机。$/,
    'Supports EPUB / PDF (up to $1 MB) and TXT / Markdown / LOG (up to 16 MB). Documents stay on this device.'],
  [/^字体文件超过 (\d+) MB，未上传。$/, 'The font file is larger than $1 MB and was not uploaded.'],
  [/^无法读取这个字体文件：(.*)$/, (m, why) => 'Could not read this font file: ' + translateText(why)],
  [/^上次读到 第 (\d+) 节 · (\d+)%$/, 'Last read: section $1 · $2%'],
  [/^上次读到 (.+) 节 · (\d+)%$/, 'Last read: $1 · $2%'],
  [/^删除《([\s\S]*)》及其全部译文？$/, 'Delete “$1” and all of its translations?'],
  [/^本地已用约 (.+) \/ 书库上限 (.+)$/, 'About $1 used on this device / library limit $2'],
  [/^文件超过 (\d+) MB 上限，可在设置里调高。$/, 'The file is over the $1 MB limit. You can raise it in reading settings.'],
  [/^已达到书库容量上限 (.+)，请在阅读设置中调高上限，或删除不需要的文档。$/,
    'The library has reached its $1 limit. Raise the limit in reading settings or delete documents you no longer need.'],
  [/^找到 (\d+) 处「([\s\S]*)」$/, 'Found $1 match(es) for “$2”'],
  [/^没有找到「([\s\S]*)」。$/, 'No matches for “$1”.'],
  [/^第 (\d+) \/ (\d+) 页$/, 'Page $1 / $2'],
  [/^第 (\d+)(?: \/ (\d+))? 页 · (.+)$/, (m, page, total, note) => 'Page ' + page + (total ? ' / ' + total : '') + ' · ' + translateText(note)],
  [/^页面较大，已降低预览分辨率$/, 'Large page, preview resolution reduced'],
  [/^OCR 识别文字，可能有误$/, 'OCR text, may contain errors'],
  [/^复杂版式，文本顺序可能不准确$/, 'Complex layout, text order may be inaccurate'],
  [/^第 (\d+) 页$/, 'Page $1'],
  [/^PDF · (\d+) 页$/, 'PDF · $1 pages'],
  [/^PDF 翻译中 (\d+)\/(\d+)$/, 'Translating PDF $1/$2'],
  [/^PDF 翻译失败：([\s\S]*)$/, (m, why) => 'PDF translation failed: ' + translateText(why)],
  [/^PDF 已翻译 (\d+) 段。$/, 'Translated $1 PDF paragraph(s).'],
  [/^翻译失败：([\s\S]*)$/, (m, why) => 'Translation failed: ' + translateText(why)],
  [/^切换目标语言失败：([\s\S]*)$/, (m, why) => 'Could not change the target language: ' + translateText(why)],
  [/^已准备 (\d+) 段；滚动到哪，翻到哪。$/, '$1 paragraph(s) ready; translation follows as you scroll.'],
  [/^已翻译 (\d+) 段。$/, 'Translated $1 paragraph(s).'],
  [/^(.+)模式。$/, (m, mode) => { const name = translateText(mode); return name === mode ? m : name + ' mode.'; }],
  [/^正在翻译当前 (\d+) 页…$/, 'Translating the current $1 page(s)…'],
  [/^本章约 (\d+) 段 \/ (\d+) 字，会分批发送翻译请求。继续？$/,
    'This chapter has about $1 paragraphs / $2 characters and will be sent for translation in batches. Continue?'],
  [/^查看本页完整译文（含未放入版式的 (\d+) 处）$/, 'Show the full translation of this page (including $1 not placed in the layout)'],
  [/^(无法定位或与其他文字重叠|背景不是纯色|译文放不下) (\d+) 处$/, (m, why, n) => ({
    无法定位或与其他文字重叠: 'cannot be located or overlaps other text', 背景不是纯色: 'background is not a solid colour', 译文放不下: 'translation does not fit'
  })[why] + ': ' + n],
  [/^版式预览：已替换 (\d+) 处(?:，(\d+) 处保留原文（(.+?)）)?(?:，(\d+) 处尚未翻译)?。只覆盖纯色背景上的文字，复杂背景、表格和公式保留原样；字体、颜色可能与原页不同，请核对原页。$/,
    (m, placed, kept, reasons, pending) => 'Layout preview: ' + placed + ' replaced'
      + (kept ? '; ' + kept + ' kept in the original (' + reasons.split('、').map((part) => translateText(part)).join('; ') + ')' : '')
      + (pending ? '; ' + pending + ' not yet translated' : '')
      + '. Only text on solid backgrounds is covered; complex backgrounds, tables and formulas stay as they are. Fonts and colours may differ from the original page, so check it.'],

  // ---- 设置页：模型列表、快捷键录制、导入导出与明文 HTTP 确认 ----
  [/^获取模型列表失败：([\s\S]+)。可以直接手填模型名。$/,
    (m, why) => 'Could not fetch models: ' + translateText(why).replace(/[.。]\s*$/, '') + '. You can type the model name manually.'],
  [/^已切回「([\s\S]+?)」，模型沿用上次保存的「([\s\S]+?)」。$/,
    (m, provider, model) => 'Switched back to “' + translateText(provider) + '”; keeping the last saved model “' + model + '”.'],
  [/^已套用「([\s\S]+?)」的地址，模型请点「获取模型列表」后选一个。$/,
    (m, provider) => 'Applied the URL for “' + translateText(provider) + '”; click Fetch models to choose one.'],
  [/^协议已切换为「([\s\S]+?)」，地址和模型请确认后保存。$/,
    (m, label) => 'Protocol switched to “' + translateText(label) + '”; check the URL and model, then save.'],
  [/^服务商「([\s\S]+?)」使用明文 HTTP，API Key 会在网络上明文传输。仍要保存吗？$/,
    'Provider “$1” uses plain HTTP; your API key would be sent unencrypted. Save anyway?'],
  [/^导入的配置里服务商「([\s\S]+?)」使用明文 HTTP，API Key 会在网络上明文传输。仍要导入吗？$/,
    'Provider “$1” in the imported settings uses plain HTTP; your API key would be sent unencrypted. Import anyway?'],
  [/^现在按下组合键（必须包含 (.+?)，Esc 取消）$/,
    (m, mods) => 'Press the shortcut now (must include ' + translateText(mods) + '; Esc to cancel)'],
  [/^必须包含 (.+?)，否则会和页面本身的按键冲突。再试一次。$/,
    (m, mods) => 'Include ' + translateText(mods) + ', or it will conflict with the page’s own shortcuts. Try again.'],
  [/^已录制：(.+?)（别忘了点下面的「保存」）$/, 'Recorded: $1 (remember to click Save below)'],
  [/^自定义 (\d+)$/, 'Custom $1'],
  [/^恢复失败：([\s\S]+)$/, (m, why) => 'Restore failed: ' + translateText(why)],
  [/^导出失败：([\s\S]+)$/, (m, why) => 'Export failed: ' + translateText(why)],
  [/^导入失败：([\s\S]+)$/, (m, why) => 'Import failed: ' + translateText(why)],
  [/^已导入 (\d+) 项设置(?:；目标语言不可用，已回到([^；]+?)(?=[；]|（|$))?(?:；(\d+) 个自定义语言因重名或数量上限未导入)?(?:；(\d+) 项取值不合法已忽略（([^）]+)）)?(（文件里没有 API Key，请手动填）)?(?:；([^；]+?) 的接口地址已改变，原 Key 已清除，请重新填写)?$/,
    (m, total, target, dropped, rejected, rejectedNames, noKey, cleared) => {
      let out = 'Imported ' + total + ' setting(s)';
      if (target) out += '; target language unavailable, reset to ' + translateText(target);
      if (dropped) out += '; ' + dropped + ' custom language(s) not imported because of duplicate names or the limit';
      if (rejected) out += '; ' + rejected + ' invalid value(s) ignored (' + rejectedNames.replace(/、/g, ', ') + ')';
      if (noKey) out += ' (the file has no API key; enter one manually)';
      if (cleared) out += '; the API URL changed for ' + cleared.replace(/、/g, ', ') + ', so the old key was cleared; enter it again';
      return out;
    }],

  // ---- 接口错误：固定消息 + 服务商详情（详情保持原文） ----
  [/^请求超时（(.+)）$/, 'Request timed out ($1)'],
  [/^获取模型列表超时（(.+)）$/, 'Fetching the model list timed out ($1)'],
  [/^网络请求失败：([\s\S]+)$/, (m, why) => 'Network request failed: ' + translateText(why)],
  [/^接口返回 (\d+)（([\s\S]+)）$/, 'API returned $1 ($2)'],
  [/^接口返回 (\d+)$/, 'API returned $1'],
  [/^模型没有输出译文（finish_reason=([^，）]*)，content 0 字(?:，思考内容 (\d+) 字)?）(?:（([\s\S]+)）)?$/,
    (m, reason, reasoningChars, detail) => 'The model returned no translation (finish_reason=' + (reason === '未知' ? 'unknown' : reason) + ', 0 characters of content' +
      (reasoningChars ? ', ' + reasoningChars + ' characters of reasoning' : '') + ')' + (detail ? ' (' + cleanErrorDetail(detail) + ')' : '')],
  [/^模型没有按 JSON 数组返回（finish_reason=([^，）]*)，content (\d+) 字）(?:（([\s\S]+)）)?$/,
    (m, reason, chars, detail) => 'The model did not return a JSON array (finish_reason=' + (reason === '未知' ? 'unknown' : reason) + ', ' + chars +
      ' characters of content)' + (detail ? ' (' + cleanErrorDetail(detail) + ')' : '')],
  [/^内容被 Gemini 的安全策略拦截（([\s\S]+)）$/, 'Content blocked by Gemini’s safety policy ($1)'],
  // 服务商在固定错误后追加 「：原文」；原文本身可能是英文，保持原样，只翻固定消息。
  [/^(API Key 无效或没有权限|接口地址或模型名不存在|账户余额不足|触发限流，请降低并发或稍后重试|服务端错误|接口返回 \d+)：([\s\S]+)$/,
    (m, head, rest) => {
      const translated = translateText(head);
      if (translated === head) return m;
      const split = /^([\s\S]*?)（([\s\S]+)）$/.exec(rest);
      return translated + ': ' + (split ? split[1] + ' (' + cleanErrorDetail(split[2]) + ')' : cleanErrorDetail(rest));
    }],
  // 后台限流 / 自动重试暂停（约 N 秒，N 可变；没有秒数时也识别）
  [/^接口限流，已暂停自动重试，请稍后再试(?:（约\s*(\d+(?:\.\d+)?)\s*秒）)?$/,
    (m, seconds) => 'Rate limited by the API. Automatic retries are paused; try again later' +
      (seconds ? ' (about ' + seconds + ' seconds)' : '') + '.'],
  // 两层网页 / 标签页额度提示（带恢复时间）
  [/^当前网页翻译请求已达上限，已暂停自动翻译（约\s*(\d+)\s*(秒|分钟)后自动继续，切换网页可立即翻译）$/,
    (m, n, unit) => 'This page has reached its translation request limit; automatic translation is paused (resumes in about ' + n + (unit === '分钟' ? (n === '1' ? ' minute' : ' minutes') : (n === '1' ? ' second' : ' seconds')) + ', or switch to another page to translate immediately).'],
  [/^当前标签页翻译请求已达上限，已暂停自动翻译（约\s*(\d+)\s*(秒|分钟)后自动继续）$/,
    (m, n, unit) => 'This tab has reached its translation request limit; automatic translation is paused (resumes in about ' + n + (unit === '分钟' ? (n === '1' ? ' minute' : ' minutes') : (n === '1' ? ' second' : ' seconds')) + ').'],
  [/^未知指令：([\s\S]+)$/, 'Unknown command: $1'],
  // describeError() 把服务商原文放在消息后的全角括号里：只翻 ERROR_DETAIL_HEADS 里的固定错误消息，
  // 括号里的技术细节保持原样；必须放在所有「消息（…）」专用模式之后。
  [/^(.+?)（([\s\S]+)）$/, (m, head, detail) => {
    if (!ERROR_DETAIL_HEADS.has(head)) return m;
    const translated = translateText(head);
    return translated === head ? m : translated + ' (' + cleanErrorDetail(detail) + ')';
  }]
];

export function translateText(text) {
  const value = String(text == null ? '' : text);
  const key = value.trim();
  if (!key) return value;
  let hit = EN[key];
  if (!hit) {
    for (let i = 0; i < PATTERNS.length; i += 1) {
      const pair = PATTERNS[i];
      if (pair[0].test(key)) {
        hit = key.replace(pair[0], pair[1]);
        break;
      }
    }
  }
  // 校验结果常是几条错误用「；」连起来：逐条翻，能翻的才换
  if (!hit && key.indexOf('；') > 0) {
    const parts = key.split('；');
    const done = parts.map((part) => translateText(part).trim());
    if (done.some((part, i) => part !== parts[i].trim())) hit = done.join('; ');
  }
  if (!hit) return value;
  const lead = /^\s*/.exec(value)[0];
  const trail = /\s*$/.exec(value)[0];
  return lead + hit + trail;
}

// 动态文案：按当前界面语言输出（translateText 只负责中文→英文，不判断当前语言）
export function t(text) {
  const value = String(text == null ? '' : text);
  return current === 'en' ? translateText(value) : value;
}

function translateNode(node) {
  if (!TEXT_ORIG.has(node)) TEXT_ORIG.set(node, node.nodeValue);
  const orig = TEXT_ORIG.get(node);
  const next = current === 'en' ? translateText(orig) : orig;
  if (next !== node.nodeValue) {
    SELF.add(node);
    node.nodeValue = next;
  }
}

function translateAttrs(el) {
  if (!ATTR_ORIG.has(el)) ATTR_ORIG.set(el, {});
  const map = ATTR_ORIG.get(el);
  ATTRS.forEach((name) => {
    if (!el.hasAttribute(name)) return;
    if (!(name in map)) map[name] = el.getAttribute(name);
    const orig = map[name];
    el.setAttribute(name, current === 'en' ? translateText(orig) : orig);
  });
}

// 在 data-i18n-skip 区域里、又不在该区域内的 data-i18n 界面岛里：不翻。
function skipped(node) {
  const el = node && (node.nodeType === 1 ? node : node.parentElement);
  if (!el || !el.closest) return false;
  const skip = el.closest('[data-i18n-skip]');
  if (!skip) return false;
  const island = el.closest('[data-i18n]');
  return !(island && skip.contains(island));
}

// 跳过区域里只翻 data-i18n 界面岛。
function walkIslands(el) {
  const islands = el.querySelectorAll ? el.querySelectorAll('[data-i18n]') : [];
  for (let i = 0; i < islands.length; i += 1) if (!skipped(islands[i])) walk(islands[i]);
}

function walk(node) {
  if (!node) return;
  if (node.nodeType === 3) {
    translateNode(node);
    return;
  }
  if (node.nodeType === 1) {
    const tag = node.tagName;
    // 用户自定义语言名称 / 说明、书的正文与目录是数据，不能被界面语言词典改写。
    // 跳过区域连同自身属性都不翻（属性里可能是用户数据，如自定义语言代码），只翻其中的界面岛。
    if (node.hasAttribute && node.hasAttribute('data-i18n-skip')) { walkIslands(node); return; }
    if (tag === 'SCRIPT' || tag === 'STYLE') return;
    // TEXTAREA 的内容不能翻，但 placeholder 是界面文案，要翻
    translateAttrs(node);
    if (tag === 'TEXTAREA') return;
  } else if (node.nodeType !== 9 && node.nodeType !== 11) {
    return;
  }
  for (let child = node.firstChild; child; child = child.nextSibling) walk(child);
}

function startObserver(root) {
  if (typeof MutationObserver === 'undefined') return;
  observer = new MutationObserver(function (mutations) {
    if (applying || current !== 'en') return;
    applying = true;
    mutations.forEach(function (mutation) {
      if (mutation.type === 'characterData') {
        const node = mutation.target;
        if (skipped(node)) return;
        if (SELF.has(node)) {
          SELF.delete(node);
          return;
        }
        const value = node.nodeValue;
        const translated = translateText(value);
        if (translated !== value) {
          TEXT_ORIG.set(node, value);
          SELF.add(node);
          node.nodeValue = translated;
        } else if (!TEXT_ORIG.has(node)) {
          TEXT_ORIG.set(node, value);
        }
        return;
      }
      mutation.addedNodes.forEach(function (node) {
        if (!skipped(node)) walk(node);
        else if (node.nodeType === 1) walkIslands(node);
      });
    });
    applying = false;
  });
  observer.observe(root, { subtree: true, childList: true, characterData: true });
}

// 切换界面语言；root 传 document 即可。切回中文时从缓存的原文恢复。
// 没有 document（比如 Node 单测）时只切语言状态，不碰 DOM。
export function applyI18n(root, lang) {
  current = lang === 'en' ? 'en' : 'zh';
  if (observer) {
    observer.disconnect();
    observer = null;
  }
  const scope = root || (typeof document !== 'undefined' ? document : null);
  applying = true;
  walk(scope);
  applying = false;
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = current === 'en' ? 'en' : 'zh-CN';
  }
  // 动态渲染（术语表分组、导入结果）之后让调用方再刷一次
  if (typeof window !== 'undefined') {
    window.__rimefoxI18nRefresh = function () {
      walk(root || document);
    };
  }
  if (current === 'en') startObserver(scope);
}
