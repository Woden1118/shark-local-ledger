"""Core detail/filter regression on an owned preview with isolated browser data."""
import os, re, shutil, sys
from playwright.sync_api import sync_playwright, expect

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8090'
KEY = 'shark-bookkeeping:web:v3'

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get('LEDGER_CHROMIUM_PATH') or shutil.which('chromium'), headless=True, args=['--no-sandbox'])
    context = browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, timezone_id='Asia/Shanghai', service_workers='block')
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    def button(name): return page.get_by_role('button', name=name, exact=True)
    def tab(name):
        if name == '图表':
            page.get_by_role('tab', name='我的', exact=True).click()
            button('收支统计').click()
        else:
            page.get_by_role('tab', name=name, exact=True).click()
    def data(): return page.evaluate('(key) => JSON.parse(localStorage.getItem(key))', KEY)
    def seed(snapshot):
        page.evaluate('([key, value]) => localStorage.setItem(key, JSON.stringify(value))', [KEY, snapshot])
        page.reload()
        button('记一笔').wait_for()
    try:
        page.goto(BASE)
        button('记一笔').click()
        button('分类 餐饮').click()
        for key in '12.34': button('小数点' if key == '.' else '数字 ' + key).click()
        note = '与家人一起吃午餐，备注完整显示。' * 6
        page.get_by_role('textbox', name='备注', exact=True).fill(note)
        button('完成备注').click()
        button('保存账单').click()
        row = button('账单 ' + note + ' 12.34 元')
        expect(row.get_by_text('餐饮', exact=True)).to_be_visible()
        row.click()
        expect(page.get_by_test_id('transaction-detail-amount')).to_have_text('−¥12.34')
        expect(page.get_by_test_id('transaction-details-sheet').get_by_text(note, exact=True)).to_be_visible()
        for width, height in [(320, 568), (844, 390)]:
            page.set_viewport_size({'width': width, 'height': height})
            for name in ['关闭账单详情', '编辑账单', '账单存为常用', '删除这笔账单']:
                expect(button(name)).to_be_in_viewport(ratio=1)
        button('账单存为常用').click()
        button('确定').click()
        assert len(data()['templates']) == 1
        row.click()
        button('删除这笔账单').click()
        button('取消').click()
        assert len(data()['transactions']) == 1
        row.click()
        button('删除这笔账单').click()
        button('删除').click()
        assert len(data()['transactions']) == 0
        button('撤销').click()
        assert len(data()['transactions']) == 1
        page.reload()
        expect(row).to_be_visible()
        print('PASS: full detail, category subtitle, narrow/landscape actions, template, delete/cancel/undo/reload', flush=True)

        page.set_viewport_size({'width': 390, 'height': 844})
        snapshot = data()
        original = snapshot['transactions'][0]
        today = original['date']
        month_start = today[:8] + '01'
        previous = page.evaluate('date => { const d = new Date(date + "T12:00:00"); d.setDate(0); return d.toLocaleDateString("sv-SE"); }', month_start)
        snapshot['transactions'] = [{**original, 'id': 'page-' + str(i), 'amountCents': 1, 'remark': '分页账单' + str(i), 'createdAt': i} for i in range(205)]
        snapshot['transactions'].append({**original, 'id': 'previous-month', 'date': previous, 'amountCents': 500, 'remark': '上月账单', 'createdAt': 1000})
        seed(snapshot)
        expect(page.get_by_text('支出: 2.05', exact=True)).to_be_visible()
        assert page.get_by_role('button', name=re.compile('^账单 分页账单')).count() == 200
        button('显示更多账单').click()
        assert page.get_by_role('button', name=re.compile('^账单 分页账单')).count() == 205
        expect(page.get_by_text('支出: 2.05', exact=True)).to_be_visible()

        # A chart date range must be replaced when choosing another scope.
        tab('图表')
        button('查看分类明细 餐饮').click()
        expect(page.get_by_text('上月账单', exact=True)).not_to_be_visible()
        button('筛选全部月份').click()
        expect(page.get_by_text('全部月份 · 206 笔（筛选结果）', exact=True)).to_be_visible()
        button('显示更多账单').click()
        expect(button('账单 上月账单 5.00 元')).to_be_visible()
        button('筛选所选月份').click()
        expect(button('账单 上月账单 5.00 元')).not_to_be_visible()
        tab('收支日历')
        button('筛选全部月份').click()
        expect(page.get_by_role('tab', name='明细列表', exact=True)).to_have_attribute('aria-selected', 'true')
        button('显示更多账单').click()
        expect(button('账单 上月账单 5.00 元')).to_be_visible()
        page.get_by_role('button', name=re.compile('^选择账单月份 ')).click()
        year, month = map(int, previous[:7].split('-'))
        button(f'{year}年{month}月').click()
        expect(button('账单 上月账单 5.00 元')).to_be_visible()
        expect(button('账单 分页账单204 0.01 元')).not_to_be_visible()
        page.get_by_role('button', name=re.compile('^选择账单月份 ')).click()
        year, month = map(int, today[:7].split('-'))
        button(f'{year}年{month}月').click()
        expect(button('账单 分页账单204 0.01 元')).to_be_visible()
        expect(button('账单 上月账单 5.00 元')).not_to_be_visible()
        print('PASS: full daily subtotal during pagination, chart/calendar/all-month scopes and month switching', flush=True)

        # Details obey the shared privacy preference, including after reload.
        snapshot = data()
        snapshot['settings']['ledger.preferences'] = {'value': '{"hideAmounts":true}', 'updatedAt': 1}
        seed(snapshot)
        button('账单 分页账单204 •••• 元').click()
        expect(page.get_by_test_id('transaction-detail-amount')).to_have_text('−¥••••')
        assert not errors, errors
        print('PASS: hidden detail amounts and no browser runtime errors', flush=True)
    except Exception:
        page.screenshot(path='/tmp/shark-core-details-failure.png', full_page=True)
        raise
    finally:
        browser.close()
