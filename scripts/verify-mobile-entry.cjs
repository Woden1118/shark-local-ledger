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
const dialogs = [];
const context = {
  isAddModalVisible: true,
  editingTransaction: null,
  categories: [{ id: 'food', name: '餐饮', icon: 'restaurant-outline', type: 'expense', color: '#FF0', sortOrder: 0 }],
  templates: [],
  recentTransactions: [],
  saveTemplateFromTransaction() {},
  triggerHaptic() {},
  closeAddModal() { context.isAddModalVisible = false; },
  addNewTransaction(value) { saved.push(value); },
  setCurrentYearMonth() {},
};
const React = {
  createElement: (type, props, ...children) => ({ type, props: { ...(props || {}), ...(children.length ? { children: children.length === 1 ? children[0] : children } : {}) }, children }),
  useRef(initial) { const index=cursor++; return activeInstance[index] ??= { current: initial }; },
  useMemo(callback) { return callback(); },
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
const native = Object.fromEntries(['View', 'Text', 'TouchableOpacity', 'TextInput', 'ScrollView', 'Modal', 'KeyboardAvoidingView', 'FlatList'].map(name => [name, name]));
native.useWindowDimensions = () => ({ width: 390, height: 844 });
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
      if (specifier.endsWith('AppDialog')) return { Alert: { alert(title, message, buttons = []) { dialogs.push({ title, message, buttons }); } } };
      if (specifier.endsWith('BookkeepingContext')) return { useBookkeeping: () => context };
      if (specifier.endsWith('/database/db') || (specifier === './db' && file.includes('/src/database/'))) return {};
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
  // Flush the parent update reported by the keypad's draft effect.
  for (let pass = 0; pass < 2; pass++) {
    modal = render('modal', AddTransactionModal);
    while (timers.length) timers.shift()();
    modal = render('modal', AddTransactionModal);
    const formElement = find(modal, node => node.type?.name === 'TransactionEntryForm');
    modal.children = [render('form', formElement.type, formElement.props)];
    keypadElement = find(modal, node => node.type?.name === 'SharkKeypad');
    keypad = render(`keypad:${keypadElement.props.key}`, keypadElement.type, keypadElement.props);
  }
}
function press(label) {
  find(keypad, node => node.props.accessibilityLabel === label).props.onPress();
  renderEntry();
}
function openMore() {
  const grid = find(keypad, node => node.type?.name === 'CategoryGrid');
  if (grid.props.settingsAccessibilityLabel === '更多分类与常用') { grid.props.onOpenSettings(); renderEntry(); }
}
function openSettings() {
  openMore();
  find(keypad, node => node.type?.name === 'CategoryGrid').props.onOpenSettings(); renderEntry();
}
function openNoteOptions() {
  find(keypad, node => node.props.accessibilityLabel === '备注').props.onFocus(); renderEntry();
  if (!nodes(keypad).some(node => node.props.accessibilityLabel === '记账标签')) press('更多记账选项');
}
renderEntry();
assert.equal(modal.props.presentationStyle, 'fullScreen');
assert.ok(nodes(modal).some(node => node.type === 'SafeAreaViewWithInsets'));
assert.equal(find(modal, node => node.type === 'KeyboardAvoidingView').props.behavior, 'padding');
assert.equal(keypadElement.props.categoryName, '餐饮', 'A new entry selects the first available expense category for quick input');
assert.equal(find(keypad, node => node.props.testID === 'entry-amount').children[0], '0.00');
assert.ok(!nodes(modal).some(node => node.props.accessibilityLabel === '记账最近'), 'Secondary entry modes start collapsed');
find(keypad, node => node.type?.name === 'CategoryGrid').props.onSelectCategory(context.categories[0]); renderEntry();
press('数字 1'); press('数字 2');
find(keypad, node => node.props.accessibilityLabel === '备注').props.onChangeText('旋转屏幕保留草稿');
renderEntry();
const initialKey = keypadElement.props.key;
const categoryGrid = find(keypad, node => node.type?.name === 'CategoryGrid');
const gridTree = render('category-grid-settings', categoryGrid.type, categoryGrid.props);
find(gridTree, node => node.props.testID === 'category-grid-settings').props.onPress(); renderEntry();
assert.ok(nodes(modal).some(node => node.props.accessibilityLabel === '记账最近'));
openSettings();
find(modal, node => node.type?.name === 'CategorySettings').props.onClose(); renderEntry();
assert.equal(find(keypad, node => node.props.testID === 'entry-amount').children[0], '12');
assert.equal(find(keypad, node => node.props.accessibilityLabel === '备注').props.value, '旋转屏幕保留草稿');
const emptyGrid = render('category-grid-empty', categoryGrid.type, { ...categoryGrid.props, categories: [] });
assert.ok(nodes(emptyGrid).some(node => node.props.testID === 'category-grid-settings'), 'An empty category grid still offers category settings');
renderEntry();
assert.equal(find(keypad, node => node.type?.name === 'CategoryGrid').props.scrollEnabled, true);
assert.ok(nodes(keypad).some(node => node.props.testID === 'amount-keypad'));
assert.ok(nodes(keypad).some(node => node.props.accessibilityLabel === '保存账单'), 'Complete is part of the main numeric pad');
assert.ok(!nodes(keypad).some(node => node.props.accessibilityLabel === '保存并继续记账'), 'Continuation is hidden in note options');
renderEntry();
assert.equal(keypadElement.props.key, initialKey, 'Rerenders must not remount the amount draft');
const dateLabel = find(keypad, node => node.props.testID === 'keypad-date-button').props.accessibilityLabel;
press(dateLabel);
assert.ok(dismissed > 0);
modal.props.onRequestClose();
renderEntry();
assert.equal(context.isAddModalVisible, true, 'Back/Escape should close the calendar before the transaction draft');
assert.ok(!nodes(modal).some(node => node.type?.name === 'TransactionDatePicker'));
press(`键盘选择日期 ${keypadElement.props.date}`);
const picker = find(modal, node => node.type?.name === 'TransactionDatePicker');
assert.ok(!nodes(keypad).includes(picker), 'Calendar must be outside the amount form and constrained by the modal content');
let calendar = render('calendar', picker.type, picker.props);
assert.equal(calendar.props.style.top, 0);
assert.equal(calendar.props.style.bottom, 0);
find(calendar, node => node.props.accessibilityLabel === '选择昨天').props.onPress();
assert.ok(nodes(modal).some(node => node.type?.name === 'TransactionDatePicker'), 'Quick dates are drafts until confirmation');
calendar = render('calendar', picker.type, picker.props);
find(calendar, node => String(node.props.accessibilityLabel).startsWith('确定日期 ')).props.onPress();
renderEntry();
const selectedDate = keypadElement.props.date;
renderEntry();
assert.equal(find(keypad, node => node.type?.name === 'CategoryGrid').props.scrollEnabled, true);
assert.equal(keypadElement.props.key, initialKey);
const remark = find(keypad, node => node.props.accessibilityLabel === '备注');
const remarkField = render('remark-field', remark.type, remark.props);
const remarkInput = find(remarkField, node => node.type === 'TextInput');
assert.equal(Object.assign({}, ...[remarkInput.props.style].flat()).fontSize, 16, 'Avoid Safari input zoom from text smaller than 16px');
assert.equal(remark.props.value, '旋转屏幕保留草稿');
remark.props.onSubmitEditing();
assert.ok(dismissed > 1);
find(keypad, node => node.props.accessibilityLabel === '保存账单').props.onPress();
assert.equal(saved.length, 1);
assert.equal(saved[0].amount, 12);
assert.equal(saved[0].remark, '旋转屏幕保留草稿');
assert.equal(saved[0].date, selectedDate);
console.log('PASS: simplified modal, default category, secondary tools, direct Complete, external calendar and preserved draft');

