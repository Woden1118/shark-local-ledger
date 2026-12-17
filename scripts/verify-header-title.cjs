const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

let state = [];
let cursor = 0;
let now = 10_000;
let dismissed = 0;
const alerts = [];
const preferenceUpdates = [];
const context = {
  currentYear: 2026,
  currentMonth: 12,
  monthlySummary: { totalIncome: 100, totalExpense: 50 },
  preferences: { hideAmounts: false, categorySort: 'recent', startDay: 1, accent: '#FFDF3F', reminderTime: '21:00', reminderEnabled: false, headerTitle: 'Woden 记账本' },
  updatePreferences(value) {
    preferenceUpdates.push({ ...value });
    context.preferences = { ...context.preferences, ...value };
  },
  triggerHaptic() {},
  money: value => Number(value).toFixed(2),
};

const React = {
  Fragment: 'Fragment',
  createElement: (type, nodeProps, ...children) => ({ type, props: nodeProps || {}, children }),
  useRef: initial => {
    const index = cursor++;
    return (state[index] ??= { current: initial });
  },
  useState: initial => {
    const index = cursor++;
    if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial;
    return [state[index], value => {
      state[index] = typeof value === 'function' ? value(state[index]) : value;
    }];
  },
};

const native = Object.fromEntries(['View', 'Text', 'TouchableOpacity', 'Pressable', 'TextInput'].map(name => [name, name]));
native.StyleSheet = { create: value => value, hairlineWidth: 1 };
native.Platform = { OS: 'web' };
native.Keyboard = { dismiss() { dismissed++; } };

class MockDate extends Date {
  static now() { return now; }
}

const cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file);
  const exports = {};
  cache.set(file, exports);
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, {
    exports,
    Date: MockDate,
    require: specifier => {
      if (specifier === 'react') return React;
      if (specifier === 'react-native') return native;
      if (specifier === 'react-native-safe-area-context') return { SafeAreaView: 'SafeAreaView' };
      if (specifier === '@expo/vector-icons/Ionicons') return 'Icon';
      if (specifier.endsWith('BookkeepingContext')) return { useBookkeeping: () => context };
      if (specifier.endsWith('AppDialog')) return { Alert: { alert: (...args) => alerts.push(args) } };
      const target = path.resolve(path.dirname(file), specifier);
      return load(fs.existsSync(target + '.tsx') ? target + '.tsx' : target + '.ts');
    },
  }, { filename: file });
  return exports;
}

const { DEFAULT_HEADER_TITLE, normalizeHeaderTitle, parsePreferences, mergeLedgerSetting } = load(path.resolve(__dirname, '../src/utils/advanced.ts'));
const { SharkHeader } = load(path.resolve(__dirname, '../src/components/common/SharkHeader.tsx'));

// 1. Preferences normalization and backup merge.
assert.equal(normalizeHeaderTitle(undefined), DEFAULT_HEADER_TITLE);
assert.equal(normalizeHeaderTitle('   '), DEFAULT_HEADER_TITLE);
assert.equal(normalizeHeaderTitle('  我的家庭\n账本  '), '我的家庭 账本');
assert.equal(Array.from(normalizeHeaderTitle('一二三四五六七八九十一二三四五六七八九十多余字')).length, 20);
assert.equal(normalizeHeaderTitle('🦈'.repeat(25)), '🦈'.repeat(20));
assert.equal(parsePreferences('{"hideAmounts":true}').headerTitle, DEFAULT_HEADER_TITLE);
assert.equal(parsePreferences('{"headerTitle":"旅行小账本","accent":"#A7E8CD"}').headerTitle, '旅行小账本');
const merged = JSON.parse(mergeLedgerSetting('ledger.preferences', JSON.stringify({ headerTitle: '旧表头' }), JSON.stringify({ headerTitle: '导入表头', hideAmounts: true })));
assert.equal(merged.headerTitle, '导入表头');
assert.equal(merged.hideAmounts, true);

