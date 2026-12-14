import { canFetchModels } from '../lib/provider-endpoint.js';
import {
  DEFAULTS,
  getConfig,
  configFormPatch,
  configPatchSince,
  saveConfig,
  THEMES,
  languageOptions,
  normalizeCustomLanguages,
  customLanguageError,
  makeCustomLanguageId,
  mergeCustomLanguageLists,
  normalizeIntensity,
  IS_MAC,
  hotkeyLabel,
  browserShortcut,
  openShortcutsPage,
  IMPORT_APP,
  IMPORT_SCHEMA,
  pickImportedConfig,
  mergeCustomProviderLists,
  clearImportedProviderKeys,
  localIso,
  activeConfig,
  slotFor,
  mergeConfig,
  isInsecureRemoteEndpoint
} from '../lib/config.js';
import { listModels, engineList } from '../lib/provider.js';
import { providerById } from '../lib/providers.js';
import { $, fillSelect, setResult } from './ui.js';
import { applyI18n, t } from '../lib/i18n.js';
import { applyUiTheme, applyUiAppearance, switchThemeAnimated, rememberSaved, watchConfig, runWhenIdle } from '../lib/ui-appearance.js';
import { normalizeHosts } from '../lib/site-rules.js';
import {
  createAccentPicker,
  updateTypoPreview,
  enhanceTypoSelect,
  bindPreviewScheme,
  renderBuiltinRules,
  parseSiteRulesText,
  showSiteRulesResult,
  showCustomCssResult
} from './appearance-ui.js';
import { ensureGlassFilter } from '../lib/liquid-glass/material.js';
import { mountGlassNav } from '../lib/liquid-glass/nav.js';
import { bindSettingsSearch } from './search.js';
import { createModelPicker } from './model-picker.js';
import {
  NEW_CUSTOM_ID,
  SEP_ID,
  isCustomProvider,
  fillProviderSelect,
  updateProviderNameUI,
  createCustomProvider,
  updateKeyLink,
  stashCurrentProvider,
  providerSlot,
  renderProviderPills
} from './provider-list.js';
import { createGlossaryEditor } from './glossary.js';
import { createOcrSettings } from './ocr.js';
import { createPageDiagnostics } from './diagnose.js';
import { mergeGlossaryEntries } from '../lib/glossary.js';

// 思考模式的三种取值（与 lib/config.js 的 DEFAULTS.thinkingMode 对应）
const THINKING_MODES = [
  { value: 'auto', label: '自动（不发额外参数）' },
  { value: 'off', label: '尽量关闭' },
  { value: 'custom', label: '自定义参数' }
];

// 当前正在编辑的服务商（每个服务商各自保存地址 / Key / 模型）
let currentProvider = 'deepseek';

const fields = {
  engine: $('engine'),
  baseUrl: $('baseUrl'),
  apiKey: $('apiKey'),
  rememberKey: $('rememberKey'),
  model: $('model'),
  thinkingMode: $('thinkingMode'),
  thinkingExtra: $('thinkingExtra'),
  customPrompt: $('customPrompt'),
  targetLang: $('targetLang'),
  customLangName: $('customLangName'),
  customLangCode: $('customLangCode'),
  customLangNote: $('customLangNote'),
  funIntensity: $('funIntensity'),
  aiContextEnabled: $('aiContextEnabled'),
  theme: $('theme'),
  batchSize: $('batchSize'),
  maxCharsPerBatch: $('maxCharsPerBatch'),
  maxUnitChars: $('maxUnitChars'),
  concurrency: $('concurrency'),
  skipSameLang: $('skipSameLang'),
  translateOnLoad: $('translateOnLoad'),
  lazy: $('lazy'),
  selectionTranslate: $('selectionTranslate'),
  selectionMenu: $('selectionMenu'),
  selectionButton: $('selectionButton'),
  selectionImmediate: $('selectionImmediate'),
  privacyEnabled: $('privacyEnabled'),
  privacyMaskEmail: $('privacyMaskEmail'),
  privacyMaskPhone: $('privacyMaskPhone'),
  privacyMaskIdCard: $('privacyMaskIdCard'),
  privacyMaskBankCard: $('privacyMaskBankCard'),
  privacyMaskUserName: $('privacyMaskUserName'),
  subtitleTranslate: $('subtitleTranslate'),
  hoverCompare: $('hoverCompare'),
  medicalMode: $('medicalMode'),
  professionalQuality: $('professionalQuality'),
  professionalMaxReviewRequests: $('professionalMaxReviewRequests'),
  chromeBilingual: $('chromeBilingual'),
  uiTheme: $('uiTheme'),
  uiLang: $('uiLang'),
  inputTargetLang: $('inputTargetLang'),
  debug: $('debug'),
  accentColor: $('accentColor'),
  reduceTransparency: $('reduceTransparency'),
  disableShadow: $('disableShadow'),
  liquidGlass: $('liquidGlass'),
  typoFontScale: $('typoFontScale'),
  typoLineHeight: $('typoLineHeight'),
  typoGap: $('typoGap'),
  typoIndent: $('typoIndent'),
  pageDarkAdapt: $('pageDarkAdapt'),
  siteRules: $('siteRules'),
  nightMode: $('nightMode'),
  nightSites: $('nightSites'),
  customCss: $('customCss'),
  dockEnabled: $('dockEnabled'),
  dockSide: $('dockSide'),
  dockAutoHide: $('dockAutoHide'),
  dockPosReset: $('dockPosReset')
};


fields.uiTheme.addEventListener('change', () => switchThemeAnimated(() => applyUiTheme(fields.uiTheme.value), fields.uiTheme));
fields.uiLang.addEventListener('change', () => {
  applyI18n(document, fields.uiLang.value);
  ocrSettings.render();
  if (glassNav) glassNav.refresh();
});

// ---------------- 外观：改了立刻预览（保存前就能看到效果） ----------------
function previewLook() {
  const form = {
    accentColor: fields.accentColor.value,
    reduceTransparency: fields.reduceTransparency.checked,
    disableShadow: fields.disableShadow.checked,
    liquidGlass: fields.liquidGlass.checked,
    typoFontScale: Number(fields.typoFontScale.value),
    typoLineHeight: Number(fields.typoLineHeight.value),
    typoGap: Number(fields.typoGap.value),
    typoIndent: fields.typoIndent.checked,
    theme: fields.theme.value
  };
  applyUiAppearance(form);
  syncGlassNav();
  updateTypoPreview($('typoPreview'), form);
}

// 开关和排版滑块共用同一张 30×20 的固定滤镜（同一个小滑块材质，不是每个控件一张）。
function ensureGlassFilters() {
  if (document.documentElement.getAttribute('data-liquid-glass') === 'off') return;
  ensureGlassFilter('slider', { width: 30, height: 20, radius: 10 }, {
    strength: 6, depth: 2, chromaticAberration: 1.3, blur: 0.5, brightness: 1.05, saturate: 1.7
  });
}

// 开关只写在 <html data-liquid-glass> 上；这里按属性挂载 / 销毁导航透镜。
function syncGlassNav() {
  const on = document.documentElement.getAttribute('data-liquid-glass') !== 'off';
  if (on) ensureGlassFilters();
  if (on && !glassNav) {
    glassNav = mountGlassNav($('settingsNav'));
  } else if (!on && glassNav) {
    glassNav.destroy();
    glassNav = null;
  }
}

const accentPicker = createAccentPicker({ container: $('accentSwatches'), input: fields.accentColor, onPick: previewLook });
['reduceTransparency', 'disableShadow', 'liquidGlass', 'typoFontScale', 'typoLineHeight', 'typoGap', 'typoIndent', 'theme'].forEach((key) =>
  fields[key].addEventListener('change', previewLook)
);
// 字号 / 行高 / 间距：下拉框换成刻度滑块（下拉框仍是唯一的数据来源，只是藏起来）
['typoFontScale', 'typoLineHeight', 'typoGap'].forEach((key) => enhanceTypoSelect(fields[key], String(DEFAULTS[key])));
bindPreviewScheme($('previewScheme'), $('miniBrowser'));
fields.siteRules.addEventListener('input', () => showSiteRulesResult(fields.siteRules.value));
fields.customCss.addEventListener('input', () => showCustomCssResult(fields.customCss.value));

// 最近一次读到的配置（导出时用）
let currentCfg = {};
// 左侧导航的液态玻璃透镜（关闭时销毁，回到原来的文字列表）
let glassNav = null;

// 术语表编辑器：直接改 currentCfg.glossary，保存时统一清洗
// OCR 区块：界面开关关闭时只透传已保存的 ocrEngine，不显示也不检测本地组件。
const ocrSettings = createOcrSettings({ uiLang: () => fields.uiLang.value });

