const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const exportsObject = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/utils/entryReuse.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: exportsObject });
const { recentEntryContents, entryRemarkCandidates, matchRemarks } = exportsObject;
const base = { amount: 25, type: 'expense', categoryId: 'food', categoryName: '餐饮', categoryIcon: 'restaurant-outline', categoryColor: '#FF0', remark: '午餐', date: '2026-10-28' };
const rows = [
  { ...base, id: 'first', createdAt: 1 },
  { ...base, id: 'repeat', createdAt: 2 },
  { ...base, id: 'price-change', amount: 26, createdAt: 3 },
  { ...base, id: 'income', type: 'income', remark: '工资', createdAt: 4 },
  { ...base, id: 'backdated', remark: '早餐', date: '2024-01-01', createdAt: 5 },
  { ...base, id: 'transport', categoryId: 'taxi', remark: '打车回家', createdAt: 6 },
];
const snapshot = JSON.stringify(rows);
assert.equal(recentEntryContents(rows, 'expense').map(tx => tx.id).join(','), 'transport,backdated,price-change,repeat');
assert.equal(recentEntryContents(rows, 'income').length, 1);
assert.equal(JSON.stringify(rows), snapshot, 'Reuse sorting must not mutate source records');
const notes = entryRemarkCandidates(rows, [], 'expense', 'food');
assert.equal(notes.join(','), '早餐,午餐', 'Notes must only come from the selected category');
assert.equal(entryRemarkCandidates(rows, [], 'expense', 'taxi').join(','), '打车回家');
assert.equal(entryRemarkCandidates(rows, [], 'expense', '').length, 0, 'No category means no note suggestions');
assert.equal(entryRemarkCandidates(rows, [], 'expense', 'new').length, 0, 'New categories must not borrow notes');
assert.equal(entryRemarkCandidates(rows, [], 'income', 'food').join(','), '工资', 'Type remains isolated even for the same category ID');
assert.equal(entryRemarkCandidates(rows, [{ ...base, id: 'other-template', categoryId: 'taxi', remark: '模板打车', createdAt: 9 }], 'expense', 'food').join(','), notes.join(','), 'Templates from other categories must not leak');
assert.equal(matchRemarks(notes, '餐').join(','), '早餐,午餐');
assert.equal(matchRemarks(notes, '午餐').length, 0, 'Do not suggest text already entered');
assert.equal(matchRemarks(['Coffee', 'coffee shop'], 'COF').length, 2);
assert.equal(entryRemarkCandidates(rows, [{...base, id:'blank', remark:'  ', createdAt:7}], 'expense', 'food').join(','), notes.join(','));
const templates = [
  { ...base, id: 'same-note', remark: ' 午餐 ', createdAt: 7 },
  { ...base, id: 'food-template', remark: '晚餐', createdAt: 8 },
  { ...base, id: 'taxi-template', categoryId: 'taxi', remark: '机场打车', createdAt: 9 },
  { ...base, id: 'income-template', type: 'income', remark: '报销', createdAt: 10 },
  { ...base, id: 'custom-category', categoryId: 'custom-food', remark: '外卖', createdAt: 11 },
  { ...base, id: 'shared-note', categoryId: 'taxi', remark: '午餐', createdAt: 12 },
];
const templateSnapshot = JSON.stringify(templates);
assert.equal(entryRemarkCandidates(rows, templates, 'expense', 'food').join(','), '晚餐,午餐,早餐', 'Keep same-category templates and deduplicate notes by most recent use');
assert.equal(entryRemarkCandidates(rows, templates, 'expense', 'taxi').join(','), '午餐,机场打车,打车回家', 'The same text can belong independently to more than one category');
assert.equal(entryRemarkCandidates(rows, templates, 'income', 'food').join(','), '报销,工资');
assert.equal(entryRemarkCandidates(rows, templates, 'expense', 'custom-food').join(','), '外卖', 'Categories with the same display name remain separate by ID');
assert.equal(JSON.stringify(rows), snapshot);
assert.equal(JSON.stringify(templates), templateSnapshot, 'Suggestions must not modify saved templates');
console.log('PASS: recent-content deduplication, backdated entry ordering, strict category/type note isolation, note matching and source immutability');

const many = Array.from({length: 15}, (_, i) => ({...base, id: 'note-' + i, createdAt: i + 100, remark: '备注' + i}));
const limited = entryRemarkCandidates(many, [], 'expense', 'food');
assert.equal(limited.length, 10);
assert.equal(limited[0], '备注14');
assert.equal(limited[9], '备注5');
assert.equal(many.length, 15, 'Limiting shortcuts must not delete bills');
assert.equal(matchRemarks(limited, '').length, 10);
console.log('PASS: ten most recent distinct category shortcuts, original bills preserved');
