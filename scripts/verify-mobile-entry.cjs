const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

// Exercise the actual modal/keypad lifecycle with isolated hooks and no ledger.
// This validates layout transitions and handlers, not a browser's visual geometry.
const instances = new Map();
const timers = [];
let activeInstance;
let cursor;
let dismissed = 0;
const saved = [];
const context = {
  isAddModalVisible: true,
  editingTransaction: null,
  categories: [{ id: 'food', name: '餐饮', icon: 'restaurant-outline', type: 'expense', color: '#FF0', sortOrder: 0 }],
  templates: [],
  triggerHaptic() {},
  closeAddModal() { context.isAddModalVisible = false; },
  addNewTransaction(value) { saved.push(value); },
  setCurrentYearMonth() {},
};
const React = {
  createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
  useState(initial) {
    const state = activeInstance;
    const index = cursor++;
    if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial;
    return [state[index], value => { state[index] = typeof value === 'function' ? value(state[index]) : value; }];
  },
  useEffect(callback, dependencies) {
    const state = activeInstance;
    const index = cursor++;
    if (!state[index] || dependencies.some((value, offset) => value !== state[index][offset])) {
      state[index] = dependencies;
      callback();
    }
  },
};
const native = Object.fromEntries(['View', 'Text', 'TouchableOpacity', 'TextInput', 'ScrollView', 'Modal', 'KeyboardAvoidingView'].map(name => [name, name]));
native.StyleSheet = { create: value => value, hairlineWidth: 1 };
native.Keyboard = { dismiss() { dismissed++; } };
native.Platform = { OS: 'ios' };
const modules = new Map();
function load(file) {
  if (modules.has(file)) return modules.get(file);
  const exports = {};
  modules.set(file, exports);
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, {
    exports,
    Date,
    setTimeout: callback => { timers.push(callback); return timers.length; },
    clearTimeout() {},
    require(specifier) {
      if (specifier === 'react') return React;
      if (specifier === 'react-native') return native;
      if (specifier === 'react-native-safe-area-context') return { SafeAreaView: 'SafeAreaViewWithInsets' };
      if (specifier === '@expo/vector-icons/Ionicons') return 'Icon';
      if (specifier.endsWith('BookkeepingContext')) return { useBookkeeping: () => context };
      const target = path.resolve(path.dirname(file), specifier);
      return load(fs.existsSync(target + '.tsx') ? target + '.tsx' : target + '.ts');
    },
  }, { filename: file });
  return exports;
}
function render(id, component, props = {}) {
  if (!instances.has(id)) instances.set(id, []);
  activeInstance = instances.get(id);
  cursor = 0;
  return component(props);
}
function nodes(node) {
  if (!node || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(nodes);
  return [node, ...nodes(node.children)];
}
function find(tree, predicate) {
  const result = nodes(tree).find(predicate);
  assert.ok(result, 'Expected component/control was not rendered');
  return result;
}
const { AddTransactionModal } = load(path.resolve(__dirname, '../src/components/add/AddTransactionModal.tsx'));
let modal;
let keypadElement;
let keypad;
function renderEntry() {
  modal = render('modal', AddTransactionModal);
  while (timers.length) timers.shift()();
  modal = render('modal', AddTransactionModal);
  keypadElement = find(modal, node => node.type?.name === 'SharkKeypad');
  keypad = render(`keypad:${keypadElement.props.key}`, keypadElement.type, keypadElement.props);
}
function press(label) {
  find(keypad, node => node.props.accessibilityLabel === label).props.onPress();
  renderEntry();
}
renderEntry();
assert.equal(modal.props.presentationStyle, 'fullScreen');
assert.ok(nodes(modal).some(node => node.type === 'SafeAreaViewWithInsets'));
assert.equal(find(modal, node => node.type === 'KeyboardAvoidingView').props.behavior, 'padding');
press('数字 1'); press('数字 2');
find(keypad, node => node.props.accessibilityLabel === '备注').props.onChangeText('旋转屏幕保留草稿');
renderEntry();
const initialKey = keypadElement.props.key;
const body = () => find(modal, node => node.type === 'ScrollView' && typeof node.props.onLayout === 'function');
body().props.onLayout({ nativeEvent: { layout: { height: 300 } } });
renderEntry();
assert.equal(body().props.scrollEnabled, true, 'Short/landscape viewport must allow scrolling to the save key');
assert.equal(find(modal, node => node.type?.name === 'CategoryGrid').props.scrollEnabled, false);
assert.equal(keypadElement.props.key, initialKey, 'Height changes must not remount the keypad');
const dateLabel = find(keypad, node => String(node.props.accessibilityLabel).startsWith('记账日期 ')).props.accessibilityLabel;
press(dateLabel);
assert.ok(dismissed > 0);
modal.props.onRequestClose();
renderEntry();
assert.equal(context.isAddModalVisible, true, 'Back/Escape should close the calendar before the transaction draft');
assert.ok(!nodes(modal).some(node => node.type?.name === 'TransactionDatePicker'));
press(dateLabel);
const picker = find(modal, node => node.type?.name === 'TransactionDatePicker');
assert.ok(!nodes(body()).includes(picker), 'Calendar must be outside the scrolling keypad and constrained by the modal content');
const calendar = render('calendar', picker.type, picker.props);
assert.equal(calendar.props.style.top, 0);
assert.equal(calendar.props.style.bottom, 0);
find(calendar, node => node.props.accessibilityLabel === '选择昨天').props.onPress();
renderEntry();
const selectedDate = keypadElement.props.date;
body().props.onLayout({ nativeEvent: { layout: { height: 700 } } });
renderEntry();
assert.equal(body().props.scrollEnabled, false);
assert.equal(find(modal, node => node.type?.name === 'CategoryGrid').props.scrollEnabled, true);
assert.equal(keypadElement.props.key, initialKey);
const remark = find(keypad, node => node.props.accessibilityLabel === '备注');
assert.equal(remark.props.style.fontSize, 16, 'Avoid Safari input zoom from text smaller than 16px');
assert.equal(remark.props.value, '旋转屏幕保留草稿');
remark.props.onSubmitEditing();
assert.ok(dismissed > 1);
find(keypad, node => node.props.accessibilityLabel === '保存账单').props.onPress();
assert.equal(saved.length, 1);
assert.equal(saved[0].amount, 12);
assert.equal(saved[0].remark, '旋转屏幕保留草稿');
assert.equal(saved[0].date, selectedDate);
console.log('PASS: full-screen safe-area modal, compact scrolling, external calendar, and amount/remark/date retained across height changes');