const glossaryEditor = createGlossaryEditor({
  getConfig: () => currentCfg,
  onChanged: () => scheduleDirty()
});

// ---------------- 快捷键录制 ----------------
// 两条快捷键（整页翻译 / 输入框翻译）共用同一套录制逻辑，同一时刻只允许一条在录
let hotkeyValue = DEFAULTS.hotkey;
let inputHotkeyValue = DEFAULTS.inputHotkey;

const KEY_NAMES = {
  ' ': 'space',
  arrowup: 'up',
  arrowdown: 'down',
  arrowleft: 'left',
  arrowright: 'right',
  enter: 'enter',
  tab: 'tab'
};

// 必须带的修饰键：Mac 上叫 Option / Control
const MODIFIERS_HINT = IS_MAC ? 'Option 或 Control' : 'Alt 或 Ctrl';
const prettyHotkey = hotkeyLabel;

let activeRecorder = null;

function createHotkeyRecorder(opts) {
  const button = $(opts.button);
  const hint = $(opts.hint);
  let recording = false;

  // 显示成立体键帽：每个键一个 <kbd>，键之间是「 + 」（textContent 仍是 "Alt + A"）
  function render() {
    button.classList.toggle('recording', recording);
    if (recording) {
      button.textContent = '按下组合键…';
      return;
    }
    button.textContent = '';
    prettyHotkey(opts.get())
      .split(' + ')
      .forEach((key, i) => {
        if (i) button.appendChild(document.createTextNode(' + '));
        const cap = document.createElement('kbd');
        cap.className = 'keycap';
        cap.textContent = key;
        button.appendChild(cap);
      });
  }

  function stop(message) {
    recording = false;
    if (activeRecorder === api) activeRecorder = null;
    render();
    if (message) hint.textContent = message;
  }

  const api = {
    render,
    stop,
    start() {
      if (activeRecorder && activeRecorder !== api) activeRecorder.stop('已取消，快捷键没变。');
      recording = true;
      activeRecorder = api;
      render();
      hint.textContent = '现在按下组合键（必须包含 ' + MODIFIERS_HINT + '，Esc 取消）';
    }
  };

  button.addEventListener('click', () => api.start());

  document.addEventListener(
    'keydown',
    (event) => {
      if (!recording) return;
      event.preventDefault();
      event.stopPropagation();

      const key = String(event.key || '').toLowerCase();
      if (key === 'escape') {
        stop('已取消，快捷键没变。');
        return;
      }
      // 还在按修饰键，等真正的按键
      if (key === 'alt' || key === 'control' || key === 'shift' || key === 'meta') return;

      const parts = [];
      if (event.altKey) parts.push('alt');
      if (event.ctrlKey) parts.push('ctrl');
      if (event.shiftKey) parts.push('shift');
      if (!parts.length) {
        hint.textContent = '必须包含 ' + MODIFIERS_HINT + '，否则会和页面本身的按键冲突。再试一次。';
        return;
      }

      let k = KEY_NAMES[key] || key;
      // macOS 上 Option+A 按出来的是 "å"（Option+E 是 "Dead"），非拉丁布局是 "ф" 这类：
      // 录成物理键位上的字母，和内容脚本的匹配规则一致。其它命名键（pageup、f5 等）原样保留
      const codeMatch = /^(?:Key([A-Z])|Digit([0-9]))$/.exec(event.code || '');
      if (!/^[a-z0-9]$/.test(k) && codeMatch) {
        k = (codeMatch[1] || codeMatch[2]).toLowerCase();
      }
      parts.push(k);

      opts.set(parts.join('+'));
      stop();
      hint.textContent = '已录制：' + prettyHotkey(opts.get()) + '（别忘了点下面的「保存」）';
    },
    true
  );

  render();
  return api;
}

const hotkeyRecorder = createHotkeyRecorder({
  button: 'hotkeyBtn',
  hint: 'hotkeyHint',
  get: () => hotkeyValue,
  set: (next) => {
    hotkeyValue = next || DEFAULTS.hotkey;
  }
});

const inputHotkeyRecorder = createHotkeyRecorder({
  button: 'inputHotkeyBtn',
  hint: 'inputHotkeyHint',
  get: () => inputHotkeyValue,
  set: (next) => {
    inputHotkeyValue = next || DEFAULTS.inputHotkey;
  }
});

function setHotkeyValue(spec) {
  hotkeyValue = spec || DEFAULTS.hotkey;
  hotkeyRecorder.render();
}

function setInputHotkeyValue(spec) {
  inputHotkeyValue = spec || DEFAULTS.inputHotkey;
  inputHotkeyRecorder.render();
}

// 不同协议下地址 / Key / 模型名的说明不一样
const ENGINE_HINTS = {
  openai: {
    baseUrl: 'OpenAI 兼容的 base URL，通常以 /v1 结尾。程序会自动补 /chat/completions。',
    key: 'DeepSeek / 智谱 / 硅基流动 / 通义 等都可以，填对应平台的 Key。',
    model: 'deepseek-chat'
  },
  anthropic: {
    baseUrl: 'Anthropic 的地址，通常填 https://api.anthropic.com/v1（程序会自动补 /messages）。',
    key: '在 console.anthropic.com 申请，形如 sk-ant-...',
    model: 'claude-...'
  },
  gemini: {
    baseUrl: 'Google 的地址，通常填 https://generativelanguage.googleapis.com/v1beta（模型名会拼进 URL）。',
    key: '在 aistudio.google.com 申请，形如 AIza...',
    model: 'gemini-...'
  }
};

function updateEngineHints() {
  const hint = ENGINE_HINTS[fields.engine.value] || ENGINE_HINTS.openai;
  $('baseUrlHint').textContent = hint.baseUrl;
  $('apiKeyHint').textContent = hint.key;
  fields.model.placeholder = hint.model;
}

function updateThinkingUI() {
  $('thinkingExtraField').hidden = fields.thinkingMode.value !== 'custom';
}

// ---------------- 自定义目标语言（表单内编辑，点「保存」才落盘） ----------------
let draftLanguages = [];
let editingLanguageId = '';

function languageSelectItems() {
  return languageOptions(draftLanguages).map((one) => ({
    value: one.value,
    // 内置语言名走界面词典；自定义名称是用户数据，保持原文并跳过 i18n。
    label: one.kind === 'custom' ? one.label : t(one.label),
    title: one.code && one.kind === 'custom' ? one.code : '',
    skipI18n: one.kind === 'custom'
  }));
}

function refreshLanguageSelects() {
  const targetValue = fields.targetLang.value;
  const inputValue = fields.inputTargetLang.value;
  const items = languageSelectItems();
  fillSelect(fields.targetLang, items);
  fillSelect(fields.inputTargetLang, [{ value: 'auto', label: t('跟随页面语言') }].concat(items));
  const has = (value) => items.some((one) => one.value === value);
  fields.targetLang.value = has(targetValue) ? targetValue : (has('zh-CN') ? 'zh-CN' : items[0] && items[0].value);
  fields.inputTargetLang.value = inputValue === 'auto' || has(inputValue) ? inputValue : 'auto';
}

function languageResult(text, kind) {
  const node = $('customLangResult');
  node.textContent = text || '';
  node.classList.remove('ok', 'bad');
  if (kind) node.classList.add(kind);
}

function renderCustomLanguages() {
  const list = $('customLangList');
  list.textContent = '';
  if (!draftLanguages.length) {
    const empty = document.createElement('div');
    empty.className = 'custom-lang-empty';
    empty.textContent = t('还没有自定义语言。添加后会出现在整页翻译、输入框翻译和弹窗的语言选择器里。');
    list.appendChild(empty);
    return;
  }
  draftLanguages.forEach((one) => {
    const row = document.createElement('div');
    row.className = 'custom-lang-item';
    row.dataset.customLangId = one.id;
    const main = document.createElement('div');
    main.className = 'custom-lang-item-main';
    const name = document.createElement('span');
    name.className = 'custom-lang-name';
    name.setAttribute('data-i18n-skip', '1');
    name.textContent = one.name;
    main.appendChild(name);
    if (one.code) {
      const code = document.createElement('span');
      code.className = 'custom-lang-code';
      code.setAttribute('data-i18n-skip', '1');
      code.textContent = one.code;
      main.appendChild(code);
    }
    if (one.note) {
      const note = document.createElement('span');
      note.className = 'custom-lang-note';
      note.setAttribute('data-i18n-skip', '1');
      note.textContent = one.note;
      main.appendChild(note);
    }
    const actions = document.createElement('div');
    actions.className = 'custom-lang-item-actions';
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'btn soft';
    edit.textContent = t('编辑');
    edit.addEventListener('click', () => editCustomLanguage(one.id));
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'btn danger';
    del.textContent = t('删除');
    del.addEventListener('click', () => deleteCustomLanguage(one.id));
    actions.appendChild(edit);
    actions.appendChild(del);
    row.appendChild(main);
    row.appendChild(actions);
    list.appendChild(row);
  });
}

