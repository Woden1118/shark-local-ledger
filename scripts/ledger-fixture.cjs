const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { DatabaseSync } = require('node:sqlite');
function fixture(platform) {
  const stored = new Map();
  let failWrites = false;
  const sqlite = new DatabaseSync(':memory:');
  const adapter = {
    execSync: sql => sqlite.exec(sql),
    runSync(sql, params = []) {
      if (failWrites === 'categoryOrder' && sql.startsWith('UPDATE categories SET sortOrder') && params[0] === 2) throw new Error('Fixture category order write failure');
      if ((failWrites === true && (sql.startsWith('UPDATE templates') || sql.startsWith('DELETE FROM categories'))) || (failWrites === 'settings' && /INTO settings/.test(sql)) || (failWrites === 'transactions' && /INTO transactions|UPDATE transactions/.test(sql))) throw new Error('Fixture write failure');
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
  let sharedLoad;
  let customFetch = globalThis.fetch;
  function loadDatabase() {
    const cache = new Map();
    function load(file) {
      if (platform === 'web' && file.replace(/\\/g, '/').endsWith('/src/database/db.ts')) file = file.slice(0, -3) + '.web.ts';
      if (cache.has(file)) return cache.get(file);
      const exports = {};
      cache.set(file, exports);
      const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
      }).outputText;
      vm.runInNewContext(code, {
        exports, Date, Map, Set, URL, AbortController, setTimeout, clearTimeout,
        fetch: (...args) => customFetch(...args),
        console: { ...console, warn() {} }, window: { localStorage: storage },
        require(specifier) {
          if (specifier === 'expo-sqlite') return { openDatabaseSync: () => adapter };
          if (specifier === 'react-native') return { Platform: { OS: 'ios' } };
          return specifier.startsWith('.') ? load(path.resolve(path.dirname(file), specifier + '.ts')) : require(specifier);
        },
      }, { filename: file });
      return exports;
    }
    sharedLoad = load;
    return load(path.resolve(__dirname, `../src/database/${platform === 'web' ? 'db.web' : 'db'}.ts`));
  }
  function seedLegacy() {
    const category = { id: 'legacy_food', name: '旧餐饮', icon: 'restaurant-outline', iconFamily: 'Ionicons', type: 'expense', color: '#FF7043', sortOrder: 1, isCustom: false };
    const transaction = { id: 'legacy_record', type: 'expense', categoryId: category.id, categoryName: category.name, categoryIcon: category.icon, categoryColor: category.color, remark: '旧账单', date: '2026-11-01', createdAt: 1 };
    if (platform === 'web') stored.set('shark-bookkeeping:web:v3', JSON.stringify({ version: 3, categories: [category], transactions: [{ ...transaction, amountCents: 1234 }], templates: [], budgets: { '2026-11': 10000 }, settings: {} }));
    else {
      sqlite.exec("CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT, icon TEXT, iconFamily TEXT, type TEXT, color TEXT, sortOrder INTEGER, isCustom INTEGER); CREATE TABLE transactions (id TEXT PRIMARY KEY, amount REAL, type TEXT, categoryId TEXT, categoryName TEXT, categoryIcon TEXT, categoryColor TEXT, remark TEXT, date TEXT, createdAt INTEGER); CREATE TABLE budgets (yearMonth TEXT PRIMARY KEY, amount REAL); PRAGMA user_version = 3;");
      sqlite.prepare('INSERT INTO categories VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(category.id, category.name, category.icon, category.iconFamily, category.type, category.color, 1, 0);
      sqlite.prepare('INSERT INTO transactions VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(transaction.id, 12.34, transaction.type, transaction.categoryId, transaction.categoryName, transaction.categoryIcon, transaction.categoryColor, transaction.remark, transaction.date, 1);
      sqlite.prepare('INSERT INTO budgets VALUES (?, ?)').run('2026-11', 100);
    }
  }
  function seedLegacyCategories(categories) {
    if (platform === 'web') {
      stored.set('shark-bookkeeping:web:v3', JSON.stringify({ version: 3, categories, transactions: [], templates: [], budgets: {}, settings: {} }));
    } else {
      sqlite.exec('CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT, icon TEXT, iconFamily TEXT, type TEXT, color TEXT, sortOrder INTEGER, isCustom INTEGER); PRAGMA user_version = 4;');
      const insert = sqlite.prepare('INSERT INTO categories VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
      for (const category of categories) insert.run(category.id, category.name, category.icon, category.iconFamily, category.type, category.color, category.sortOrder, category.isCustom ? 1 : 0);
    }
  }
  return { seedLegacy, seedLegacyCategories, seedCorrupt: () => stored.set('shark-bookkeeping:web:v3', 'broken-json'), raw: () => stored.get('shark-bookkeeping:web:v3'), loadDatabase, loadFeatures: () => sharedLoad(path.resolve(__dirname, '../src/database/features.ts')), loadVoiceAiConfig: () => sharedLoad(path.resolve(__dirname, '../src/database/voiceAiConfig.ts')), loadVoiceEngine: () => sharedLoad(path.resolve(__dirname, '../src/utils/voiceEngine.ts')), loadAdvanced: () => sharedLoad(path.resolve(__dirname, '../src/utils/advanced.ts')), loadLedger: () => sharedLoad(path.resolve(__dirname, '../src/utils/ledger.ts')), loadCsv: () => sharedLoad(path.resolve(__dirname, '../src/utils/csv.ts')), setFetch: fn => { customFetch = fn; }, setFailure: value => { failWrites = value; }, close: () => sqlite.close() };
}

module.exports = fixture;
