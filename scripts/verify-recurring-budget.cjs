const assert = require('node:assert/strict');
const fixture = require('./ledger-fixture.cjs');

for (const platform of ['web', 'native']) {
  const test = fixture(platform); let db = test.loadDatabase(); let features = test.loadFeatures(); let utils = test.loadAdvanced();
  const [food, travel, shopping] = db.getCategories('expense');
  const otherBook = features.saveBook('家庭');
  const content = { amount: 12.34, date: '2026-01-31', type: 'expense', categoryId: food.id, categoryName: food.name, categoryIcon: food.icon, categoryColor: food.color, remark: '午餐' };
  const monthly = { id: 'monthly', name: '月末房租', bookId: 'default', frequency: 'monthly', startDate: '2026-01-31', nextDate: '2026-01-31', endDate: '2026-04-30', enabled: true, content };
  features.saveRecurringRule(monthly);
  const beforePreview = db.getSetting('ledger.recurring');
  const upcoming = features.getUpcomingRecurring({ from: '2026-01-01', days: 120 });
  assert.equal(upcoming.map(item => item.date).join(','), '2026-01-31,2026-02-28,2026-03-31,2026-04-30');
  assert.equal(db.getSetting('ledger.recurring'), beforePreview, 'Preview must not advance a rule');
  assert.equal(db.getAllTransactions(true).length, 0);
  assert.equal(features.getUpcomingRecurring({ from: '2026-02-01', days: 31 })[0].date, '2026-02-28');
  features.skipRecurringOccurrence('monthly');
  assert.equal(features.getRecurringRules()[0].nextDate, '2026-02-28');
  assert.equal(features.runDueRecurring('2026-01-31'), 0);
  assert.equal(features.runDueRecurring('2026-02-28'), 1);
  assert.equal(features.getRecurringRules()[0].nextDate, '2026-03-31', 'Skipping must preserve the January 31 anchor');
  test.setFailure('settings'); assert.throws(() => features.skipRecurringOccurrence('monthly')); test.setFailure(false);
  assert.equal(features.getRecurringRules()[0].nextDate, '2026-03-31', 'Failed skip must not advance memory');
  features.skipRecurringOccurrence('monthly'); features.skipRecurringOccurrence('monthly');
  const ended = features.getRecurringRules()[0];
  assert.equal(features.isRecurringFinished(ended), true); assert.equal(ended.enabled, false);
  assert.throws(() => features.setRecurringEnabled('monthly', true, '2026-05-01'), /已结束/);
  assert.throws(() => features.skipRecurringOccurrence('monthly'), /进行中/);
  assert.equal(features.runDueRecurring('2026-12-31'), 0);

  features.saveRecurringRule({ ...monthly, id: 'old-daily', frequency: 'daily', startDate: '1900-01-01', nextDate: '1900-01-01', endDate: undefined, enabled: false });
  assert.throws(() => features.skipRecurringOccurrence('old-daily'), /进行中/);
  features.setRecurringEnabled('old-daily', true, '2026-11-04');
  assert.equal(features.getRecurringRules().find(rule => rule.id === 'old-daily').nextDate, '2026-11-04');
  features.setRecurringEnabled('old-daily', false);
  features.saveRecurringRule({ ...monthly, id: 'weekly', frequency: 'weekly', startDate: '2026-01-02', nextDate: '2026-01-02', endDate: undefined, enabled: false });
  features.setRecurringEnabled('weekly', true, '2026-11-04');
  assert.equal(features.getRecurringRules().find(rule => rule.id === 'weekly').nextDate, '2026-11-06');
  features.setRecurringEnabled('weekly', false);
  features.saveRecurringRule({ ...monthly, id: 'leap', frequency: 'yearly', startDate: '2024-02-29', nextDate: '2024-02-29', endDate: undefined, enabled: false });
  features.setRecurringEnabled('leap', true, '2026-03-01');
  assert.equal(features.getRecurringRules().find(rule => rule.id === 'leap').nextDate, '2027-02-28');
  const leap = features.getUpcomingRecurring({ from: '2028-01-01', days: 100 });
  assert.equal(leap.find(item => item.ruleId === 'leap').date, '2028-02-29');
  features.setRecurringEnabled('leap', false);
  features.saveRecurringRule({ ...monthly, id: 'expired-pause', startDate: '2020-01-31', nextDate: '2020-02-29', endDate: '2020-03-31', enabled: false });
  features.setRecurringEnabled('expired-pause', true, '2026-11-04');
  assert.equal(features.isRecurringFinished(features.getRecurringRules().find(rule => rule.id === 'expired-pause')), true);

  features.saveRecurringRule({ ...monthly, id: 'other', bookId: otherBook.id, nextDate: '2026-01-31' });
  assert.equal(features.getUpcomingRecurring({ from: '2026-01-01', days: 40 }).length, 0);
  assert.equal(features.getUpcomingRecurring({ bookId: otherBook.id, from: '2026-01-01', days: 40 }).length, 1);
  features.saveRecurringRule({ ...monthly, id: 'end', startDate: '9999-12-31', nextDate: '9999-12-31', endDate: undefined, frequency: 'daily' });
  features.skipRecurringOccurrence('end');
  assert.equal(features.isRecurringFinished(features.getRecurringRules().find(rule => rule.id === 'end')), true);
  for (const invalid of [
    { ...monthly, frequency: 'hourly' }, { ...monthly, nextDate: '2025-12-31' }, { ...monthly, endDate: '2026-02-30' },
    { ...monthly, content: { ...content, amount: Infinity } }, { ...monthly, content: { ...content, amount: 1.001 } },
    { ...monthly, content: { ...content, amount: -1 } }, { ...monthly, content: { ...content, categoryId: 'missing' } },
    { ...monthly, bookId: 'missing' },
  ]) assert.throws(() => features.saveRecurringRule(invalid));
  assert.throws(() => features.runDueRecurring('2026-02-30'));

  features.setCategoryBudget(food.id, '2026-10', 10.01);
  features.setCategoryBudget(travel.id, '2026-10', 20.02);
  features.setCategoryBudget(shopping.id, '2026-10', 30.03);
  features.setCategoryBudget(food.id, '2026-11', 99);
  db.deleteCategory(shopping.id);
  db.setSetting('ledger.activeBook', otherBook.id); features.setCategoryBudget(travel.id, '2026-10', 444); db.setSetting('ledger.activeBook', 'default');
  const beforeCopy = db.getSetting('ledger.categoryBudgets');
  test.setFailure('settings'); assert.throws(() => features.copyCategoryBudgets('2026-10', '2026-11')); test.setFailure(false);
  assert.equal(db.getSetting('ledger.categoryBudgets'), beforeCopy, 'Failed copy must be atomic');
  assert.equal(features.copyCategoryBudgets('2026-10', '2026-11'), 1);
  assert.equal(features.copyCategoryBudgets('2026-10', '2026-11'), 0, 'Existing budgets must not be replaced');
  const budgets = features.getCategoryBudgets().filter(item => item.bookId === 'default' && item.yearMonth === '2026-11');
  assert.equal(budgets.find(item => item.categoryId === food.id).amount, 99);
  assert.equal(budgets.find(item => item.categoryId === travel.id).amount, 20.02);
  assert.ok(!budgets.some(item => item.categoryId === shopping.id));
  for (const [month, amount] of [['2026-13', 10], ['0000-01', 10], ['2026-11', 1.001], ['2026-11', Infinity]]) assert.throws(() => features.setCategoryBudget(food.id, month, amount));
  assert.throws(() => features.copyCategoryBudgets('2026-13', '2026-11'));
  db.addTransaction({ ...content, amount: 1.1, date: '2026-11-02' });
  db.addTransaction({ ...content, bookId: otherBook.id, amount: 88.8, date: '2026-11-02' });
  const progress = utils.categoryBudgetProgress(db.getAllTransactions(true), features.getCategoryBudgets(), 'default', '2026-11');
  assert.equal(progress.find(item => item.categoryId === food.id).spent, 1.1, 'Budgets must isolate books even with all-book rows');
  const saved = db.getAllTransactions()[0];
  test.setFailure('transactions'); assert.throws(() => db.restoreTransaction({ ...saved, amount: 999 })); test.setFailure(false);
  assert.equal(db.getTransaction(saved.id).amount, saved.amount, 'Failed undo/restore must not remove the stored transaction from memory');
  db = test.loadDatabase(); features = test.loadFeatures(); utils = test.loadAdvanced();
  assert.equal(features.isRecurringFinished(features.getRecurringRules().find(rule => rule.id === 'end')), true);
  assert.equal(features.copyCategoryBudgets('2026-10', '2026-11'), 0);
  test.close();
  console.log(`PASS (${platform}): recurrence previews, skips, pause/resume, anchors, completion, validation, persistence, atomic budget copying and book isolation`);
}