// Reuse from INSIDE the entry form, preserving an explicitly chosen date.
const original = { id: 'old-income', createdAt: 123, updatedAt: 456, amount: 88.25, type: 'income', categoryId: 'gift', categoryName: '礼金', categoryIcon: 'gift-outline', categoryColor: '#0F0', remark: '复用收入', date: '2024-02-29' };
const snapshot = JSON.stringify(original);
context.categories.push({ id: 'gift', name: '礼金', icon: 'gift-outline', type: 'income', color: '#0F0', sortOrder: 1 });
context.recentTransactions = [original];
context.isAddModalVisible = true;
context.editTransaction = () => { throw new Error('Reusing must not edit the original'); };
instances.clear(); renderEntry();
const today = keypadElement.props.date;
find(modal, node => node.props.accessibilityLabel === '收入').props.onPress(); renderEntry();
openMore();
find(modal, node => node.props.accessibilityLabel === '记账最近').props.onPress(); renderEntry();
assert.equal(find(modal, node => node.type?.name === 'EntryReuseList').props.entries[0].id, original.id, 'Visible recent entries include this existing category');
find(modal, node => node.type?.name === 'EntryReuseList').props.onSelect(original, original.id); renderEntry();
assert.equal(keypadElement.props.initialAmount, 88.25);
assert.equal(keypadElement.props.initialRemark, '复用收入');
assert.equal(keypadElement.props.date, today);
assert.equal(saved.length, 1, 'Selecting reuse must not save immediately');
find(keypad, node => node.props.accessibilityLabel === '保存账单').props.onPress();
assert.equal(saved.at(-1).type, 'income');
assert.equal(saved.at(-1).categoryId, 'gift');
assert.ok(!nodes(modal).some(node => node.props.accessibilityLabel === '记账最近'), 'Selecting recent content returns to the simple main form');
assert.equal(saved.at(-1).amount, 88.25);
assert.ok(!('id' in saved.at(-1)));
assert.equal(JSON.stringify(original), snapshot);

