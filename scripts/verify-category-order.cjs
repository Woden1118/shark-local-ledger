const assert = require('node:assert/strict');
const fixture = require('./ledger-fixture.cjs');
const plain = value => JSON.parse(JSON.stringify(value));

for (const platform of ['web', 'native']) {
  const test = fixture(platform);
  let db = test.loadDatabase();
  const income = plain(db.getCategories('income'));
  const expenses = db.getCategories('expense');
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
  console.log(`PASS (${platform}): independent category orders, reload persistence, invalid orders and failed storage writes`);
}
