const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
// Exercise real keypad handlers without a browser or the user's ledger.
let state = [], cursor = 0, saved = [], selectedDate = '2024-02-29', pickerOpened = false;
const React = {
  createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
  useState: (initial) => {
    const index = cursor++;
    if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial;
    return [state[index], value => { state[index] = typeof value === 'function' ? value(state[index]) : value; }];
  },
};
const native = Object.fromEntries(['View','Text','TouchableOpacity','TextInput','ScrollView'].map(name => [name,name]));
native.StyleSheet = { create: value => value, hairlineWidth: 1 };
native.Keyboard = { dismiss() {} };
const cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file);
  const exports = {};
  cache.set(file, exports);
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, { exports, Date, require: specifier => {
    if (specifier === 'react') return React;
    if (specifier === 'react-native') return native;
    if (specifier === '@expo/vector-icons/Ionicons') return 'Icon';
    if (specifier.endsWith('BookkeepingContext')) return { useBookkeeping: () => ({ triggerHaptic() {} }) };
    let target = path.resolve(path.dirname(file), specifier);
    return load(fs.existsSync(target + '.tsx') ? target + '.tsx' : target + '.ts');
  } }, { filename: file });
  return exports;
}
const { SharkKeypad } = load(path.resolve(__dirname, '../src/components/add/SharkKeypad.tsx'));
let tree;
function render() {
  cursor = 0;
  tree = SharkKeypad({ date: selectedDate, onOpenDatePicker: () => { pickerOpened = true; }, onSave: (...args) => saved.push(args) });
}
function nodes(node = tree) {
  if (!node || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(child => nodes(child));
  return [node, ...nodes(node.children)];
}
function click(label) {
  const node = nodes().find(node => node.props?.accessibilityLabel === label);
  assert.ok(node, `Missing control: ${label}`);
  node.props.onPress(); render();
}
render();
click('保存账单');
assert.ok(nodes().some(node => node.props?.accessibilityRole === 'alert'));
assert.equal(saved.length, 0);
click('数字 1'); click('数字 2');
click(`记账日期 ${selectedDate}，打开日历`);
assert.ok(pickerOpened, 'Date control must open the calendar in the transaction modal');
selectedDate = '2025-01-01'; render();
click('保存账单');
assert.deepEqual(saved[0], [12, '', '2025-01-01'], 'Selecting a calendar date must preserve the amount');
state = []; saved = []; render();
for (const digit of '10000000000000000000000') click(`数字 ${digit}`);
click('加号'); click('数字 1'); click('计算结果'); click('计算结果');
assert.ok(nodes().some(node => node.props?.accessibilityRole === 'alert'));
assert.equal(saved.length, 0, 'Oversized calculation must never become a scientific-notation operand and save the wrong amount');
assert.ok(!JSON.stringify(tree).includes('1e+22'));
click('加号');
assert.ok(nodes().some(node => node.props?.accessibilityRole === 'alert'), 'Chained calculation must reject oversized results too');
console.log('PASS: visible invalid-amount feedback, calendar date persistence, preserved amount and oversized calculation rejection');