context.editingTransaction = original;
context.isAddModalVisible = true;
context.templates = [{ id: 'empty-note', name: '无备注', amount: 20, type: 'income', categoryId: 'gift', categoryName: '礼金', categoryIcon: 'gift-outline', categoryColor: '#0F0', remark: '', createdAt: 100 }];
instances.clear(); renderEntry();
const beforeTemplateKey = keypadElement.props.key;
openMore();
find(modal, node => node.props.accessibilityLabel === '记账常用').props.onPress(); renderEntry();
find(modal, node => node.type?.name === 'EntryReuseList').props.onSelect(context.templates[0], 'empty-note'); renderEntry();
assert.notEqual(keypadElement.props.key, beforeTemplateKey);
assert.equal(keypadElement.props.initialAmount, 20);
assert.equal(find(keypad, node => node.props.accessibilityLabel === '备注').props.value, '');
assert.equal(keypadElement.props.date, original.date, 'Template selection must preserve the editing date');

// Text suggestions change only the note; focus hides the numeric keypad.
find(keypad, node => node.props.accessibilityLabel === '备注').props.onFocus(); renderEntry();
assert.ok(!nodes(keypad).some(node => node.props.testID === 'amount-keypad'));
assert.ok(nodes(keypad).some(node => node.props.accessibilityLabel === '完成备注'), 'The note editor has a clear return action');
assert.ok(!nodes(keypad).some(node => node.props.accessibilityLabel === '保存账单'), 'The amount keypad stays hidden while writing a note');
assert.ok(!nodes(keypad).some(node => node.props.accessibilityLabel === '保存并继续记账'), 'Editing has no save-and-continue action');
find(keypad, node => node.props.accessibilityLabel === '使用备注 复用收入').props.onPress(); renderEntry();
assert.equal(find(keypad, node => node.props.accessibilityLabel === '备注').props.value, '复用收入');
assert.ok(nodes(keypad).some(node => node.props.testID === 'amount-keypad'));
assert.equal(find(keypad, node => node.props.testID === 'entry-amount').children[0], '20');
console.log('PASS: in-form recent/template reuse, no immediate save, original identity/date preserved, empty note, and note-only suggestions with keyboard switching');

