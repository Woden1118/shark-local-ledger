const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

// Load the actual web adapter with an isolated Storage fixture. Never read or
// alter the browser's real ledger while exercising persistence and backup merges.
const root = path.resolve(__dirname, '..');
const stored = new Map();
const capturedErrors = [];
const storage = {
  getItem: (key) => stored.get(key) ?? null,
  setItem: (key, value) => stored.set(key, value),
};

function loadDatabase() {
  const cache = new Map();
  function load(filename) {
    if (cache.has(filename)) return cache.get(filename);
    const exports = {};
    cache.set(filename, exports);
    const source = fs.readFileSync(filename, 'utf8');
    const code = ts.transpileModule(source, {
      compilerOptions: { esModuleInterop: true, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    vm.runInNewContext(code, {
      exports,
      require: (specifier) => specifier.startsWith('.') ? load(path.resolve(path.dirname(filename), specifier + '.ts')) : require(specifier),
      window: { localStorage: storage },
      console: { ...console, error: (...args) => capturedErrors.push(args[0]) },
      Date,
      Map,
      Set,
    }, { filename });
    return exports;
  }
  return load(path.join(root, 'src', 'database', 'db.web.ts'));
}

async function main() {
  let db = loadDatabase();
  await db.prepareDatabase();
  assert.equal(db.getMonthlySummary(2026, 10).totalExpense, 0, 'New ledger must be empty');
  const category = db.getCategories('expense')[0];
  const transaction = db.addTransaction({
    type: 'expense', amount: 0.1 + 0.2, date: '2026-10-09',
    categoryId: category.id, categoryName: category.name,
    categoryIcon: category.icon, categoryColor: category.color,
    remark: 'Fixture,"quoted"\nsecond line',
  });
  assert.equal(db.getMonthlySummary(2026, 10).totalExpense, 0.3, 'Money must round to integer cents');
  assert.equal(db.getCategoryStats('expense', 'month', '2026-10-09')[0].amount, 0.3);
  assert.equal(db.getTrendData('expense', 'month', '2026-10-09').total, 0.3);
  db.setBudget('2026-10', 1000.25);
  db.addTemplate({ ...transaction, name: 'Fixture template' });
  db.addCategory({ name: 'Fixture category', type: 'income', icon: 'cash-outline', iconFamily: 'Ionicons', color: '#43A047', sortOrder: 100 });

  db = loadDatabase();
  await db.prepareDatabase();
  assert.equal(db.getTransaction(transaction.id).amount, 0.3, 'Reload must preserve ledger');
  assert.equal(db.getBudget('2026-10'), 1000.25, 'Reload must preserve budget');
  assert.equal(db.getTemplates().length, 1, 'Reload must preserve templates');
  assert.equal(db.getCategories('income').some((item) => item.name === 'Fixture category'), true);
  const backup = db.exportToJSON();
  assert.equal(db.previewImportJSON(backup).transactions, 1);
  assert.equal(db.importFromJSON(backup), true);
  assert.equal(JSON.parse(db.exportToJSON()).transactions.length, 1, 'Repeated import must merge IDs');
  assert.equal(db.getTemplates().length, 1, 'Repeated import must merge template IDs');
  assert.ok(db.exportToCSV().includes('Fixture,""quoted""\nsecond line'), 'CSV must escape embedded quotes/newlines');

  db.updateTransaction({ ...transaction, amount: 12.34 });
  assert.equal(db.getMonthlySummary(2026, 10).totalExpense, 12.34);
  const beforeDelete = db.getTransaction(transaction.id);
  db.deleteTransaction(transaction.id);
  assert.equal(db.getMonthlySummary(2026, 10).totalExpense, 0);
  db.restoreTransaction(beforeDelete);
  assert.equal(db.getMonthlySummary(2026, 10).totalExpense, 12.34);
  db.restoreTransaction(beforeDelete);
  assert.equal(JSON.parse(db.exportToJSON()).transactions.length, 1, 'Undo must not duplicate a ledger row');
  assert.equal(db.importFromJSON('invalid JSON'), false);
  assert.equal(capturedErrors.length, 1, 'Malformed backup must report an error');
  assert.equal(db.getMonthlySummary(2026, 10).totalExpense, 12.34, 'Failed import must preserve ledger');
  const beforeFailure = db.exportToJSON();
  const originalSet = storage.setItem;
  storage.setItem = () => { throw new Error('Storage full'); };
  assert.equal(db.importFromJSON(JSON.stringify({ transactions: [{ ...transaction, id: 'failed-import', amount: 99 }] })), false);
  storage.setItem = originalSet;
  assert.equal(db.getTransaction('failed-import'), null, 'Failed import must not change the in-memory ledger');
  assert.equal(JSON.parse(db.exportToJSON()).transactions.length, JSON.parse(beforeFailure).transactions.length);
  console.log('PASS: empty ledger, cent rounding, reload, charts, budgets, categories, templates, backup merge, CSV, edit, delete and restore');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
