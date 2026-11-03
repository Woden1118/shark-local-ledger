const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { DatabaseSync } = require('node:sqlite');

// Use isolated browser storage and real in-memory SQLite, never a user's ledger.
function fixture(platform) {
  const stored = new Map();
  let failWrites = false;
  const sqlite = new DatabaseSync(':memory:');
  const adapter = {
    execSync: sql => sqlite.exec(sql),
    runSync(sql, params = []) {
      if (failWrites && (sql.startsWith('UPDATE templates') || sql.startsWith('DELETE FROM categories'))) throw new Error('Fixture write failure');
      return sqlite.prepare(sql).run(...params);
    },
    getAllSync: (sql, params = []) => sqlite.prepare(sql).all(...params),
    getFirstSync: (sql, params = []) => sqlite.prepare(sql).get(...params) ?? null,
    withTransactionSync(callback) {
      sqlite.exec('BEGIN');
      try { callback(); sqlite.exec('COMMIT'); }
      catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    },
  };
  const storage = {
    getItem: key => stored.get(key) ?? null,
    setItem(key, value) {
      if (failWrites) throw new Error('Fixture storage full');
      stored.set(key, value);
    },
  };
  function loadDatabase() {
    const cache = new Map();
    function load(file) {
      if (cache.has(file)) return cache.get(file);
      const exports = {};
      cache.set(file, exports);
      const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
      }).outputText;
      vm.runInNewContext(code, {
        exports, Date, Map, Set, console, window: { localStorage: storage },
        require(specifier) {
          if (specifier === 'expo-sqlite') return { openDatabaseSync: () => adapter };
          if (specifier === 'react-native') return { Platform: { OS: 'ios' } };
          return specifier.startsWith('.') ? load(path.resolve(path.dirname(file), specifier + '.ts')) : require(specifier);
        },
      }, { filename: file });
      return exports;
    }
    return load(path.resolve(__dirname, `../src/database/${platform === 'web' ? 'db.web' : 'db'}.ts`));
  }
  return { loadDatabase, setFailure: value => { failWrites = value; }, close: () => sqlite.close() };
}

for (const platform of ['web', 'native']) {
  const test = fixture(platform);
  let db = test.loadDatabase();
  const category = db.getCategories('expense')[0];
  const record = db.addTransaction({ amount: 12.34, type: 'expense', date: '2026-11-03', categoryId: category.id, categoryName: category.name, categoryIcon: category.icon, categoryColor: category.color, remark: '分类独立备注' });
  db.addTemplate({ ...record, name: '分类模板' });
  assert.throws(() => db.addCategory({ ...category, name: '   ' }), /请输入分类名称/);
  assert.throws(() => db.addCategory({ ...category, name: ` ${category.name} ` }), /同名分类/);
  const custom = db.addCategory({ ...category, name: '咖啡' });
  const otherType = db.addCategory({ ...category, name: '咖啡', type: 'income' });
  assert.notEqual(custom.id, otherType.id, 'Same labels in different types have separate identities');
  assert.throws(() => db.updateCategory({ ...custom, name: category.name }), /同名分类/);

  test.setFailure(true);
  assert.throws(() => db.updateCategory({ ...category, name: '失败的修改' }));
  assert.equal(db.getCategories().find(item => item.id === category.id).name, category.name, 'Failed category writes must not change in-memory state');
  assert.equal(db.getTransaction(record.id).categoryName, category.name, 'Failed snapshot writes must roll back');
  assert.throws(() => db.deleteCategory(category.id));
  test.setFailure(false);

  db.updateCategory({ ...category, name: '每日餐饮', icon: 'cafe-outline', color: '#43A047' });
  db = test.loadDatabase();
  const updated = db.getCategories().find(item => item.id === category.id);
  assert.equal(updated.name, '每日餐饮');
  assert.equal(updated.type, category.type);
  assert.equal(db.getTransaction(record.id).categoryId, category.id);
  assert.equal(db.getTransaction(record.id).categoryName, '每日餐饮');
  assert.equal(db.getTransaction(record.id).remark, '分类独立备注');
  assert.equal(db.getTransaction(record.id).amount, 12.34);
  assert.equal(db.getTemplates()[0].categoryName, '每日餐饮');
  assert.equal(db.getTemplates()[0].categoryIcon, 'cafe-outline');
  assert.equal(db.getCategoryStats('expense', 'month', '2026-11-03').length, 1, 'Renaming must not split reports');
  db.deleteCategory(category.id);
  db.deleteCategory(custom.id);
  db = test.loadDatabase();
  assert.ok(!db.getCategories().some(item => item.id === category.id || item.id === custom.id), 'Default and custom deletions must survive reload');
  assert.equal(db.getTransaction(record.id).remark, '分类独立备注', 'Category deletion preserves bills and notes');
  assert.equal(db.getTemplates().length, 1);
  for (const item of db.getCategories()) db.deleteCategory(item.id);
  db = test.loadDatabase();
  assert.equal(db.getCategories().length, 0, 'Deleting every category must not restore defaults on reload');
  assert.equal(db.getAllTransactions().length, 1);
  assert.equal(JSON.parse(db.exportToJSON()).categories.length, 0);
  test.close();
  console.log(`PASS (${platform}): category creation, validation, rename/snapshots, rollback, reload, and default/custom/all-category deletion with bills preserved`);
}