// A failed write keeps the form and edited note available for retry.
context.editingTransaction = null; context.isAddModalVisible = true;
const previousAdd = context.addNewTransaction;
context.addNewTransaction = () => { throw new Error('Storage unavailable'); };
instances.clear(); renderEntry();
press('数字 5');
find(keypad, node => node.type?.name === 'CategoryGrid').props.onSelectCategory(context.categories[0]); renderEntry();
find(keypad, node => node.props.accessibilityLabel === '备注').props.onChangeText('保存失败仍保留'); renderEntry();
find(keypad, node => node.props.accessibilityLabel === '保存账单').props.onPress(); renderEntry();
assert.equal(context.isAddModalVisible, true);
assert.ok(nodes(keypad).some(node => node.props.accessibilityRole === 'alert'));
assert.equal(find(keypad, node => node.props.accessibilityLabel === '备注').props.value, '保存失败仍保留');
context.addNewTransaction = previousAdd;
console.log('PASS: write failure preserves the editable draft and reports the error');

// Category changes isolate notes without remounting the amount/date draft.
const transportCategory = { ...context.categories[0], id: 'taxi', name: '交通' };
context.categories.push(transportCategory);
context.recentTransactions = [
  { ...original, id: 'food-note', type: 'expense', categoryId: 'food', remark: '午餐' },
  { ...original, id: 'taxi-note', type: 'expense', categoryId: 'taxi', remark: '打车' },
];
context.templates = [];
context.editingTransaction = null;
context.isAddModalVisible = true;
instances.clear(); renderEntry();
press('数字 8');
const draftDate = keypadElement.props.date;
const amountKey = keypadElement.props.key;
const selectCategory = category => {
  find(keypad, node => node.type?.name === 'CategoryGrid').props.onSelectCategory(category);
  renderEntry();
};
const remarkValue = () => find(keypad, node => node.props.accessibilityLabel === '备注').props.value;
selectCategory(context.categories[0]);
assert.equal(keypadElement.props.remarkCandidates.join(','), '午餐');
find(keypad, node => node.props.accessibilityLabel === '备注').props.onChangeText('餐饮草稿'); renderEntry();
selectCategory(transportCategory);
assert.equal(remarkValue(), '', 'A new category starts with its own blank note');
assert.equal(keypadElement.props.remarkCandidates.join(','), '打车');
find(keypad, node => node.props.accessibilityLabel === '备注').props.onChangeText('交通草稿'); renderEntry();
selectCategory(context.categories[0]);
assert.equal(remarkValue(), '餐饮草稿');
selectCategory(transportCategory);
assert.equal(remarkValue(), '交通草稿');
find(modal, node => node.props.accessibilityLabel === '收入').props.onPress(); renderEntry();
assert.equal(remarkValue(), '', 'Income must not inherit expense notes');
find(modal, node => node.props.accessibilityLabel === '支出').props.onPress(); renderEntry();
selectCategory(transportCategory);
assert.equal(remarkValue(), '交通草稿');
assert.equal(keypadElement.props.key, amountKey);
assert.equal(keypadElement.props.date, draftDate);
assert.equal(find(keypad, node => node.props.testID === 'entry-amount').children[0], '8');
openSettings();
assert.ok(nodes(modal).some(node => node.type?.name === 'CategorySettings'));
modal.props.onRequestClose(); renderEntry();
assert.equal(context.isAddModalVisible, true, 'Back from category settings keeps the entry open');
assert.equal(remarkValue(), '交通草稿');
assert.equal(find(keypad, node => node.props.testID === 'entry-amount').children[0], '8');
openNoteOptions();
press('保存并继续记账');
assert.equal(saved.at(-1).categoryId, 'taxi');
assert.equal(saved.at(-1).remark, '交通草稿');
assert.equal(remarkValue(), '', 'Save-and-continue clears the saved category draft');
assert.equal(keypadElement.props.date, draftDate, 'Continue retains the explicitly selected date');
assert.equal(find(keypad, node => node.type?.name === 'CategoryGrid').props.selectedCategoryId, 'taxi', 'Continue retains the selected category');
assert.ok(!nodes(modal).some(node => node.props.accessibilityLabel === '记账最近'), 'Continue collapses secondary modes');
selectCategory(context.categories[0]);
assert.equal(remarkValue(), '', 'Continue also clears notes entered under other categories in the saved draft');
selectCategory(transportCategory);
const dialogsBeforeCleanExit = dialogs.length;
find(modal, node => node.props.accessibilityLabel === '取消记账').props.onPress();
assert.equal(context.isAddModalVisible, false, 'The empty draft after save-and-continue can close directly');
assert.equal(dialogs.length, dialogsBeforeCleanExit);
console.log('PASS: isolated category/type note drafts, category settings/back navigation, preserved amount/date, and save-and-continue');