function resetCustomLanguageForm() {
  editingLanguageId = '';
  fields.customLangName.value = '';
  fields.customLangCode.value = '';
  fields.customLangNote.value = '';
  $('customLangSave').textContent = t('添加');
  $('customLangCancel').hidden = true;
  languageResult('');
}

function editCustomLanguage(id) {
  const one = draftLanguages.find((row) => row.id === id);
  if (!one) return;
  editingLanguageId = id;
  fields.customLangName.value = one.name;
  fields.customLangCode.value = one.code || '';
  fields.customLangNote.value = one.note || '';
  $('customLangSave').textContent = t('保存修改');
  $('customLangCancel').hidden = false;
  languageResult(t('正在编辑「' + one.name + '」'));
  fields.customLangName.focus();
}

function deleteCustomLanguage(id) {
  const one = draftLanguages.find((row) => row.id === id);
  if (!one) return;
  draftLanguages = draftLanguages.filter((row) => row.id !== id);
  let message = '已删除「' + one.name + '」';
  if (fields.targetLang.value === id) {
    fields.targetLang.value = DEFAULTS.targetLang;
    message += '；目标语言已回到' + (languageSelectItems().find((x) => x.value === DEFAULTS.targetLang) || {}).label;
  }
  if (fields.inputTargetLang.value === id) {
    fields.inputTargetLang.value = 'auto';
    message += '；输入框目标语言已回到跟随页面语言';
  }
  if (editingLanguageId === id) resetCustomLanguageForm();
  refreshLanguageSelects();
  renderCustomLanguages();
  languageResult(t(message + '（点「保存」后生效）'), 'ok');
  scheduleDirty();
}

function languageErrorText(code) {
  const map = {
    bad_value: '语言信息格式不正确',
    bad_id: '语言内部 ID 无效',
    name_required: '请填写显示名称',
    name_too_long: '显示名称不能超过 40 个字符',
    code_too_long: '语言代码不能超过 35 个字符',
    bad_code: '语言代码不是有效的 BCP 47 标签',
    note_too_long: '翻译说明不能超过 300 个字符',
    duplicate_name: '已有同名语言',
    duplicate_code: '已有相同语言代码',
    full: '最多添加 20 种自定义语言'
  };
  return t(map[code] || '语言信息不合法');
}

function saveCustomLanguage() {
  const entry = {
    id: editingLanguageId || makeCustomLanguageId(draftLanguages),
    name: fields.customLangName.value,
    code: fields.customLangCode.value,
    note: fields.customLangNote.value
  };
  const error = customLanguageError(entry, draftLanguages, { ignoreId: editingLanguageId });
  if (error) {
    languageResult(languageErrorText(error), 'bad');
    return;
  }
  draftLanguages = normalizeCustomLanguages(
    editingLanguageId
      ? draftLanguages.map((row) => (row.id === editingLanguageId ? entry : row))
      : draftLanguages.concat(entry)
  );
  refreshLanguageSelects();
  renderCustomLanguages();
  resetCustomLanguageForm();
  languageResult(t('已加入表单；点「保存」后生效'), 'ok');
  scheduleDirty();
}


function activeIntensity() {
  const active = fields.funIntensity.querySelector('button.active');
  return normalizeIntensity(active && active.dataset.intensity);
}

function renderIntensity(value) {
  const wanted = normalizeIntensity(value);
  fields.funIntensity.querySelectorAll('button').forEach((button) => {
    button.classList.toggle('active', button.dataset.intensity === wanted);
  });
}
// 只随「已保存的配置」变化、不属于表单草稿的状态：密钥迁移提示、鉴权提示、悬浮窗位置重置按钮
function renderSavedStatus(cfg) {
  const slot = slotFor(cfg, cfg.currentProvider);
  $('keyMigration').hidden = !cfg.keyMigrationPending;
  $('authStatus').textContent = cfg.authPaused ? t('鉴权失败，翻译已暂停；更新密钥或测试连接后恢复。') : !slot.apiKey ? t('本次会话尚未配置密钥。') : '';
  fields.dockPosReset.disabled = !cfg.dockPos;
}

function applyConfig(cfg) {
  refreshProviderList();

  const slot = slotFor(cfg, cfg.currentProvider);
  currentProvider = slot.provider;
  providerSelect.value = slot.provider;
  fields.engine.value = slot.engine;
  fields.baseUrl.value = slot.baseUrl || '';
  fields.apiKey.value = slot.apiKey || '';
  fields.rememberKey.checked = slot.keyStorage === 'local';
  renderSavedStatus(cfg);
  fields.model.value = slot.model || '';
  fields.thinkingMode.value = cfg.thinkingMode || DEFAULTS.thinkingMode;
  fields.thinkingExtra.value = cfg.thinkingExtra || '';
  fields.customPrompt.value = cfg.customPrompt || '';

  draftLanguages = normalizeCustomLanguages(cfg.customLanguages);
  editingLanguageId = '';
  refreshLanguageSelects();
  fields.targetLang.value = cfg.targetLang || 'zh-CN';
  fields.inputTargetLang.value = cfg.inputTargetLang || 'auto';
  renderCustomLanguages();
  renderIntensity(cfg.funIntensity);
  fields.aiContextEnabled.checked = cfg.aiContextEnabled === true;
  fields.theme.value = cfg.theme || 'underline';
  fields.batchSize.value = cfg.batchSize;
  fields.maxCharsPerBatch.value = cfg.maxCharsPerBatch;
  fields.maxUnitChars.value = cfg.maxUnitChars;
  fields.concurrency.value = cfg.concurrency;
  setHotkeyValue(cfg.hotkey);
  setInputHotkeyValue(cfg.inputHotkey);
  fields.skipSameLang.checked = cfg.skipSameLang !== false;
  fields.translateOnLoad.checked = !!cfg.translateOnLoad;
  fields.lazy.checked = cfg.lazy !== false;
  fields.selectionTranslate.checked = cfg.selectionTranslate !== false;
  fields.selectionMenu.checked = cfg.selectionMenu !== false;
  fields.selectionButton.checked = cfg.selectionButton !== false;
  fields.selectionImmediate.checked = cfg.selectionImmediate === true;
  ocrSettings.fill(cfg);
  fields.privacyEnabled.checked = cfg.privacyEnabled === true;
  fields.privacyMaskEmail.checked = cfg.privacyMaskEmail !== false;
  fields.privacyMaskPhone.checked = cfg.privacyMaskPhone !== false;
  fields.privacyMaskIdCard.checked = cfg.privacyMaskIdCard !== false;
  fields.privacyMaskBankCard.checked = cfg.privacyMaskBankCard !== false;
  fields.privacyMaskUserName.checked = cfg.privacyMaskUserName === true;
  fields.subtitleTranslate.checked = cfg.subtitleTranslate === true;
  fields.hoverCompare.checked = cfg.hoverCompare !== false;
  fields.medicalMode.checked = cfg.medicalMode === true;
  fields.professionalQuality.value = (cfg.professionalOptions || DEFAULTS.professionalOptions).quality;
  fields.professionalMaxReviewRequests.value = (cfg.professionalOptions || DEFAULTS.professionalOptions).maxReviewRequests;
  fields.chromeBilingual.checked = !!cfg.chromeBilingual;
  fields.uiTheme.value = cfg.uiTheme || 'auto';
  applyUiTheme(fields.uiTheme.value);
  fields.uiLang.value = cfg.uiLang || 'zh';
  fields.debug.checked = !!cfg.debug;
  accentPicker.set(cfg.accentColor);
  fields.reduceTransparency.checked = !!cfg.reduceTransparency;
  fields.disableShadow.checked = !!cfg.disableShadow;
  fields.liquidGlass.checked = cfg.liquidGlass !== false;
  fields.typoFontScale.value = String(cfg.typoFontScale || 100);
  fields.typoLineHeight.value = String(cfg.typoLineHeight || 0);
  fields.typoGap.value = String(Number.isFinite(Number(cfg.typoGap)) ? cfg.typoGap : 3);
  fields.typoIndent.checked = !!cfg.typoIndent;
  fields.pageDarkAdapt.checked = cfg.pageDarkAdapt !== false;
  fields.siteRules.value = (cfg.siteRules || []).length ? JSON.stringify(cfg.siteRules, null, 2) : '';
  fields.nightMode.checked = !!cfg.nightMode;
  fields.nightSites.value = (cfg.nightSites || []).join('\n');
  fields.customCss.value = cfg.customCss || '';
  fields.dockEnabled.checked = !!cfg.dockEnabled;
  fields.dockSide.value = cfg.dockSide === 'left' ? 'left' : 'right';
  fields.dockAutoHide.checked = cfg.dockAutoHide !== false;
  previewLook();
  showSiteRulesResult(fields.siteRules.value);
  showCustomCssResult(fields.customCss.value);

  updateEngineHints();
  updateThinkingUI();
  updateKeyLink(keyLink, providerById(slot.provider));
  syncProviderNameUI();
  picker.updateHint();
  glossaryEditor.render();
  applyI18n(document, fields.uiLang.value);
  // 语言变了，导航条目宽度 / 高度可能变；重新量一次透镜槽位
  if (glassNav) glassNav.refresh();
}

