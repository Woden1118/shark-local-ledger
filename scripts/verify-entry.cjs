const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
// Exercise real keypad handlers without a browser or the user's ledger.
let state = [], cursor = 0, saved = [], selectedDate = '2024-02-29', pickerOpened = false;
let props = {};
const React = {
  createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
  useRef: initial => { const i=cursor++; return state[i] ??= { current: initial }; },
  useState: (initial) => {
    const index = cursor++;
    if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial;
    return [state[index], value => { state[index] = typeof value === 'function' ? value(state[index]) : value; }];
  },
  useEffect(callback, dependencies) {
    const index = cursor++;
    if (!state[index] || dependencies.some((value, offset) => value !== state[index][offset])) {
      state[index] = dependencies;
      callback();
    }
  },
};
const native = Object.fromEntries(['View','Text','TouchableOpacity','TextInput','ScrollView'].map(name => [name,name]));
native.StyleSheet = { create: value => value, hairlineWidth: 1 };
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
  vm.runInNewContext(code, { exports, Date, setTimeout: callback => { callback(); return 0; }, require: specifier => {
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
  tree = SharkKeypad({ date: selectedDate, onOpenDatePicker: () => { pickerOpened = true; }, onSave: (...args) => { saved.push(args); return true; }, ...props });
}
function nodes(node) {
  if (arguments.length === 0) node = tree;
  if (!node || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(child => nodes(child));
  return [node, ...nodes(node.children)];
}
function click(label) {
  const node = nodes().find(node => node.props?.accessibilityLabel === label);
  assert.ok(node, `Missing control: ${label}`);
  node.props.onPress(); render();
}
function field(label) { return nodes().find(node => node.props?.accessibilityLabel === label); }
function amount() { return nodes().find(node => node.props?.testID === 'entry-amount').children[0]; }
function fresh(nextProps = {}) { state = []; saved = []; props = nextProps; render(); }
function openOptions() {
  field('备注').props.onFocus(); render();
  if (!field('记账标签')) click('更多记账选项');
}
function longPressDelete() { field('删除一位').props.onLongPress(); render(); }

fresh();
assert.equal(amount(), '0.00');
assert.equal(nodes().filter(node => node.props?.accessibilityRole === 'button' && node.props?.accessibilityLabel === '保存账单').length, 1);
assert.ok(!field('保存并继续记账') && !field('存为常用') && !field('记账标签'), 'Extra entry actions stay out of the primary keypad');
click('保存账单');
assert.ok(nodes().some(node => node.props?.accessibilityRole === 'alert'));
assert.equal(saved.length, 0);
click('数字 1'); click('数字 2'); click('删除一位');
assert.equal(amount(), '1', 'The bottom-row backspace deletes one digit');
click('数字 2');
click(`键盘选择日期 ${selectedDate}`);
assert.ok(pickerOpened, 'The only date control opens the date picker');
assert.equal(saved.length, 0, 'Opening the date picker must not save the entry');
selectedDate = '2025-01-01'; render();
click('保存账单');
assert.deepEqual(saved[0], [12, '', '2025-01-01', false, false], 'Selecting a date preserves the amount');
click('保存账单');
assert.equal(saved.length, 1, 'A second Complete press must not create a duplicate');

fresh();
for (const digit of '99999999999999999999999') click(`数字 ${digit}`);
click('加号'); click('数字 1'); click('保存账单');
assert.ok(nodes().some(node => node.props?.accessibilityRole === 'alert'));
assert.equal(saved.length, 0, 'Oversized calculations never save');
assert.ok(!JSON.stringify(tree).includes('1e+22'));
longPressDelete();
assert.equal(amount(), '0.00', 'Long-press backspace clears the entire expression');
click('数字 0'); click('小数点'); click('数字 1'); click('加号'); click('数字 0'); click('小数点'); click('数字 2');
click('保存账单');
assert.equal(saved[0][0], 0.3, 'Complete calculates and saves exactly in cents without a separate equals action');
fresh();
click('数字 1'); click('数字 2'); click('加号'); click('数字 3'); click('加号'); click('数字 5'); click('保存账单');
assert.equal(saved[0][0], 20, 'Repeated operators continue calculations in cents');
fresh();
click('数字 1'); click('减号'); click('数字 2'); click('保存账单');
assert.equal(saved.length, 0, 'Negative results cannot become transactions');
console.log('PASS: simple keypad, direct calculation/save, exact cents, date retention, clear/backspace, invalid and duplicate submissions');

// Auxiliary actions remain available only after opening the note options.
const draftChanges = [];
fresh({ onDraftChange: draft => draftChanges.push({ ...draft }) });
assert.deepEqual(draftChanges.at(-1), { expression: '0', saveAsTemplate: false });
click('数字 2'); click('加号');
assert.equal(draftChanges.at(-1).expression, '2+', 'Unfinished calculations remain tracked for exit protection');
click('数字 3');
openOptions();
assert.ok(!field('保存账单'), 'The keypad is hidden while editing a note');
click('存为常用');
assert.equal(draftChanges.at(-1).saveAsTemplate, true);
field('备注').props.onChangeText('  午餐  '); render();
const continueAction = field('保存并继续记账').props.onPress;
continueAction(); render();
continueAction(); render();
assert.equal(saved.length, 1, 'Rapid repeated continuation submits only one transaction');
assert.deepEqual(saved.at(-1), [5, '午餐', selectedDate, true, true]);
assert.deepEqual(draftChanges.at(-1), { expression: '0', saveAsTemplate: false });
assert.equal(amount(), '0.00');
assert.equal(field('备注').props.value, '');
assert.ok(!field('存为常用') && !field('保存并继续记账'), 'Continuation returns to the uncluttered keypad');
click('小数点'); click('数字 5'); openOptions(); click('保存并继续记账');
assert.equal(saved.length, 2);
assert.equal(saved[1][0], 0.5, 'A fresh amount unlocks the next transaction');

fresh({ saveError: '请先选择一个分类', onSave: () => false });
for (const digit of '999999999') click(`数字 ${digit}`);
assert.ok(nodes().some(node => node.props?.accessibilityRole === 'alert' && node.children[0].includes('金额过大')));
click('保存账单');
assert.ok(nodes().some(node => node.props?.accessibilityRole === 'alert' && node.children[0] === '请先选择一个分类'));
assert.equal(amount(), '99999999', 'Rejected save retains the amount for retry');
props = {}; render(); click('保存账单');
assert.equal(saved.length, 1, 'A failed save can be retried without retyping');

fresh();
let tagsBlurred = 0;
openOptions();
field('记账标签').props.ref.current = { blur: () => { tagsBlurred++; } };
click('完成备注');
assert.equal(tagsBlurred, 1, 'Finishing the note also releases the tag field focus');
assert.ok(nodes().some(node => node.props?.testID === 'amount-keypad'));
fresh({ isEditing: true }); openOptions();
assert.ok(!field('保存并继续记账'), 'Editing an existing transaction cannot create a second transaction via continuation');
console.log('PASS: hidden note options, template/draft tracking, continuation reset, retry and keyboard dismissal');
