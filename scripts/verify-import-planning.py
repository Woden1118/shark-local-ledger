"""Exercise CSV migration and recurring planning against an isolated local preview."""
import datetime, json, os, shutil, sys
from playwright.sync_api import sync_playwright, expect

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8090'
KEY = 'shark-bookkeeping:web:v3'
WECHAT = '''微信支付账单明细
起始时间：[2026-10-01 00:00:00] 终止时间：[2026-10-31 23:59:59]
交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态,交易单号,商户单号,备注
2026-10-03 12:30:00,商户消费,午餐店,午餐,支出,￥25.50,零钱,支付成功,wx-lunch-1,m-1,同事聚餐
2026-10-04 08:00:00,转账,家人,转账,收入,100.00,零钱,已收钱,wx-transfer-2,m-2,/
2026-10-05 09:00:00,零钱提现,银行,提现,不计收支,20.00,零钱,提现成功,wx-cash-3,m-3,/
2026-10-06 10:00:00,退款,商店,退货,收入,5.00,零钱,退款成功,wx-refund-4,m-4,/
'''
ALIPAY = '''支付宝交易记录明细查询
交易时间,交易分类,交易对方,对方账号,商品说明,收/支,金额,收/付款方式,交易状态,交易订单号,商家订单号,备注
2026-10-07 12:30:00,餐饮美食,早餐店,shop,早餐,支出,8.80,余额,交易成功,ali-breakfast-1,m-1,
2026-10-08 12:30:00,日用百货,商店,shop,日用品,支出,12.00,余额,交易关闭,ali-closed-2,m-2,
'''

def run():
 with sync_playwright() as p:
  browser = p.chromium.launch(executable_path=os.environ.get('LEDGER_CHROMIUM_PATH') or shutil.which('chromium'), headless=True, args=['--no-sandbox'])
  context = browser.new_context(viewport={'width':320,'height':568}, is_mobile=True, has_touch=True, timezone_id='Asia/Shanghai')
  page = context.new_page(); errors = []
  page.on('pageerror', lambda error: errors.append(str(error)))
  def button(name): return page.get_by_role('button', name=name, exact=True)
  def field(name): return page.get_by_role('textbox', name=name, exact=True)
  def expand(name):
   if button(name).get_attribute('aria-expanded') != 'true': button(name).click()
  def data(): return page.evaluate('(key)=>JSON.parse(localStorage.getItem(key))', KEY)
  try:
   page.goto(BASE); page.get_by_role('tab', name='我的', exact=True).click()
   expand('数据备份与导入')
   button('导入 CSV 账单').click(); field('CSV 账单内容').fill(WECHAT); button('预览 CSV 导入').click()
   expect(page.get_by_text('已识别：微信支付账单', exact=True)).to_be_visible()
   expect(page.get_by_text('新增 2 笔', exact=True)).to_be_visible()
   expect(page.get_by_text('重复 0 笔 · 无效 0 笔 · 不计入收支 2 笔（会跳过）', exact=True)).to_be_visible()
   assert not (data() or {}).get('transactions'), 'Preview must not write transactions'
   button('确认导入 2 笔账单').click()
   assert len(data()['transactions']) == 2
   field('CSV 账单内容').fill(WECHAT); button('预览 CSV 导入').click()
   expect(page.get_by_text('新增 0 笔', exact=True)).to_be_visible()
   assert len(data()['transactions']) == 2
   field('CSV 账单内容').fill(ALIPAY); button('预览 CSV 导入').click()
   expect(page.get_by_text('已识别：支付宝账单', exact=True)).to_be_visible()
   button('确认导入 1 笔账单').click()
   rows = data()['transactions']; assert len(rows) == 3
   assert sum(row['amountCents'] for row in rows if row['type'] == 'expense') == 3430
   assert sum(row['amountCents'] for row in rows if row['type'] == 'income') == 10000
   button('关闭 CSV 导入').click()
   print('PASS browser: platform CSV preview, exclusions, import, exact totals and repeated import', flush=True)

   expand('更多设置')
   button('定时记账').click(); button('新增定时记账').click()
   field('定时规则名称').fill('每日餐费'); field('定时金额').fill('15.50')
   button('选择 餐饮').click(); button('每天').click(); button('保存定时规则').click()
   today = datetime.date.fromisoformat(page.evaluate('new Date().toLocaleDateString("sv-SE")'))
   tomorrow = (today + datetime.timedelta(days=1)).isoformat()
   day_after = (today + datetime.timedelta(days=2)).isoformat()
   rule = data()['settings']['ledger.recurring']['value']
   assert json.loads(rule)[0]['nextDate'] == tomorrow
   assert len(data()['transactions']) == 4
   expect(page.get_by_text(tomorrow + ' · 餐饮', exact=True)).to_have_count(1)
   button('跳过下一期 每日餐费').click(); button('确认跳过').click()
   assert json.loads(data()['settings']['ledger.recurring']['value'])[0]['nextDate'] == day_after
   assert len(data()['transactions']) == 4, 'Skipping must not create a transaction'
   expect(page.get_by_text(tomorrow + ' · 餐饮', exact=True)).to_have_count(0)
   expect(page.get_by_text(day_after + ' · 餐饮', exact=True)).to_have_count(1)
   button('暂停规则 每日餐费').click()
   expect(page.get_by_text('未来 30 天没有待记账单', exact=True)).to_be_visible()
   button('恢复规则 每日餐费').click()
   expect(page.get_by_text(day_after + ' · 餐饮', exact=True)).to_have_count(1)
   button('关闭记账工具').click(); page.reload(); expand('更多设置'); button('定时记账').click()
   assert len(data()['transactions']) == 4
   assert json.loads(data()['settings']['ledger.recurring']['value'])[0]['nextDate'] == day_after
   print('PASS browser: upcoming plans, confirmed skip, pause/resume and persistence without duplicate billing', flush=True)
   assert not errors, errors
  except Exception:
   page.screenshot(path='/tmp/ledger-import-planning-failure.png', full_page=True)
   raise
  finally:
   browser.close()

if __name__ == '__main__': run()