function readForm() {
  // 先把手上的编辑存回内存，避免切过服务商后未保存的内容被丢掉
  stash();

  const providerConfig = {};
  Object.keys((currentCfg && currentCfg.providerConfig) || {}).forEach((id) => {
    const one = currentCfg.providerConfig[id] || {};
    providerConfig[id] = {
      engine: one.engine || 'openai',
      baseUrl: one.baseUrl || '',
      apiKey: one.apiKey || '',
      keyStorage: one.keyStorage === 'local' ? 'local' : 'session',
      model: one.model || ''
    };
  });

  return {
    currentProvider,
    providerConfig,
    customProviders: ((currentCfg && currentCfg.customProviders) || []).map((p) => ({
      id: p.id,
      name: p.name || '自定义'
    })),
    // Saved-form snapshots must not share mutable editor entries; otherwise typing
    // a note also changes the comparison baseline and Save stays disabled.
    glossary: ((currentCfg && currentCfg.glossary) || []).map(one => ({ ...one })),
    thinkingMode: fields.thinkingMode.value,
    thinkingExtra: fields.thinkingExtra.value.trim(),
    customPrompt: fields.customPrompt.value.trim().slice(0, 2000),

    targetLang: fields.targetLang.value,
    customLanguages: draftLanguages.map((one) => ({ ...one })),
    funIntensity: activeIntensity(),
    aiContextEnabled: fields.aiContextEnabled.checked,
    theme: fields.theme.value,
    uiTheme: fields.uiTheme.value,
    uiLang: fields.uiLang.value,
    batchSize: Number(fields.batchSize.value) || DEFAULTS.batchSize,
    maxCharsPerBatch: Number(fields.maxCharsPerBatch.value) || DEFAULTS.maxCharsPerBatch,
    maxUnitChars: Number(fields.maxUnitChars.value) || DEFAULTS.maxUnitChars,
    concurrency: Number(fields.concurrency.value) || DEFAULTS.concurrency,
    hotkey: hotkeyValue || DEFAULTS.hotkey,
    inputHotkey: inputHotkeyValue || DEFAULTS.inputHotkey,
    inputTargetLang: fields.inputTargetLang.value || 'auto',
    skipSameLang: fields.skipSameLang.checked,
    translateOnLoad: fields.translateOnLoad.checked,
    lazy: fields.lazy.checked,
    selectionTranslate: fields.selectionTranslate.checked,
    selectionMenu: fields.selectionMenu.checked,
    selectionButton: fields.selectionButton.checked,
    selectionImmediate: fields.selectionImmediate.checked,
    ocrEngine: ocrSettings.value(),
    privacyEnabled: fields.privacyEnabled.checked,
    privacyMaskEmail: fields.privacyMaskEmail.checked,
    privacyMaskPhone: fields.privacyMaskPhone.checked,
    privacyMaskIdCard: fields.privacyMaskIdCard.checked,
    privacyMaskBankCard: fields.privacyMaskBankCard.checked,
    privacyMaskUserName: fields.privacyMaskUserName.checked,
    subtitleTranslate: fields.subtitleTranslate.checked,
    hoverCompare: fields.hoverCompare.checked,
    medicalMode: fields.medicalMode.checked,
    professionalProfile: fields.medicalMode.checked ? 'medical' : 'general',
    professionalOptions: {
      quality: fields.professionalQuality.value,
      subdomain: (currentCfg && currentCfg.professionalOptions && currentCfg.professionalOptions.subdomain) || 'auto',
      maxReviewRequests: Math.max(0, Math.min(3, Math.floor(Number(fields.professionalMaxReviewRequests.value) || 0)))
    },
    chromeBilingual: fields.chromeBilingual.checked,
    debug: fields.debug.checked,
    accentColor: fields.accentColor.value || 'violet',
    reduceTransparency: fields.reduceTransparency.checked,
    disableShadow: fields.disableShadow.checked,
    liquidGlass: fields.liquidGlass.checked,
    typoFontScale: Number(fields.typoFontScale.value) || 100,
    typoLineHeight: Number(fields.typoLineHeight.value) || 0,
    typoGap: Number(fields.typoGap.value),
    typoIndent: fields.typoIndent.checked,
    pageDarkAdapt: fields.pageDarkAdapt.checked,
    // JSON 写错时原样带上文本：比较「有没有改动」仍然准确，保存时会被拦下
    siteRules: siteRulesForm(),
    nightMode: fields.nightMode.checked,
    nightSites: normalizeHosts(fields.nightSites.value),
    customCss: fields.customCss.value.trim(),
    dockEnabled: fields.dockEnabled.checked,
    dockSide: fields.dockSide.value,
    dockAutoHide: fields.dockAutoHide.checked
  };
}

function siteRulesForm() {
  const parsed = parseSiteRulesText(fields.siteRules.value);
  return parsed.errors.length ? { invalid: fields.siteRules.value } : parsed.rules;
}

// ---------------- 浏览器快捷键 ----------------
// manifest 里的 Alt+A 只是"建议"：被别的扩展占用时浏览器不会分配给我们，按了没反应，
// 而且按键在浏览器层就被那个扩展拿走了，页面内快捷键也收不到。这里显示浏览器实际分配的结果。
async function renderBrowserShortcut() {
  const node = $('browserShortcut');
  const shortcut = await browserShortcut();
  if (shortcut === null) {
    setResult(node, '浏览器快捷键：读取失败', '');
  } else if (shortcut) {
    setResult(node, '浏览器快捷键：' + shortcut, 'ok');
  } else {
    setResult(
      node,
      '浏览器快捷键：未设置。' + hotkeyLabel('alt+a') + ' 可能已被其它扩展占用，点右边按钮给「翻译 / 还原当前页面」设一个键。',
      'bad'
    );
  }
}

$('openShortcuts').addEventListener('click', openShortcutsPage);
// 从快捷键设置页切回来时刷新
window.addEventListener('focus', renderBrowserShortcut);

// ---------------- 模型列表 ----------------
// 只留能对话的：嵌入、重排、语音、画图这类模型不能拿来翻译
const NON_CHAT = /embed|rerank|whisper|tts|speech|audio|dall-?e|moderation|bge-|stable-diffusion|flux|kolors|cogview|cogvideo|video|image|realtime|transcribe/i;
// 带"思考"过程的模型：能用，但整页翻译会慢很多倍
const REASONING = /reason|thinking|qwq|(^|[-/])[rz]1([-.]|$)|(^|[-/])o[134](-|$)/i;

const modelHint = $('modelHint');
const providerSelect = $('provider');
const keyLink = $('keyLink');

// 可搜索的模型选择器（渲染 / 过滤 / 键盘 / 开合在 options/model-picker.js）
const picker = createModelPicker({
  input: fields.model,
  toggle: $('modelToggle'),
  panel: $('modelPicker'),
  search: $('modelSearch'),
  list: $('modelList'),
  hint: modelHint,
  isSlow: (id) => REASONING.test(id)
});

let modelSeq = 0;

// 改地址或 Key 只作废旧请求、清掉旧模型列表和校验错误，不发请求；
// 校验/获取模型只在用户点「获取模型列表」或「测试连接」时显式发生。
function onCredentialInput() {
  modelSeq += 1;
  picker.setItems([]);
}