// 2. SharkHeader double-tap inline editing lifecycle.
let tree;
function render() {
  cursor = 0;
  tree = SharkHeader({ onOpenMonthPicker() {}, onToggleSearch() {}, searchOpen: false });
}
function nodes(node) {
  if (arguments.length === 0) node = tree;
  if (!node || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(child => nodes(child));
  return [node, ...nodes(node.children)];
}
function byTestID(id) { return nodes().find(item => item.props?.testID === id); }
function byLabel(label) { return nodes().find(item => item.props?.accessibilityLabel === label); }
function tapTitle(deltaMs) {
  now += deltaMs;
  byTestID('home-header-title').props.onPress();
  render();
}

render();
assert.equal(byTestID('home-header-title').props.accessibilityLabel, DEFAULT_HEADER_TITLE);
assert.ok(!byTestID('home-header-title-input'));

// Single tap and slow second tap do not open editing.
tapTitle(0);
assert.ok(!byTestID('home-header-title-input'));
tapTitle(500);
assert.ok(!byTestID('home-header-title-input'));

// Double-tap within 400ms enters inline edit mode.
tapTitle(150);
let input = byTestID('home-header-title-input');
assert.ok(input, 'Double-tap should open the inline header input');
assert.equal(input.props.value, DEFAULT_HEADER_TITLE);

// Editing and submitting updates preferences and exits edit mode.
input.props.onChangeText('  家庭日常账本  ');
render();
byTestID('home-header-title-input').props.onSubmitEditing();
render();
assert.ok(!byTestID('home-header-title-input'));
assert.equal(byTestID('home-header-title').props.accessibilityLabel, '家庭日常账本');
assert.equal(preferenceUpdates.at(-1).headerTitle, '家庭日常账本');

// Double-tap then cancel with Escape does not persist changes.
tapTitle(500);
tapTitle(100);
byTestID('home-header-title-input').props.onChangeText('不应保存');
render();
const updatesBeforeCancel = preferenceUpdates.length;
byTestID('home-header-title-input').props.onKeyPress({ nativeEvent: { key: 'Escape' } });
render();
assert.ok(!byTestID('home-header-title-input'));
assert.equal(byTestID('home-header-title').props.accessibilityLabel, '家庭日常账本');
assert.equal(preferenceUpdates.length, updatesBeforeCancel);

// Double-tap then click Cancel button does not persist changes.
tapTitle(500);
tapTitle(100);
byTestID('home-header-title-input').props.onChangeText('取消测试');
render();
byLabel('取消修改表头').props.onPress();
render();
assert.ok(!byTestID('home-header-title-input'));
assert.equal(preferenceUpdates.length, updatesBeforeCancel);

// Double-tap then click Save button saves once, even if blur follows.
tapTitle(500);
tapTitle(100);
byTestID('home-header-title-input').props.onChangeText('我的小金库');
render();
const blurHandler = byTestID('home-header-title-input').props.onBlur;
byLabel('保存首页表头').props.onPress();
blurHandler();
render();
assert.ok(!byTestID('home-header-title-input'));
assert.equal(byTestID('home-header-title').props.accessibilityLabel, '我的小金库');
assert.equal(preferenceUpdates.length, updatesBeforeCancel + 1);

// Clearing the title restores the default header title on blur.
tapTitle(500);
tapTitle(100);
byTestID('home-header-title-input').props.onChangeText('   ');
render();
byTestID('home-header-title-input').props.onBlur();
render();
assert.equal(byTestID('home-header-title').props.accessibilityLabel, DEFAULT_HEADER_TITLE);
assert.equal(preferenceUpdates.at(-1).headerTitle, DEFAULT_HEADER_TITLE);

// Failed storage write alerts and keeps edit mode open for retry.
const originalUpdate = context.updatePreferences;
context.updatePreferences = () => { throw new Error('QuotaExceeded'); };
tapTitle(500);
tapTitle(100);
byTestID('home-header-title-input').props.onChangeText('重试标题');
render();
byLabel('保存首页表头').props.onPress();
render();
assert.equal(alerts.length, 1);
assert.ok(byTestID('home-header-title-input'), 'Input remains open on save error');
context.updatePreferences = originalUpdate;
render();
byLabel('保存首页表头').props.onPress();
render();
assert.equal(byTestID('home-header-title').props.accessibilityLabel, '重试标题');
assert.ok(dismissed > 0);

console.log('PASS: header title normalization, backup merge, double-tap inline edit, save/cancel/Escape/blur, empty reset and write-failure retry');
