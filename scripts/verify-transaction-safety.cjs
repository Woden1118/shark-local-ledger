const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const fixture = require('./ledger-fixture.cjs');

// Exercise the actual context handlers with isolated database adapters. Effects
// are disabled so this checks persistence failures without timers or UI mounting.
function loadContext(test, db, dialogs) {
  const react = {
    createContext: () => ({ Provider: 'Provider' }),
    createElement: (type, props) => ({ type, props }),
    useState: initial => [typeof initial === 'function' ? initial() : initial, () => {}],
    useRef: initial => ({ current: initial }),
    useCallback: callback => callback,
    useEffect: () => {},
  };
  const cache = new Map();
  const root = path.resolve(__dirname, '../src');
  function load(file) {
    if (cache.has(file)) return cache.get(file);
    const exports = {};
    cache.set(file, exports);
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true },
    }).outputText;
    vm.runInNewContext(code, {
      exports, Date, console,
      require(specifier) {
        if (specifier === 'react') return { ...react, default: react, __esModule: true };
        if (specifier === 'react-native') return { AppState: {} };
        if (specifier === 'expo-haptics') return {
          selectionAsync() {}, impactAsync() {}, notificationAsync() {},
          ImpactFeedbackStyle: { Light: 'light' }, NotificationFeedbackType: { Success: 'success', Warning: 'warning' },
        };
        const target = path.resolve(path.dirname(file), specifier);
        if (target === path.join(root, 'database/db')) return db;
        if (target === path.join(root, 'database/features')) return test.loadFeatures();
        if (target === path.join(root, 'components/common/AppDialog')) return { Alert: { alert: (...args) => dialogs.push(args) } };
        return specifier.startsWith('.') ? load(target + '.ts') : require(specifier);
      },
    }, { filename: file });
    return exports;
  }
  return load(path.join(root, 'context/BookkeepingContext.tsx')).BookkeepingProvider({ children: null }).props.value;
}

for (const platform of ['web', 'native']) {
  const test = fixture(platform);
  try {
    const db = test.loadDatabase();
    const category = db.getCategories('expense')[0];
    const input = {
      amount: 12.34, type: 'expense', date: '2026-11-05', remark: '安全回归',
      categoryId: category.id, categoryName: category.name,
      categoryIcon: category.icon, categoryColor: category.color,
    };
    const first = db.addTransaction(input);
    const second = db.addTransaction({ ...input, amount: 56.78 });
    db.deleteTransaction(first.id);
    assert.throws(() => db.updateTransaction({ ...first, amount: 99 }), /已被删除/,
      'Editing a deleted record must fail instead of reporting a saved change');
    assert.equal(db.getTransaction(first.id), null);
    assert.equal(db.getMonthlySummary(2026, 11).totalExpense, 56.78);
    db.restoreTransaction(first);

    test.setFailure('transactions');
    assert.throws(() => db.updateTransaction({ ...second, amount: 99 }));
    assert.throws(() => db.addTransaction(input));
    test.setFailure(false);
    assert.equal(db.getTransaction(second.id).amount, 56.78);
    assert.equal(db.getAllTransactions().length, 2, 'Failed save must not leave a new row');

    const dialogs = [];
    const context = loadContext(test, db, dialogs);
    context.removeTransaction(first.id);
    const originalDelete = db.deleteTransaction;
    db.deleteTransaction = () => { throw new Error('Simulated deletion failure'); };
    assert.throws(() => context.removeTransaction(second.id));
    db.deleteTransaction = originalDelete;
    context.undoRemoveTransaction();
    assert.equal(db.getTransaction(first.id).amount, 12.34,
      'A failed delete must preserve the previous successful deletion for undo');
    assert.equal(db.getTransaction(second.id).amount, 56.78);

    context.removeTransaction(second.id);
    test.setFailure('transactions');
    assert.doesNotThrow(() => context.undoRemoveTransaction());
    assert.equal(db.getTransaction(second.id), null);
    assert.equal(dialogs.at(-1)[0], '撤销失败');
    const retry = dialogs.at(-1)[2].find(button => button.text === '重试');
    assert.ok(retry, 'Failed restore offers a visible retry');
    test.setFailure(false);
    retry.onPress();
    assert.equal(db.getTransaction(second.id).amount, 56.78, 'Retry must retain the deleted record snapshot');
    db.updateTransaction({ ...second, amount: 44 });
    context.undoRemoveTransaction();
    assert.equal(db.getTransaction(second.id).amount, 44, 'Successful undo is consumed only once');
    assert.equal(db.getAllTransactions().length, 2);
    console.log(`PASS (${platform}): missing-record edits, failed saves, delete snapshot safety, retryable undo`);
  } finally {
    test.close();
  }
}