async function fetchModels(manual) {
  // 取模型列表是只读 GET，不需要鉴权暂停兜底。只有手动点击时才显示失败原因；
  // 页面加载 / 切换服务商时的自动获取只静默填充列表，避免输入到一半的 Key 提前报错。
  const baseUrl = fields.baseUrl.value.trim();
  const apiKey = fields.apiKey.value.trim();
  if (!baseUrl || !apiKey) {
    if (manual === true) setResult(modelHint, '先填好 API 地址和 Key。', 'bad');
    return;
  }
  if (!canFetchModels(savedCfg?.providerConfig?.[currentProvider], { baseUrl, apiKey })) {
    modelSeq += 1;
    picker.setItems([]);
    if (manual === true) {
      setResult(modelHint, '接口地址已更改。请确认并保存新地址，或填写对应的 Key 后再获取模型列表。', 'bad');
    }
    return;
  }
  const seq = ++modelSeq;
  setResult(modelHint, '正在获取模型列表…');
  try {
    const ids = (await listModels({ engine: fields.engine.value, baseUrl, apiKey })).filter((id) => !NON_CHAT.test(id)).sort();
    if (seq !== modelSeq) return; // 期间地址或 Key 又改了，以最新一次为准
    picker.setItems(ids);
  } catch (err) {
    if (seq !== modelSeq) return;
    picker.setItems([]);
    // 自动获取失败不当作“测试结果”：恢复成普通提示，等用户明确点按钮再看错误。
    if (manual !== true) return;
    // "接口不提供模型列表"本身已经说了要手填，别再重复一遍
    const text = /手填/.test(err.message)
      ? err.message + '。'
      : '获取模型列表失败：' + err.message + '。可以直接手填模型名。';
    setResult(modelHint, text, 'bad');
  }
}

// ---------------- 提供商模板 ----------------
// 列表 / 名称 / 槽位等纯操作在 options/provider-list.js
const providerNameEls = { nameField: $('providerNameField'), nameInput: $('providerName') };

function formOf() {
  return {
    engine: fields.engine.value,
    baseUrl: fields.baseUrl.value,
    apiKey: fields.apiKey.value,
    keyStorage: fields.rememberKey.checked ? 'local' : 'session',
    model: fields.model.value
  };
}

function stash() {
  stashCurrentProvider(currentCfg, currentProvider, formOf());
}

function refreshProviderList() {
  fillProviderSelect(providerSelect, currentCfg);
}

function syncProviderNameUI() {
  updateProviderNameUI(providerNameEls, currentCfg, currentProvider);
}

// 载入某个服务商自己的地址 / Key / 模型（没保存过就用模板默认值）
function loadProvider(id) {
  const slot = providerSlot(currentCfg, id);
  currentProvider = slot.provider;
  providerSelect.value = slot.provider;
  fields.engine.value = slot.engine;
  fields.baseUrl.value = slot.baseUrl || '';
  fields.apiKey.value = slot.apiKey || '';
  fields.rememberKey.checked = slot.keyStorage === 'local';
  fields.model.value = slot.model || '';
  picker.setItems([]);
  picker.close();
  updateEngineHints();
  updateKeyLink(keyLink, providerById(slot.provider));
  picker.updateHint();
}

for (const [id, policy] of [['migrateSession', 'session'], ['keepLocalKey', 'local']]) {
  $(id).addEventListener('click', async () => {
    if (savebar.dataset.dirty === 'true') {
      setResult($('saveResult'), t('请先保存当前更改，再选择密钥保存方式。'), 'bad');
      return;
    }
    try {
      await queueSave(async () => {
        const base = clone(savedForm || readForm());
        settleSaved(await saveConfig({ keyMigration: policy }), base);
      });
    } catch (err) { setResult($('saveResult'), err.message, 'bad'); }
  });
}

// 切换服务商：各用各的地址 / Key / 模型
providerSelect.addEventListener('change', () => {
  const id = providerSelect.value;
  if (!id || id === SEP_ID) return;

  stash(); // 先把上一个服务商的编辑存住

  if (id === NEW_CUSTOM_ID) {
    const newId = createCustomProvider(currentCfg);
    refreshProviderList();
    loadProvider(newId);
    syncProviderNameUI();
    setResult(modelHint, '新的自定义服务商：填地址和 Key，测试通过后改个名字点「保存」。');
    return;
  }

  loadProvider(id);
  syncProviderNameUI();
  setResult($('testResult'), '');

  if (isCustomProvider(id)) {
    setResult(
      modelHint,
      '自定义服务商：地址、Key、模型都会单独记住；默认按 OpenAI 通用协议，需要时可改「接口协议」。'
    );
    return;
  }

  const provider = providerById(id);
  if (!provider) return;
  // 模型名也按服务商记忆：loadProvider 已经恢复了上次填的，这里不要再清空
  setResult(
    modelHint,
    fields.model.value
      ? '已切回「' + provider.name + '」，模型沿用上次保存的「' + fields.model.value + '」。'
      : '已套用「' + provider.name + '」的地址，模型请点「获取模型列表」后选一个。'
  );
  if (fields.apiKey.value) fetchModels();
});

// 自定义服务商改名：同步下拉里的文字（保存后持久化）
$('providerName').addEventListener('input', () => {
  const list = (currentCfg && currentCfg.customProviders) || [];
  const entry = list.find((p) => p.id === currentProvider);
  if (!entry) return;
  entry.name = $('providerName').value.trim() || '自定义';
  const opt = Array.from(providerSelect.options).find((o) => o.value === currentProvider);
  if (opt) opt.textContent = entry.name;
});

// 删除当前自定义服务商
$('deleteProvider').addEventListener('click', (event) => {
  event.preventDefault();
  if (!isCustomProvider(currentProvider)) return;

  currentCfg.customProviders = ((currentCfg && currentCfg.customProviders) || []).filter(
    (p) => p.id !== currentProvider
  );
  if (currentCfg.providerConfig) delete currentCfg.providerConfig[currentProvider];

  refreshProviderList();
  loadProvider('deepseek');
  syncProviderNameUI();
  setResult(modelHint, '已删除该自定义服务商（点底部「保存」后生效）。');
});

// 改协议：只改当前服务商使用的协议，地址 / Key / 模型保留
fields.engine.addEventListener('change', () => {
  const target = fields.engine.value;
  if (!target) return;
  stash();
  setResult($('testResult'), '');
  const label = (engineList().find((e) => e.id === target) || {}).label || target;
  setResult(modelHint, '协议已切换为「' + label + '」，地址和模型请确认后保存。');
  updateEngineHints();
  if (fields.baseUrl.value && fields.apiKey.value) fetchModels();
});

fields.thinkingMode.addEventListener('change', updateThinkingUI);
fields.baseUrl.addEventListener('input', onCredentialInput);
fields.apiKey.addEventListener('input', onCredentialInput);
$('refreshModels').addEventListener('click', () => fetchModels(true));

// ---------------- 未保存的更改（底部保存栏） ----------------
// 以"上次保存时的表单"为基准，和当前表单逐项比较：改回原值就不算改动
let savedCfg = null; // 上次保存的完整配置（放弃更改时恢复用）
let savedForm = null; // 上次保存时 readForm() 的结果
const savebar = $('savebar');

function clone(obj) {
  return JSON.parse(JSON.stringify(obj || {}));
}

// 有几处不同：普通项一项算一处，服务商配置按「服务商 × 字段」算
function countChanges(a, b) {
  let n = 0;
  const keys = new Set(Object.keys(a).concat(Object.keys(b)));
  keys.forEach((key) => {
    if (key === 'providerConfig') {
      const pa = a.providerConfig || {};
      const pb = b.providerConfig || {};
      new Set(Object.keys(pa).concat(Object.keys(pb))).forEach((id) => {
        const sa = pa[id] || {};
        const sb = pb[id] || {};
        ['engine', 'baseUrl', 'apiKey', 'model', 'keyStorage'].forEach((f) => {
          if ((sa[f] || '') !== (sb[f] || '')) n += 1;
        });
      });
    } else if (JSON.stringify(a[key]) !== JSON.stringify(b[key])) {
      n += 1;
    }
  });
  return n;
}

// 服务商胶囊的绿点：当前服务商看表单里的 Key，其它服务商看内存里的配置槽位
function providerHasKey(id) {
  if (id === currentProvider) return !!fields.apiKey.value.trim();
  const slot = ((currentCfg && currentCfg.providerConfig) || {})[id];
  return !!(slot && slot.apiKey);
}

let lastChangeCount = 0;
function updateDirty() {
  renderProviderPills($('providerPills'), providerSelect, providerHasKey);
  if (!savedForm) return;
  const n = countChanges(savedForm, readForm());
  const dirty = n > 0;
  savebar.dataset.dirty = String(dirty);
  $('saveState').textContent = dirty ? '有 ' + n + ' 处未保存的更改' : '所有更改已保存';
  $('save').disabled = !dirty;
  $('discard').disabled = !dirty;
  // 改动数变了才清掉上一条提示：点「保存」本身也会触发这里，不能把刚出来的「有错误，改好再保存」冲掉
  if (dirty && n !== lastChangeCount) setResult($('saveResult'), '');
  lastChangeCount = n;
}

function markSaved(cfg) {
  savedCfg = clone(cfg);
  savedForm = readForm();
  updateDirty();
}

