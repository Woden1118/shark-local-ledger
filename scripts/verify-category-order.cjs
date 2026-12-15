const assert = require('node:assert/strict');
const fixture = require('./ledger-fixture.cjs');
const plain = value => JSON.parse(JSON.stringify(value));

for (const platform of ['web', 'native']) {
  const test = fixture(platform);
  let db = test.loadDatabase();
  const income = plain(db.getCategories('income'));
  const expenses = db.getCategories('expense');
  assert.equal(expenses[11].id, 'exp_medical');
  assert.equal(expenses[11].name, '医疗');
  assert.equal(expenses[20].id, 'exp_beauty');
  assert.ok(!expenses.slice(0, 12).some(category => category.id === 'exp_beauty'));
  const order = expenses.map(category => category.id).reverse();
  db.saveCategoryOrder('expense', order);
  assert.deepEqual(plain(db.getCategories('expense').map(category => category.id)), plain(order));
  assert.deepEqual(plain(db.getCategories('income')), income);
  const incomeOrder = income.map(category => category.id).reverse();
  db.saveCategoryOrder('income', incomeOrder);
  db = test.loadDatabase();
  assert.deepEqual(plain(db.getCategories('expense').map(category => category.id)), plain(order));
  assert.deepEqual(plain(db.getCategories('income').map(category => category.id)), incomeOrder);
  const beforeInvalid = plain(db.getCategories());
  for (const invalid of [order.slice(1), order.map(() => order[0]), order.map((id, index) => index ? id : incomeOrder[0])]) {
    assert.throws(() => db.saveCategoryOrder('expense', invalid));
    assert.deepEqual(plain(db.getCategories()), beforeInvalid);
  }
  {
    test.setFailure(platform === 'web' ? true : 'categoryOrder');
    assert.throws(() => db.saveCategoryOrder('expense', [...order].reverse()));
    assert.deepEqual(plain(db.getCategories()), beforeInvalid);
    test.setFailure(false);
  }
  test.close();

  const migrated = fixture(platform);
  const preMigrationCategories = expenses.map(category => {
    if (category.id === 'exp_medical') return { ...category, sortOrder: 21 };
    if (category.id === 'exp_beauty') return { ...category, sortOrder: 12 };
    return category;
  });
  migrated.seedLegacyCategories(preMigrationCategories);
  let migratedDb = migrated.loadDatabase();
  const promoted = migratedDb.getCategories('expense');
  assert.equal(promoted[11].id, 'exp_medical');
  assert.equal(promoted[20].id, 'exp_beauty');
  const customOrder = promoted.map(category => category.id);
  [customOrder[11], customOrder[20]] = [customOrder[20], customOrder[11]];
  migratedDb.saveCategoryOrder('expense', customOrder);
  migratedDb = migrated.loadDatabase();
  assert.equal(migratedDb.getCategories('expense')[11].id, 'exp_beauty');
  assert.equal(migratedDb.getCategories('expense')[20].id, 'exp_medical');
  migrated.close();

  console.log(`PASS (${platform}): independent category orders, medical-over-beauty default/migration, reload persistence, invalid orders and failed storage writes`);
}
