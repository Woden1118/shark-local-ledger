const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

// Exercise pressAmountKey and SharkKeypad edit-mode amount replacement in isolation.
let state = [];
let cursor = 0;
let saved = [];
let props = {};

const React = {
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
  useEffect(callback, dependencies) {
    const index = cursor++;
    if (!state[index] || dependencies.some((value, offset) => value !== state[index][offset])) {
      state[index] = dependencies;
      callback();
    }
  },
};

const native = Object.fromEntries(['View', 'Text', 'TouchableOpacity', 'TextInput', 'ScrollView'].map(name => [name, name]));
native.StyleSheet = { create: value => value, hairlineWidth: 1 };
native.Platform = { OS: 'ios' };
native.useWindowDimensions = () => ({ width: 390, height: 844 });
native.Keyboard = { dismiss() {} };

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
    Date,
    setTimeout: callback => { callback(); return 0; },
    require: specifier => {
      if (specifier === 'react') return React;
      if (specifier === 'react-native') return native;
      if (specifier === '@expo/vector-icons/Ionicons') return 'Icon';
      if (specifier.endsWith('BookkeepingContext')) return { useBookkeeping: () => ({ triggerHaptic() {} }) };
      const target = path.resolve(path.dirname(file), specifier);
      return load(fs.existsSync(target + '.tsx') ? target + '.tsx' : target + '.ts');
    },
  }, { filename: file });
  return exports;
}

const { pressAmountKey } = load(path.resolve(__dirname, '../src/utils/amountEntry.ts'));
const { SharkKeypad } = load(path.resolve(__dirname, '../src/components/add/SharkKeypad.tsx'));

// Unit assertions for pressAmountKey with replaceExisting.
const keyResult = (expression, key, replaceExisting) => ({ ...pressAmountKey(expression, key, replaceExisting) });
assert.deepEqual(keyResult('12.34', '5', true), { expression: '5', error: '' });
assert.deepEqual(keyResult('12.34', '0', true), { expression: '0', error: '' });
assert.deepEqual(keyResult('12.34', '.', true), { expression: '0.', error: '' });
assert.deepEqual(keyResult('12.34', '+', true), { expression: '12.34+', error: '' });
assert.deepEqual(keyResult('12.34', '-', true), { expression: '12.34-', error: '' });
assert.deepEqual(keyResult('12.34', '⌫', true), { expression: '12.3', error: '' });
assert.deepEqual(keyResult('12.34', '清除', true), { expression: '0', error: '' });
assert.deepEqual(keyResult('8', '5', false), { expression: '85', error: '' });

let tree;
function render() {
  cursor = 0;
  tree = SharkKeypad({
    date: '2026-12-17',
    onOpenDatePicker() {},
    onSave: (...args) => { saved.push(args); return true; },
    ...props,
  });
}
function nodes(node) {
  if (arguments.length === 0) node = tree;
  if (!node || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(child => nodes(child));
  return [node, ...nodes(node.children)];
}
function click(label) {
  const node = nodes().find(item => item.props?.accessibilityLabel === label);
  assert.ok(node, `Missing control: ${label}`);
  node.props.onPress();
  render();
}
function field(label) {
  return nodes().find(item => item.props?.accessibilityLabel === label);
}
function amount() {
  return nodes().find(item => item.props?.testID === 'entry-amount').children[0];
}
function fresh(nextProps = {}) {
  state = [];
  saved = [];
  props = nextProps;
  render();
}
function pressDigits(value) {
  for (const ch of value) click(ch === '.' ? '小数点' : `数字 ${ch}`);
}

// 1. Editing an existing amount replaces it directly on first digit, then appends normally.
fresh({ isEditing: true, initialAmount: 12.34 });
assert.equal(amount(), '12.34');
pressDigits('56.78');
assert.equal(amount(), '56.78');
click('保存账单');
assert.equal(saved[0][0], 56.78);

// 2. Editing a single-digit amount with the same leading digit still unlocks subsequent digits.
fresh({ isEditing: true, initialAmount: 5 });
pressDigits('50');
assert.equal(amount(), '50');
click('保存账单');
assert.equal(saved[0][0], 50);

// 3. Starting replacement with a decimal point starts from 0.x.
fresh({ isEditing: true, initialAmount: 12.34 });
pressDigits('.5');
assert.equal(amount(), '0.5');
click('保存账单');
assert.equal(saved[0][0], 0.5);

// 4. Starting replacement with 0 resets to 0.00 before decimal or next digit.
fresh({ isEditing: true, initialAmount: 12.34 });
click('数字 0');
assert.equal(amount(), '0.00');
pressDigits('.8');
assert.equal(amount(), '0.8');
click('保存账单');
assert.equal(saved[0][0], 0.8);

fresh({ isEditing: true, initialAmount: 12.34 });
click('数字 0');
click('数字 7');
assert.equal(amount(), '7');

// 5. Operators (+ / -) keep the original amount for incremental adjustment.
fresh({ isEditing: true, initialAmount: 12.34 });
click('加号');
pressDigits('5');
assert.equal(amount(), '12.34+5');
click('保存账单');
assert.equal(saved[0][0], 17.34);

fresh({ isEditing: true, initialAmount: 12.34 });
click('减号');
pressDigits('2.34');
assert.equal(amount(), '12.34-2.34');
click('保存账单');
assert.equal(saved[0][0], 10);

// 6. Backspace fine-tunes the existing amount instead of wiping it on the following digit.
fresh({ isEditing: true, initialAmount: 12.34 });
click('删除一位');
assert.equal(amount(), '12.3');
click('数字 5');
assert.equal(amount(), '12.35');
click('保存账单');
assert.equal(saved[0][0], 12.35);

// 7. Long-press clear still resets to 0.00 cleanly.
fresh({ isEditing: true, initialAmount: 12.34 });
field('删除一位').props.onLongPress();
render();
assert.equal(amount(), '0.00');
pressDigits('9');
assert.equal(amount(), '9');

// 8. Editing only remark without pressing keypad preserves original amount; typing afterwards still replaces.
fresh({ isEditing: true, initialAmount: 12.34, initialRemark: '午餐' });
field('备注').props.onChangeText('晚餐');
render();
assert.equal(amount(), '12.34');
click('保存账单');
assert.equal(saved[0][0], 12.34);
assert.equal(saved[0][1], '晚餐');

fresh({ isEditing: true, initialAmount: 12.34, initialRemark: '午餐' });
field('备注').props.onChangeText('晚餐');
render();
pressDigits('9.5');
assert.equal(amount(), '9.5');
click('保存账单');
assert.equal(saved[0][0], 9.5);

// 9. New entry (non-editing) keeps existing behavior.
fresh({ isEditing: false, initialAmount: 25 });
click('数字 5');
assert.equal(amount(), '255');

console.log('PASS: edit-mode direct amount replacement, same-digit/decimal/zero starts, +/- adjustment, backspace fine-tune and non-edit preservation');
