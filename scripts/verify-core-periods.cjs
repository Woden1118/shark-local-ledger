const assert = require('node:assert/strict');
const fixture = require('./ledger-fixture.cjs');

for (const platform of ['web', 'native']) {
  const test = fixture(platform);
  let db = test.loadDatabase();
  const features = test.loadFeatures();
  const ledger = test.loadLedger();
  const category = db.getCategories('expense')[0];
  const content = { type: 'expense', categoryId: category.id, categoryName: category.name, categoryIcon: category.icon, categoryColor: category.color, remark: '账期验证' };
  features.savePreferences({ startDay: 15 });
  const before = db.addTransaction({ ...content, amount: 0.1, date: '2026-10-14' });
  const first = db.addTransaction({ ...content, amount: 0.1, date: '2026-10-15' });
  const second = db.addTransaction({ ...content, amount: 0.2, date: '2026-11-05' });
  db.addTransaction({ ...content, amount: 0.3, date: '2026-11-14' });
  db.addTransaction({ ...content, amount: 10, date: '2026-11-15' });

  const reference = ledger.billingMonthReference('2026-11-05', 15);
  assert.equal(reference, '2026-10-01', 'Today before the billing start must select the current, not future, billing month');
  assert.equal(db.getDateRangeForPeriod('month', reference).start, '2026-10-15');
  assert.equal(db.getDateRangeForPeriod('month', reference).end, '2026-11-14');
  assert.equal(db.getCategoryStats('expense', 'month', reference)[0].amount, 0.6);
  assert.equal(db.getTrendData('expense', 'month', reference).total, 0.6);
  assert.equal(db.getMonthlySummary(2026, 10).totalExpense, 0.6);

  const currentAnchor = ledger.billingMonthAnchor(2026, 10, 15, '2026-11-05');
  assert.equal(currentAnchor, '2026-11-05', 'Switching the current month to week must show the week containing today');
  const week = db.getDateRangeForPeriod('week', currentAnchor);
  assert.equal(week.start, '2026-11-02');
  assert.equal(week.end, '2026-11-08');
  assert.equal(db.getTrendData('expense', 'week', currentAnchor).total, 0.2);
  assert.equal(ledger.billingMonthReference(currentAnchor, 15), reference, 'Week/month switching keeps the same calendar anchor');
  assert.equal(ledger.billingMonthAnchor(2026, 9, 15, '2026-11-05'), '2026-09-15');
  assert.equal(ledger.billingMonthAnchor(2026, 11, 1, '2026-11-05'), '2026-11-05');
  assert.equal(ledger.billingMonthReference('2026-01-05', 15), '2025-12-01');
  assert.equal(ledger.billingMonthReference('2026-11-15', 15), '2026-11-01');
  const next = ledger.shiftPeriod(reference, 'month', 1);
  assert.equal(ledger.billingMonthReference(ledger.billingMonthAnchor(2026, 11, 15, '2026-11-05'), 15), next, 'Next period remains the requested labeled month');

  // Editing a bill across the boundary must move both totals and chart data.
  db.updateTransaction({ ...second, date: '2026-11-15', amount: 0.25 });
  assert.equal(db.getMonthlySummary(2026, 10).totalExpense, 0.4);
  assert.equal(db.getTrendData('expense', 'month', reference).total, 0.4);
  assert.equal(db.getMonthlySummary(2026, 11).totalExpense, 10.25);
  db.deleteTransaction(first.id);
  assert.equal(db.getMonthlySummary(2026, 10).totalExpense, 0.3);
  db.restoreTransaction(first);
  db = test.loadDatabase();
  assert.equal(db.getMonthlySummary(2026, 10).totalExpense, 0.4, 'Delete undo survives a reload');
  assert.equal(db.getTransaction(before.id).date, '2026-10-14');
  assert.equal(db.getAllTransactions().length, 5);
  db.deleteTransaction(first.id);
  assert.throws(() => db.updateTransaction({ ...first, amount: 100 }), /已被删除/, 'Editing a bill deleted elsewhere must fail rather than report a phantom save');
  assert.equal(db.getTransaction(first.id), null);

  const rows = Array.from({ length: 205 }, (_, index) => ({ ...first, id: `many-${index}`, amount: 0.01, date: '2026-11-05' }));
  rows.push(...Array.from({ length: 3 }, (_, index) => ({ ...first, id: `older-${index}`, amount: 0.1, date: '2026-11-04' })));
  const firstPage = ledger.visibleTransactionGroups(rows, 200);
  assert.equal(firstPage.length, 1);
  assert.equal(firstPage[0].transactions.length, 200);
  assert.equal(firstPage[0].totalExpense, 2.05, 'A day subtotal includes its bills beyond the rendered page');
  const crossDay = ledger.visibleTransactionGroups(rows, 206);
  assert.equal(crossDay.length, 2);
  assert.equal(crossDay[0].transactions.length, 205);
  assert.equal(crossDay[1].transactions.length, 1);
  assert.equal(crossDay[1].totalExpense, 0.3, 'The last partial day also retains its full subtotal');
  assert.equal(ledger.visibleTransactionGroups(rows, 0).length, 0);
  assert.equal(ledger.visibleTransactionGroups(rows, 500).flatMap(group => group.transactions).length, 208);
  assert.equal(rows.length, 208, 'Pagination must not mutate the filtered source rows');
  test.close();
  console.log(`PASS (${platform}): current week/month anchors, custom billing boundaries, year crossing, exact totals, edit/delete/undo/reload, missing edits and full paginated day subtotals`);
}