// Cancel/back protects unfinished entries, while untouched forms close directly.
const freshEntry = (editing = null) => {
  context.editingTransaction = editing;
  context.isAddModalVisible = true;
  instances.clear(); dialogs.length = 0;
  renderEntry();
};
const closeEntry = () => find(modal, node => node.props.accessibilityLabel === '取消记账').props.onPress();
const dialogAction = label => {
  const button = dialogs.at(-1)?.buttons.find(item => item.text === label);
  assert.ok(button, `Missing confirmation action: ${label}`);
  button.onPress();
};
freshEntry(); closeEntry();
assert.equal(context.isAddModalVisible, false);
assert.equal(dialogs.length, 0, 'Blank entries close without a discard prompt');
freshEntry(original); closeEntry();
assert.equal(context.isAddModalVisible, false);
assert.equal(dialogs.length, 0, 'Opening an existing entry without changes does not create a dirty draft');

freshEntry(); press('数字 3'); press('加号');
modal.props.onRequestClose();
assert.equal(context.isAddModalVisible, true);
assert.equal(dialogs.at(-1).title, '这笔账还没有保存');
modal.props.onRequestClose();
assert.equal(dialogs.length, 1, 'Repeated back presses must not queue duplicate confirmation dialogs');
dialogAction('继续填写'); renderEntry();
assert.equal(find(keypad, node => node.props.testID === 'entry-amount').children[0], '3+');
press(`键盘选择日期 ${keypadElement.props.date}`);
modal.props.onRequestClose(); renderEntry();
assert.equal(dialogs.length, 1, 'Back dismisses a nested date picker before attempting to close the draft');
assert.equal(context.isAddModalVisible, true);
assert.ok(!nodes(modal).some(node => node.type?.name === 'TransactionDatePicker'));
closeEntry();
assert.equal(dialogs.length, 2, 'Continuing to fill in restores the next cancel confirmation');
dialogAction('放弃记账');
assert.equal(context.isAddModalVisible, false);

freshEntry();
selectCategory(context.categories[0]);
find(keypad, node => node.props.accessibilityLabel === '备注').props.onChangeText('切换分类后也要保留'); renderEntry();
selectCategory(transportCategory);
assert.equal(remarkValue(), '');
closeEntry();
assert.equal(context.isAddModalVisible, true, 'Notes in a different category must also be protected');
dialogAction('继续填写'); renderEntry();
selectCategory(context.categories[0]);
assert.equal(remarkValue(), '切换分类后也要保留');

freshEntry(original);
press('删除一位'); closeEntry();
assert.equal(dialogs.at(-1).title, '放弃本次修改？');
dialogAction('放弃修改');
assert.equal(context.isAddModalVisible, false);
assert.equal(JSON.stringify(original), snapshot, 'Discarding an edit never mutates its stored transaction');

freshEntry();
const salary = { id: 'salary', name: '工资', icon: 'wallet-outline', type: 'income', color: '#FF0', sortOrder: 0 };
context.categories.push(salary);
openMore();
find(modal, node => node.props.accessibilityLabel === '记账最近').props.onPress(); renderEntry();
find(modal, node => node.props.accessibilityLabel === '收入').props.onPress(); renderEntry();
assert.equal(find(keypad, node => node.type?.name === 'CategoryGrid').props.selectedCategoryId, 'salary', 'Income selects its first available category');
assert.ok(!nodes(modal).some(node => node.props.accessibilityLabel === '记账最近'), 'Changing type returns to the simple category view');
assert.equal(find(keypad, node => node.type?.name === 'CategoryGrid').props.categories.map(category => category.id).join(','), 'salary,gift');

