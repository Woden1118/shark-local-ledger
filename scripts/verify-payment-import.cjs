const assert = require('node:assert/strict');
const Papa = require('papaparse');
const fixture = require('./ledger-fixture.cjs');

// Synthetic exports cover known table layouts, not a claim of every vendor version.
const wechatHeader = ['交易时间', '交易类型', '交易对方', '商品', '收/支', '金额(元)', '支付方式', '当前状态', '交易单号', '商户单号', '备注'];
const wechatRow = (id, status = '支付成功', type = '支出', extra = {}) => {
  const row = ['2026-11-01 12:30:45', '商户消费', '午餐店', '午餐,饮料', type, '¥25.50', '零钱', status, id, 'merchant_' + id, '/'];
  for (const [index, value] of Object.entries(extra)) row[Number(index)] = value;
  return row;
};
const wechat = '微信支付账单明细\r\n微信昵称：[测试]\r\n起始时间：[2026-11-01]\r\n--------------------微信支付账单明细列表--------------------\r\n' + Papa.unparse([
  wechatHeader,
  wechatRow('100'), wechatRow('101', '已收钱', '收入'), wechatRow('102', '支付成功', '不计收支'),
  wechatRow('103', '已全额退款'), wechatRow('104', '支付中'), wechatRow('105', '未知的新状态'),
  wechatRow('106', '支付成功', '支出', { 5: '1.234' }),
  wechatRow('107', '支付成功', '支出', { 0: '2026-02-30 12:30:45' }),
  wechatRow('', '支付成功'),
  ['--------------------账单结束--------------------'],
]);
const alipayHeader = ['交易时间', '交易分类', '交易对方', '对方账号', '商品说明', '收/支', '金额', '收/付款方式', '交易状态', '交易订单号', '商家订单号', '备注', ''];
const alipay = '支付宝交易记录明细查询\r\n共 1 笔\r\n' + Papa.unparse([alipayHeader,
  ['2026-11-02 08:03:00', '交通出行', '公交', 'account', '车费', '支出', '2.00', '余额', '交易成功', '100\t', 'merchant100', '早班', ''],
]);
const oldAlipayHeader = ['交易号', '商家订单号', '交易创建时间', '付款时间', '最近修改时间', '交易来源地', '类型', '交易对方', '商品名称', '金额（元）', '收/支', '交易状态', '服务费（元）', '成功退款（元）', '备注', '资金状态'];
const oldAlipay = Papa.unparse([oldAlipayHeader,
  ['200', 'order200', '2026-11-03 01:02:03', '', '', '其他', '购物', '商家', '日用品', '13.40', '支出', '交易成功', '0', '0', '', '已支出'],
  ['201', 'order201', '2026-11-03 01:02:03', '', '', '其他', '购物', '商家', '日用品', '13.40', '支出', '交易成功', '0', '3.4', '', '已支出'],
]);

for (const platform of ['web', 'native']) {
  const test = fixture(platform);
  const db = test.loadDatabase(); const features = test.loadFeatures(); const csv = test.loadCsv();
  const first = csv.parseLedgerCSV(wechat, db.getCategories(), []);
  assert.equal(first.source, 'wechat'); assert.equal(first.transactions.length, 2);
  assert.equal(first.excluded, 4); assert.equal(first.invalid, 3); assert.equal(first.categories.length, 2);
  assert.ok(first.exclusionReasons.some(reason => reason.includes('退款')));
  assert.ok(first.exclusionReasons.some(reason => reason.includes('无法识别')));
  assert.equal(first.transactions[0].amount, 25.5); assert.equal(first.transactions[0].date, '2026-11-01');
  assert.equal(first.transactions[0].remark, '午餐店 · 午餐,饮料');
  const book = features.saveBook('导入专用'); db.setSetting('ledger.activeBook', book.id);
  assert.equal(db.importFromJSON(JSON.stringify(first)), true);
  assert.equal(db.getAllTransactions().length, 2);
  assert.ok(db.getAllTransactions().every(row => row.bookId === book.id));
  const second = csv.parseLedgerCSV(alipay, db.getCategories(), db.getAllTransactions(true));
  assert.equal(second.source, 'alipay'); assert.equal(second.transactions.length, 1);
  assert.notEqual(second.transactions[0].id, first.transactions[0].id, 'The same order number in different platforms must not collide');
  assert.equal(db.importFromJSON(JSON.stringify(second)), true);
  const old = csv.parseLedgerCSV(oldAlipay, db.getCategories(), db.getAllTransactions(true));
  assert.equal(old.source, 'alipay'); assert.equal(old.transactions.length, 1); assert.equal(old.excluded, 1);
  assert.equal(old.transactions[0].categoryName, '支付宝');
  assert.equal(db.importFromJSON(JSON.stringify(old)), true);
  db.setSetting('ledger.activeBook', 'default');
  assert.equal(db.getAllTransactions().length, 0, 'Platform imports belong to the active book');
  const reopened = test.loadDatabase(); const parser = test.loadCsv();
  assert.equal(parser.parseLedgerCSV(wechat, reopened.getCategories(), reopened.getAllTransactions(true)).duplicates, 2);
  assert.equal(parser.parseLedgerCSV(alipay, reopened.getCategories(), reopened.getAllTransactions(true)).duplicates, 1);
  // Metadata changes/reordered export ranges still deduplicate by order identity.
  const updated = Papa.unparse([wechatHeader, wechatRow('100', '支付成功', '支出', { 2: '改名商家', 5: '¥25.50' })]);
  assert.equal(parser.parseLedgerCSV(updated, reopened.getCategories(), reopened.getAllTransactions(true)).duplicates, 1);
  const generic = parser.parseLedgerCSV('类型,金额,日期\n支出,0.10,2026-11-01', reopened.getCategories(), []);
  assert.equal(generic.source, 'generic'); assert.equal(generic.excluded, 0); assert.equal(generic.transactions.length, 1);
  assert.equal(reopened.getAllTransactions(true).length, 4);
  test.close();
  console.log(`PASS (${platform}): WeChat/Alipay layouts, preambles, quoted fields, states/refunds, validation, source order deduplication, persistence and active-book imports`);
}