// 写配置的操作（保存、测试连接前的保存、密钥保存方式、悬浮窗位置、导入）排成一队依次执行：
// 每次都在轮到自己时读最新的表单和基线，两次点击不会拿同一份旧基线各存一遍。
let saveQueue = Promise.resolve();
let savesInFlight = 0;
function queueSave(task) {
  savesInFlight += 1;
  const run = saveQueue.then(task).finally(() => { savesInFlight -= 1; });
  saveQueue = run.catch(() => {});
  return run;
}

// 一次保存落盘后更新「已保存」基线。base 是这次保存所依据的表单快照（表单保存时是提交时的表单，
// 其它保存是当时的已保存表单）。等后台应答期间表单没再改动：用保存结果整页回填，显示清洗 / 回退后的值；
// 有新改动：不回填表单（否则刚选的下拉框会被改回去），只把基线挪到这次提交的内容，
// 新改动保持「未保存」，可以再点一次「保存」。表单之外的字段（修订号、鉴权暂停、悬浮窗位置等）照常更新。
function settleSaved(saved, base) {
  rememberSaved(saved);
  const during = configPatchSince(base, readForm());
  if (!Object.keys(during).length) {
    currentCfg = saved;
    applyConfig(saved);
    markSaved(saved);
    return true;
  }
  Object.keys(saved).forEach((key) => {
    if (!(key in base)) currentCfg[key] = clone(saved[key]);
  });
  savedCfg = clone(saved);
  savedForm = clone(base);
  renderSavedStatus(saved);
  updateDirty();
  return false;
}

// 表单的任何交互之后重新比较一次（下拉、开关、输入、快捷键录制、删除服务商、选模型都覆盖到）
// 合并同一轮里的多个事件（一次点击会连发 click / input / change），等事件处理完再比较
let dirtyTimer = 0;
function scheduleDirty() {
  if (dirtyTimer) return;
  dirtyTimer = setTimeout(() => {
    dirtyTimer = 0;
    updateDirty();
  }, 0);
}
['input', 'change', 'click', 'keyup'].forEach((type) => document.addEventListener(type, scheduleDirty, true));

$('discard').addEventListener('click', () => {
  if (!savedCfg) return;
  currentCfg = clone(savedCfg);
  applyConfig(currentCfg);
  updateDirty();
  setResult($('saveResult'), '已放弃未保存的更改');
});

// 悬浮保存岛：没有未保存的更改时收起；保存结果 / 别的页面改过配置等提示出现时短暂弹出
$('saveKbd').textContent = IS_MAC ? '⌘S' : 'Ctrl+S';
let flashTimer = 0;
new MutationObserver(() => {
  const node = $('saveResult');
  if (!node.textContent.trim()) return;
  savebar.dataset.flash = 'true';
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => {
    delete savebar.dataset.flash;
    // 不在编辑中：提示随着保存岛一起收起，下次弹出不带旧提示
    if (savebar.dataset.dirty !== 'true') setTimeout(() => setResult(node, ''), 400);
  }, node.classList.contains('bad') ? 6000 : 2200);
}).observe($('saveResult'), { childList: true, characterData: true, subtree: true });

// Ctrl/⌘ + S 保存
document.addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && !event.altKey && String(event.key).toLowerCase() === 's') {
    event.preventDefault();
    if (!$('save').disabled) $('save').click();
  }
});

// 有未保存的更改时关闭 / 刷新页面先提醒
window.addEventListener('beforeunload', (event) => {
  if (savebar.dataset.dirty === 'true') {
    event.preventDefault();
    event.returnValue = '';
  }
});

// ---------------- 左侧导航：滚动时高亮当前分组 ----------------
function bindNav() {
  const links = Array.from(document.querySelectorAll('.nav-item'));
  const sections = links.map((a) => document.querySelector(a.getAttribute('href'))).filter(Boolean);
  const visible = new Map();
  function highlight(id) {
    links.forEach((a) => a.classList.toggle('is-active', a.getAttribute('href') === '#' + id));
    if (glassNav) glassNav.setActive(links.findIndex((a) => a.classList.contains('is-active')));
  }
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((e) => visible.set(e.target.id, e.isIntersecting));
      // 最上面那个还在视口里的分组算当前分组
      const first = sections.find((sec) => visible.get(sec.id));
      if (first) highlight(first.id);
    },
    { rootMargin: '-10% 0px -55% 0px' }
  );
  sections.forEach((sec) => io.observe(sec));
  links.forEach((a) => a.addEventListener('click', () => highlight(a.getAttribute('href').slice(1))));
  if (sections[0]) highlight(sections[0].id);
}

// 商店包和 GitHub Release 包都不带自检页（只收运行时文件，见 tools/package-store.mjs）：
// 找不到就把「打开自检页」那一行藏起来，免得点开是 404；直接加载仓库目录时才有
function hideSelftestIfMissing() {
  fetch('../selftest/index.html')
    .then((res) => {
      if (!res.ok) $('selftestRow').hidden = true;
    })
    .catch(() => {
      $('selftestRow').hidden = true;
    });
}

// 初始化阶段写在 <html data-options-init>，失败时记 data-options-init-error：只供诊断读取，不影响界面。
const initStage = (stage) => { document.documentElement.dataset.optionsInit = stage; };
async function init() {
  initStage('start');
  try {
    $('appVersion').textContent = 'v' + chrome.runtime.getManifest().version;
  } catch (err) {
    /* 不在扩展环境 */
  }
  ['testResult', 'cfgResult'].forEach((id) => {
    $(id).dataset.default = $(id).textContent;
  });
  bindNav();
  bindSettingsSearch({ input: $('settingsSearch'), main: document.querySelector('.content'), empty: $('searchEmpty') });
  renderBuiltinRules($('builtinRules'));
  refreshProviderList();
  fillSelect(fields.engine, engineList().map((e) => ({ value: e.id, label: e.label })));
  fillSelect(fields.thinkingMode, THINKING_MODES);
  fillSelect(fields.theme, THEMES);
  hotkeyRecorder.render();
  inputHotkeyRecorder.render();
  initStage('config');
  const cfg = await getConfig();
  currentCfg = cfg;
  initStage('apply');
  applyConfig(cfg);
  rememberSaved(cfg);
  markSaved(cfg);
  // 非首屏的工作放到空闲时做：打开设置页先把表单画出来
  runWhenIdle(renderBrowserShortcut);
  runWhenIdle(renderCacheStats);
  runWhenIdle(hideSelftestIfMissing);
  runWhenIdle(() => createPageDiagnostics());
  // OCR permission/readiness is visible feedback; keep its asynchronous check
  // independent of idle callbacks, which background tabs may defer indefinitely.
  if (ocrSettings.enabled) ocrSettings.refresh(false);
  // 输入地址、修改 Key 或手动刷新后，旧的空闲任务不能再读取新输入或覆盖提示。
  const initialModelSeq = modelSeq;
  runWhenIdle(() => {
    if (modelSeq === initialModelSeq) fetchModels();
  });
  watchConfig(onConfigElsewhere);
  initStage('ready');
}

// 别的页面（弹窗切深色、另一个设置页）改了配置：没有未保存的改动就整页刷新成新值；
// 有未保存的改动时只同步界面外观，并提示保存会以这里为准
function onConfigElsewhere(next) {
  // 自己的保存还没收到应答：存储变化多半就是这次保存，应答回来后 settleSaved 会处理（含别处的改动）
  if (savesInFlight) return;
  const merged = mergeConfig(DEFAULTS, next);
  // 输入事件的脏状态计数可能还在下一轮定时器里，不能据旧标志覆盖刚输入的内容。
  updateDirty();
  $('authStatus').textContent = merged.authPaused ? t('鉴权失败，翻译已暂停；更新密钥或测试连接后恢复。') : !activeConfig(merged).apiKey ? t('本次会话尚未配置密钥。') : '';
  currentCfg.authPaused = merged.authPaused;
  if (savebar.dataset.dirty !== 'true') {
    currentCfg = merged;
    applyConfig(currentCfg);
    markSaved(currentCfg);
    return;
  }
  applyUiTheme(merged.uiTheme || 'auto');
  applyUiAppearance(merged);
  syncGlassNav();
  setResult($('saveResult'), '设置在别的页面被修改过；保存时会以这里的内容为准', 'bad');
}