// With every category removed, a blank entry still exposes settings and refuses to save.
const availableCategories = context.categories;
context.categories = [];
freshEntry(); press('数字 5'); press('保存账单');
assert.equal(context.isAddModalVisible, true);
assert.equal(keypadElement.props.saveError, '请先选择一个分类');
openSettings();
assert.ok(nodes(modal).some(node => node.type?.name === 'CategorySettings'));
// Previously recorded categories remain readable/editable even after removal.
freshEntry(original);
assert.equal(keypadElement.props.categoryName, '礼金');
assert.equal(find(keypad, node => node.type?.name === 'CategoryGrid').props.selectedCategoryId, 'gift');
context.categories = availableCategories;
console.log('PASS: dirty cancel/back, clean exit, nested picker, edit discard, type defaults and removed categories');

// Date wheels preview changes, clamp the day, and commit only when confirmed.
const selections = [];
let dateClosed = false;
const dateProps = { value: '2024-01-31', onSelect: value => selections.push(value), onClose: () => { dateClosed = true; } };
const datePicker = load(path.resolve(__dirname, '../src/components/add/TransactionDatePicker.tsx')).TransactionDatePicker;
let dateTree = render('date-clamp', datePicker, dateProps);
const wheel = unit => find(dateTree, node => node.type?.name === 'DateWheel' && node.props.unit === unit);
wheel('month').props.onChange(2); dateTree = render('date-clamp', datePicker, dateProps);
assert.equal(wheel('day').props.value, 29);
assert.equal(wheel('day').props.max, 29);
wheel('year').props.onChange(2025); dateTree = render('date-clamp', datePicker, dateProps);
assert.equal(wheel('day').props.value, 28);
assert.equal(wheel('day').props.max, 28);
assert.equal(selections.length, 0);
find(dateTree, node => node.props.accessibilityLabel === '关闭日期选择').props.onPress();
assert.equal(dateClosed, true);
assert.equal(selections.length, 0, 'Cancel must not commit the rolled date');
find(dateTree, node => node.props.accessibilityLabel === '确定日期 2025-02-28').props.onPress();
assert.equal(selections[0], '2025-02-28');

const { DateWheel } = load(path.resolve(__dirname, '../src/components/add/DateWheel.tsx'));
let rolled = 31;
const wheelProps = { unit: 'day', label: '日', value: 31, min: 1, max: 31, rowHeight: 44, visibleRows: 5, onChange: value => { rolled = value; } };
let nativeWheel = render('native-wheel', DateWheel, wheelProps);
let list = find(nativeWheel, node => node.type === 'FlatList');
assert.equal(list.props.snapToInterval, 44);
assert.equal(list.props.initialScrollIndex, 30);
list.props.onScroll({ nativeEvent: { contentOffset: { y: 27 * 44 } } });
assert.equal(rolled, 28, 'Native drag offsets select the centered row');
const offsets = [];
list.props.ref.current = { scrollToOffset: args => offsets.push(args.offset) };
nativeWheel = render('native-wheel', DateWheel, { ...wheelProps, value: 28, max: 28 });
list = find(nativeWheel, node => node.type === 'FlatList');
list.props.onAccessibilityAction({ nativeEvent: { actionName: 'increment' } });
assert.equal(rolled, 28, 'Accessible adjustment respects month limits');
render('native-wheel', DateWheel, { ...wheelProps, value: 28, max: 28, rowHeight: 36 });
assert.equal(offsets.at(-1), 27 * 36, 'Rotation must recenter the selected row at its new height');
console.log('PASS: date wheel draft/confirm/cancel, leap day clamping, native scroll offsets, accessibility bounds and rotation');
