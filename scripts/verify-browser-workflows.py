"""Run against an owned preview. Uses isolated browser storage and temporary downloads."""
import json, os, re, shutil, sys, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8090'
KEY = 'shark-bookkeeping:web:v3'

def run():
 with sync_playwright() as p, tempfile.TemporaryDirectory(prefix='ledger-qa-') as output:
  browser=p.chromium.launch(executable_path=os.environ.get('LEDGER_CHROMIUM_PATH') or shutil.which('chromium'),headless=True,args=['--no-sandbox'])
  errors=[]
  def session():
   context=browser.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,timezone_id='Asia/Shanghai',accept_downloads=True)
   page=context.new_page();page.on('pageerror',lambda error:errors.append(str(error)));page.goto(BASE)
   page.get_by_role('tab',name='我的',exact=True).wait_for()
   return context,page
  context,page=session()
  def button(name):return page.get_by_role('button',name=name,exact=True)
  def expand(name):
   if button(name).get_attribute('aria-expanded') != 'true':button(name).click()
  def tab(name):
   if name=='图表':
    page.get_by_role('tab',name='我的',exact=True).click();button('收支统计').click()
   elif name=='收支日历':
    if button('打开账单搜索').count():button('打开账单搜索').click()
    page.get_by_role('tab',name=name,exact=True).click()
   else:page.get_by_role('tab',name=name,exact=True).click()
  def data():return page.evaluate('(key)=>JSON.parse(localStorage.getItem(key))',KEY)
  def new_bill(amount,note,tags='',date=None):
   button('记一笔').click();expect(page.get_by_test_id('keypad-date-button')).to_be_in_viewport(ratio=1);button('分类 餐饮').click()
   if date:expect(page.get_by_test_id('keypad-date-button')).to_have_attribute('aria-label','键盘选择日期 '+date)
   for digit in str(amount):button('小数点' if digit=='.' else '数字 '+digit).click()
   page.get_by_role('textbox',name='备注',exact=True).fill(note)
   if tags:
    button('更多记账选项').click();page.get_by_role('textbox',name='记账标签',exact=True).fill(tags)
   button('完成备注').click();button('保存账单').click()
  try:
   # All entry controls must stay usable on a small phone and short landscape.
   page.set_viewport_size({'width':320,'height':568});button('记一笔').click()
   page.get_by_test_id('category-grid-settings').scroll_into_view_if_needed()
   expect(page.get_by_test_id('category-grid-settings')).to_be_in_viewport();expect(button('保存账单')).to_be_in_viewport()
   page.set_viewport_size({'width':844,'height':390});expect(button('保存账单')).to_be_in_viewport();button('分类 餐饮').scroll_into_view_if_needed();expect(button('分类 餐饮')).to_be_in_viewport(ratio=1)
   button('取消记账').click();page.set_viewport_size({'width':390,'height':844})
   new_bill('8','标签账单','家庭 午餐')
   assert data()['transactions'][0]['tags']==['家庭','午餐']
   button('打开账单搜索').click();page.get_by_role('textbox',name='搜索账单',exact=True).fill('家庭');expect(button('账单 标签账单 8.00 元')).to_be_visible()
   page.get_by_role('textbox',name='搜索账单',exact=True).fill('')
   print('PASS browser: compact entry, landscape save and searchable tags',flush=True)
   today=page.evaluate('new Date().toLocaleDateString("sv-SE")')
   first=today[:8]+'01'
   tab('收支日历');page.get_by_role('button',name=re.compile('^查看日历 '+first)).click();button('补记 '+first).click()
   expect(page.get_by_test_id('keypad-date-button')).to_have_attribute('aria-label','键盘选择日期 '+first)
   button('分类 餐饮').click();button('数字 9').click();button('保存账单').click()
   tab('图表');button('查看分类明细 餐饮').click();expect(button('重置所有筛选')).to_be_visible();button('重置所有筛选').click()
   tab('我的');expand('更多设置');button('分类预算').click();page.get_by_role('textbox',name='分类预算金额',exact=True).fill('50');button('保存分类预算').click()
   expect(page.get_by_text('已用 ¥17.00',exact=False)).to_be_visible();button('设置总预算为分类预算合计').click();button('关闭记账工具').click()
   print('PASS browser: daily calendar, backdated draft, chart drill-down and category budgets',flush=True)
   button('账本管理').click();page.get_by_role('textbox',name='账本名称',exact=True).fill('旅行账本旅行账本旅行账本旅行账本旅行账本');button('保存账本').click();button('切换账本 旅行账本旅行账本旅行账本旅行账本旅行账本').click()
   tab('明细');new_bill('20','旅行账单','出差')
   tab('我的');expand('更多设置');button('定时记账').click();button('新增定时记账').click()
   page.get_by_role('textbox',name='定时规则名称',exact=True).fill('每月订阅');page.get_by_role('textbox',name='定时金额',exact=True).fill('10');button('选择 餐饮').click();button('保存定时规则').click()
   assert len([row for row in data()['transactions'] if row['id'].startswith('recurring_')])==1
   button('关闭记账工具').click();page.reload();expand('更多设置');button('定时记账').click()
   assert len([row for row in data()['transactions'] if row['id'].startswith('recurring_')])==1
   button('暂停规则 每月订阅').click();button('恢复规则 每月订阅').click();button('关闭记账工具').click()
   print('PASS browser: independent books and recurring rule generation/reload/pause/resume',flush=True)
   button('记账偏好').click();page.get_by_role('switch',name='隐藏账本金额',exact=True).click();button('主题 薄荷绿').click()
   page.get_by_role('textbox',name='每月记账起始日',exact=True).fill('25');page.get_by_role('textbox',name='记账提醒时间',exact=True).fill('00:00');page.get_by_role('switch',name='开启每日记账提醒',exact=True).click();button('保存记账偏好').click()
   with page.expect_download() as pending:button('添加到系统日历').click()
   calendar=Path(output)/'reminder.ics';pending.value.save_as(calendar);assert 'RRULE:FREQ=DAILY' in calendar.read_text()
   button('关闭记账工具').click();tab('明细');expect(button('账单 旅行账单 •••• 元')).to_be_visible();tab('我的');expand('更多设置');button('记账偏好').click();page.get_by_role('switch',name='隐藏账本金额',exact=True).click();button('保存记账偏好').click();button('关闭记账工具').click();tab('明细');button('打开账单搜索').click()
   expect(page.get_by_text('账期 ',exact=False)).to_be_visible()
   assert page.evaluate('document.querySelector("meta[name=theme-color]").content')=='#A7E8CD'
   tab('我的');expand('更多设置');button('隐私锁').click();page.get_by_role('textbox',name='设置隐私解锁码',exact=True).fill('123456');page.get_by_role('textbox',name='确认隐私解锁码',exact=True).fill('123456');button('保存隐私锁').click()
   recovery=page.get_by_test_id('privacy-recovery-code').inner_text();assert len(recovery)==24
   button('立即锁定账本').click();page.get_by_role('textbox',name='账本解锁码',exact=True).fill('000000');button('解锁账本').click();expect(page.get_by_text('解锁码不正确，请重试',exact=True)).to_be_visible()
   page.get_by_role('textbox',name='账本解锁码',exact=True).fill('123456');button('解锁账本').click();button('关闭记账工具').click()
   expand('数据备份与导入')
   with page.expect_download() as pending:button('备份完整数据 JSON').click()
   backup=Path(output)/'backup.json';pending.value.save_as(backup);saved=json.loads(backup.read_text());assert len(saved['transactions'])==4 and not any(item['key'].startswith('privacy.') for item in saved['settings'])
   page.reload();button('使用恢复码解锁').click();page.get_by_role('textbox',name='隐私锁恢复码',exact=True).fill(recovery);button('解锁账本').click()
   print('PASS browser: privacy display, custom cycle, theme, daily reminder file, PIN lock and recovery',flush=True)
   restored,second=session()
   second.get_by_role('tab',name='我的',exact=True).click();second.get_by_role('button',name='数据备份与导入',exact=True).click();second.get_by_role('button',name='导入 JSON 备份',exact=True).click();second.get_by_label('选择 JSON 文件',exact=True).set_input_files(backup)
   second.get_by_role('button',name='确认合并 JSON 备份',exact=True).click();expect(second.get_by_text('导入完成，账单与设置已合并；重复记录不会重复入账。',exact=True)).to_be_visible()
   second.get_by_role('button',name='关闭 JSON 导入',exact=True).click();second.get_by_role('tab',name='明细',exact=True).click()
   expect(second.get_by_role('button',name='账单 旅行账单 20.00 元',exact=True)).to_be_visible()
   snapshot=second.evaluate('(key)=>JSON.parse(localStorage.getItem(key))',KEY);assert len(snapshot['transactions'])==4 and len(json.loads(snapshot['settings']['ledger.books']['value']))==2
   second.reload();assert len(second.evaluate('(key)=>JSON.parse(localStorage.getItem(key)).transactions',KEY))==4
   second.evaluate('navigator.serviceWorker.ready');restored.set_offline(True);second.reload();expect(second.get_by_role('tab',name='我的',exact=True)).to_be_visible()
   assert second.evaluate('(key)=>JSON.parse(localStorage.getItem(key)).transactions.length',KEY)==4
   print('PASS browser: complete file backup/restore, book metadata, no duplicates, reload and offline boot',flush=True)
   assert not errors,errors
  except Exception:
   page.screenshot(path='/tmp/ledger-complete-failure.png',full_page=True)
   print('Saved failure screenshot /tmp/ledger-complete-failure.png',flush=True)
   raise
  finally:browser.close()
if __name__=='__main__':run()