$('save').addEventListener('click', () => { queueSave(saveForm); });
async function saveForm() {
  // 先把还没跑的「改动数」更新做掉：不然它稍后才跑，会把下面刚写出来的提示冲掉
  clearTimeout(dirtyTimer);
  dirtyTimer = 0;
  updateDirty();
  // 站点规则 / 自定义 CSS 写错时不保存：坏数据不该落盘，也不该让网页里的规则悄悄失效
  const ruleErrors = showSiteRulesResult(fields.siteRules.value);
  const cssErrors = showCustomCssResult(fields.customCss.value);
  if (!glossaryEditor.validate()) {
    setResult($('saveResult'), '术语说明有错误，改好再保存', 'bad');
    return;
  }
  if (ruleErrors.length || cssErrors.length) {
    setResult($('saveResult'), ruleErrors.length ? '站点规则有错误，改好再保存' : '译文自定义 CSS 有错误，改好再保存', 'bad');
    (ruleErrors.length ? fields.siteRules : fields.customCss).scrollIntoView({ block: 'center', behavior: 'smooth' });
    return;
  }
  const base = readForm();
  const patch = configFormPatch(savedForm || {}, base);
  const insecure = Object.keys(patch.providerConfig || {}).find((id) => {
    const one = patch.providerConfig[id];
    return one && isInsecureRemoteEndpoint(one.baseUrl);
  });
  if (insecure && !confirm(t('服务商「' + insecure + '」使用明文 HTTP，API Key 会在网络上明文传输。仍要保存吗？'))) return;
  let saved;
  try {
    saved = await saveConfig(patch);
  } catch (err) {
    setResult($('saveResult'), err.message, 'bad');
    return;
  }
  // 语言列表 / 目标语言 / 术语表可能被 mergeConfig 清洗或回退：没有新改动时 applyConfig 整页按保存结果回填；
  // 保存途中又改过表单则保留这些改动，清洗结果在下次保存后显示。
  settleSaved(saved, base);
  if (activeConfig(saved).apiKey) setResult($('saveResult'), '已保存（' + new Date().toLocaleTimeString() + '）', 'ok');
  else setResult($('saveResult'), '已保存，但还没有填 API Key，翻译会失败。', 'bad');
}

// 恢复默认：只填进表单，确认后点「保存」才生效（可以「放弃更改」反悔）。
// 只重置翻译 / 显示设置：不切走当前服务商，也不动已保存的地址 / Key / 模型和自定义服务商
$('reset').addEventListener('click', () => {
  currentCfg = mergeConfig(currentCfg, {
    ...DEFAULTS,
    currentProvider: currentCfg.currentProvider,
    customProviders: (currentCfg && currentCfg.customProviders) || [],
    // 自定义语言是用户数据，恢复默认只恢复翻译 / 显示设置，不能把它清掉。
    customLanguages: draftLanguages
  });
  applyConfig(currentCfg);
  updateDirty();
  setResult($('saveResult'), '已填入默认值，点「保存」后生效');
});

// 悬浮窗拖拽位置：恢复成「位置」里的贴边默认值（立即生效，和导入 / 测试连接一样直接落盘）
fields.dockPosReset.addEventListener('click', async () => {
  fields.dockPosReset.disabled = true;
  try {
    // 只改了悬浮窗位置：表单里还没保存的改动保留（settleSaved 以当前已保存表单为基线）
    await queueSave(async () => {
      const base = clone(savedForm || readForm());
      settleSaved(await saveConfig({ dockPos: null }), base);
    });
    setResult($('saveResult'), '悬浮窗位置已恢复默认', 'ok');
  } catch (err) {
    fields.dockPosReset.disabled = false;
    setResult($('saveResult'), err.message, 'bad');
  }
});

$('test').addEventListener('click', async () => {
  const btn = $('test');
  btn.disabled = true;
  setResult($('testResult'), '测试中…');
  try {
    await queueSave(async () => {
      const base = readForm();
      settleSaved(await saveConfig(configFormPatch(savedForm || {}, base)), base);
    });
    const res = await new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({ type: 'test' }, (r) => {
        const err = chrome.runtime.lastError;
        if (err) reject(new Error(err.message));
        else resolve(r);
      });
    });
    if (res && res.ok && res.reasoning) {
      showTestBanner('warn', res.ms, '这个模型带"思考"过程：每批都要先想一阵再输出，整页翻译会慢很多。建议换成不带思考的模型，或在服务商那边关闭思考模式。');
    } else if (res && res.ok) {
      showTestBanner('ok', res.ms, res.sample || '');
    } else {
      showTestBanner('bad', null, (res && res.error) || '未知错误');
    }
  } catch (err) {
    showTestBanner('bad', null, err.message);
  }
  btn.disabled = false;
});

// 测试连接的结果横幅：状态 + 耗时胶囊 + 当前协议 / 模型 + 译文样例（或错误详情，可选中复制）
function showTestBanner(kind, ms, detail) {
  const node = $('testResult');
  setResult(node, '', kind === 'ok' ? 'ok' : 'bad');
  node.textContent = '';
  node.classList.add('test-banner');
  node.dataset.kind = kind;
  const head = document.createElement('span');
  head.className = 'tb-head';
  const title = document.createElement('span');
  title.className = 'tb-title';
  title.textContent = kind === 'bad' ? '连接失败' : kind === 'warn' ? '连接正常，但较慢' : '连接正常';
  head.appendChild(title);
  if (ms != null) {
    const badge = document.createElement('span');
    badge.className = 'tb-badge';
    badge.textContent = ms + ' ms';
    head.appendChild(badge);
  }
  // 协议和模型各一枚标签（分开放：协议名是界面文案，切英文时能单独翻译）
  const model = fields.model.value.trim();
  const engine = (engineList().find((e) => e.id === fields.engine.value) || {}).label || '';
  if (kind !== 'bad') {
    [engine, model].filter(Boolean).forEach((text) => {
      const tag = document.createElement('span');
      tag.className = 'tb-tag';
      tag.textContent = text;
      head.appendChild(tag);
    });
  }
  node.appendChild(head);
  if (detail) {
    const body = document.createElement('span');
    body.className = 'tb-detail';
    // 失败详情来自 describeError()（固定中文消息 + 服务商原文）。这里写中文原文，由 applyI18n 的
    // MutationObserver 按词典 / 模式翻译（与其它状态文案一致），切回中文时还能从缓存的原文恢复；
    // 错误模式只翻固定消息，括号里的服务商技术细节保持原样。
    body.textContent = detail;
    node.appendChild(body);
  }
}

// ---------------- 翻译缓存 ----------------
function askBackground(msg) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(msg, (res) => {
      void chrome.runtime.lastError; // 后台没起来时别在控制台报未检查的错误
      resolve(res);
    });
  });
}

function formatBytes(n) {
  if (n == null) return '—';
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB';
  return (n / 1024 / 1024).toFixed(1) + ' MB';
}

async function renderCacheStats() {
  const node = $('cacheStats');
  const res = await askBackground({ type: 'cache:stats' });
  if (!res || !res.ok) {
    setResult(node, '读取失败：' + ((res && res.error) || '后台没有响应'), 'bad');
    return;
  }
  const { memory, disk, hits, misses } = res.stats;
  const used = res.bytesInUse || {};
  // 有浏览器实际占用就显示实际值，没有（旧版浏览器的 session 区）就显示估算值
  const memBytes = used.session != null ? used.session : memory.bytes;
  const diskBytes = used.local != null ? used.local : disk.bytes;
  const lookups = hits + misses;
  renderCacheMeters($('cacheMeters'), [
    { label: '会话缓存', value: memory.entries + ' · ' + formatBytes(memBytes), cap: formatBytes(memory.maxBytes), ratio: memBytes / (memory.maxBytes || 1) },
    { label: '磁盘缓存', value: disk.entries + ' · ' + formatBytes(diskBytes), cap: formatBytes(disk.maxBytes), ratio: diskBytes / (disk.maxBytes || 1) },
    { label: '命中率', value: lookups ? Math.round((hits / lookups) * 100) + '%' : '—', cap: lookups ? hits + ' / ' + lookups : '', big: true }
  ]);
  node.textContent =
    '本次会话：' + memory.entries + ' 条 · ' + formatBytes(memBytes) +
    '（上限 ' + memory.maxEntries + ' 条 / ' + formatBytes(memory.maxBytes) + '）　' +
    '磁盘：' + disk.entries + ' 条 · ' + formatBytes(diskBytes) + '（上限 ' + formatBytes(disk.maxBytes) + '）　' +
    '命中率：' + (lookups ? Math.round((hits / lookups) * 100) + '%（' + hits + ' / ' + lookups + '）' : '—');
  node.classList.remove('ok', 'bad');
}

// 缓存的三张指标卡：会话 / 磁盘（带容量条）+ 命中率（大号数字）
function renderCacheMeters(box, items) {
  box.textContent = '';
  items.forEach((item) => {
    const tile = document.createElement('span');
    tile.className = 'meter' + (item.big ? ' is-big' : '');
    const label = document.createElement('span');
    label.className = 'meter-label';
    label.textContent = item.label;
    const value = document.createElement('span');
    value.className = 'meter-value';
    value.textContent = item.value;
    tile.append(label, value);
    if (item.ratio != null) {
      const bar = document.createElement('span');
      bar.className = 'meter-bar';
      const fill = document.createElement('span');
      fill.style.width = Math.max(2, Math.min(100, Math.round(item.ratio * 100))) + '%';
      bar.appendChild(fill);
      tile.appendChild(bar);
    }
    if (item.cap) {
      const cap = document.createElement('span');
      cap.className = 'meter-cap';
      cap.textContent = item.cap;
      tile.appendChild(cap);
    }
    box.appendChild(tile);
  });
  box.hidden = false;
}

$('refreshCache').addEventListener('click', renderCacheStats);

$('clearCache').addEventListener('click', async () => {
  await askBackground({ type: 'cache:clear' });
  setResult($('cacheResult'), '翻译缓存已清空', 'ok');
  renderCacheStats();
});

// ---------------- 配置导出 / 导入 ----------------
$('restoreMigration').addEventListener('click', async () => {
  try {
    const info = await chrome.runtime.sendMessage({ type: 'config:recoveryInfo' });
    if (!info.ok) throw new Error(info.error);
    if (!info.recovery.available) { setResult($('cfgResult'), '没有可恢复的升级前配置。'); return; }
    if (!confirm(t('恢复最近一次升级前的设置？建议先导出当前配置。书库不受影响；备份不含密钥，接口地址不同的服务商需要重新填写 Key。'))) return;
    const result = await chrome.runtime.sendMessage({ type: 'config:restoreMigration' });
    if (!result.ok) throw new Error(result.error);
    applyConfig(result.config);
    setResult($('cfgResult'), '已恢复升级前设置，请检查接口配置并测试连接。', 'ok');
  } catch (err) { setResult($('cfgResult'), '恢复失败：' + err.message, 'bad'); }
});
// 用途：换电脑、或换扩展 ID（品牌改名、目录改名）时，把配置整份搬过去，
// 不用重新填 Key 和各项设置。
// 解析与校验在 lib/config.js 的 pickImportedConfig 里（纯函数，可被 node 直接测试）。
function buildExport(includeKey) {
  const cfg = { ...currentCfg };
  ['authPaused', 'credentialRevision', 'credentialsRevision', '_storageRevision', 'keyMigrationPending', 'keyMigrationProviders'].forEach((key) => { delete cfg[key]; });
  // Key 藏在每个服务商的配置里：导出时逐个处理
  cfg.providerConfig = {};
  Object.keys(currentCfg.providerConfig || {}).forEach((id) => {
    const one = { ...(currentCfg.providerConfig[id] || {}) };
    if (!includeKey) delete one.apiKey;
    cfg.providerConfig[id] = one;
  });
  return {
    app: IMPORT_APP,
    schema: IMPORT_SCHEMA,
    exportedAt: localIso(new Date()),
    extensionVersion: chrome.runtime.getManifest().version,
    config: cfg
  };
}

$('exportCfg').addEventListener('click', () => {
  try {
    if (!glossaryEditor.validate()) throw new Error('术语说明有错误，改好再保存');
    const includeKey = $('exportKey').checked;
    const payload = buildExport(includeKey);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    // 文件名用本地时间：UTC 会让人误判"这是凌晨导出的"
    const stamp = localIso(new Date()).slice(0, 19).replace(/[:T]/g, '-');
    const a = document.createElement('a');
    a.href = url;
    a.download = 'rimefox-config-' + stamp + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    setResult(
      $('cfgResult'),
      includeKey
        ? '已导出（含 API Key，用完请删除这个文件）'
        : '已导出（不含 API Key，迁移后需要手动填 Key）',
      'ok'
    );
  } catch (err) {
    setResult($('cfgResult'), '导出失败：' + err.message, 'bad');
  }
});

$('importCfg').addEventListener('click', () => {
  $('importFile').value = '';
  $('importFile').click();
});

$('importFile').addEventListener('change', async (event) => {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  try {
    const text = await file.text();
    let raw;
    try {
      raw = JSON.parse(text);
    } catch (err) {
      throw new Error('不是合法的 JSON 文件');
    }

    const parsed = pickImportedConfig(raw, {
      currentLanguages: (currentCfg && currentCfg.customLanguages) || []
    });
    let patch = parsed.config;
    const insecure = Object.keys(patch.providerConfig || {}).find((id) => {
      const one = patch.providerConfig[id];
      return one && isInsecureRemoteEndpoint(one.baseUrl);
    });
    if (insecure && !confirm(t('导入的配置里服务商「' + insecure + '」使用明文 HTTP，API Key 会在网络上明文传输。仍要导入吗？'))) return;
    const keyReset = clearImportedProviderKeys(patch, currentCfg);
    patch = keyReset.patch;
    const clearedKeys = keyReset.cleared;
    // 语言按 id 合并：文件里的同 id 语言更新，本机独有的语言保留，不因一次导入被清掉。
    let droppedLanguages = 0;
    if (patch.customLanguages) {
      const beforeIds = new Set(
        ((currentCfg && currentCfg.customLanguages) || []).concat(patch.customLanguages).map((one) => one.id)
      );
      const merged = mergeCustomLanguageLists((currentCfg && currentCfg.customLanguages) || [], patch.customLanguages);
      droppedLanguages = Array.from(beforeIds).filter((id) => !merged.some((one) => one.id === id)).length;
      patch.customLanguages = merged;
    }
    if (patch.glossary) patch.glossary = mergeGlossaryEntries((currentCfg && currentCfg.glossary) || [], patch.glossary, { noteUpdates: parsed.glossaryNoteUpdates, replace: true });
    // 自定义服务商按列表决定去留：补进本机已有的，不让导入顺带删掉它们
    if (patch.customProviders) {
      patch.customProviders = mergeCustomProviderLists((currentCfg && currentCfg.customProviders) || [], patch.customProviders);
    }
    // 导入就是用文件内容替换设置：保存后按结果整页回填（排在其它保存之后，不和它们交错）
    const next = await queueSave(async () => {
      const result = await saveConfig(patch);
      rememberSaved(result);
      currentCfg = result;
      applyConfig(result);
      markSaved(result);
      return result;
    });
    renderBrowserShortcut();
    // applyConfig 已把导入后的当前服务商填进表单：有地址和 Key 就刷新模型列表
    // （以前读的是 v5 之前的扁平字段 next.baseUrl / next.apiKey，迁移后永远是空的，这一步从来没跑过）
    if (fields.baseUrl.value && fields.apiKey.value) fetchModels();

    let msg = '已导入 ' + Object.keys(patch).length + ' 项设置';
    // 自定义目标语言在合并 / 清洗后可能不可用：明确告诉用户回退到了哪里，不能静默变成空值。
    if (patch.targetLang && next.targetLang !== patch.targetLang) {
      msg += '；目标语言不可用，已回到' + (languageSelectItems().find((x) => x.value === next.targetLang) || {}).label;
    }
    if (droppedLanguages > 0) {
      msg += '；' + droppedLanguages + ' 个自定义语言因重名或数量上限未导入';
    }
    if (parsed.rejected.length) {
      msg += '；' + parsed.rejected.length + ' 项取值不合法已忽略（' + parsed.rejected.join('、') + '）';
    }
    const importedKey = Object.keys(patch.providerConfig || {}).some(
      (id) => patch.providerConfig[id] && patch.providerConfig[id].apiKey
    );
    if (!importedKey) msg += '（文件里没有 API Key，请手动填）';
    if (clearedKeys.length) msg += '；' + clearedKeys.join('、') + ' 的接口地址已改变，原 Key 已清除，请重新填写';
    setResult($('cfgResult'), msg, parsed.rejected.length ? 'bad' : 'ok');
  } catch (err) {
    setResult($('cfgResult'), '导入失败：' + err.message, 'bad');
  }
});

// 自定义语言：表单内增删改，点「保存」才写入配置。
$('customLangSave').addEventListener('click', saveCustomLanguage);
$('customLangCancel').addEventListener('click', () => {
  resetCustomLanguageForm();
  languageResult(t('已取消编辑'));
});
fields.customLangName.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    saveCustomLanguage();
  }
});
fields.funIntensity.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-intensity]');
  if (!button) return;
  renderIntensity(button.dataset.intensity);
  scheduleDirty();
});

init().catch((err) => {
  // 仍然抛出：未捕获异常计数照常能发现初始化失败
  document.documentElement.dataset.optionsInitError = String((err && err.message) || err).slice(0, 200);
  // 读不到配置时表单还是 HTML 默认值：明确提示，不让人对着一张假表单改设置
  try { setResult($('saveResult'), String((err && err.message) || err), 'bad'); } catch (_) { /* 页面结构不完整 */ }
  throw err;
});
