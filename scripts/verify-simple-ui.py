"""Verify the simplified primary flows in isolated browser storage."""
import os, shutil, sys
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8090'
KEY = 'shark-bookkeeping:web:v3'
OUTPUT = Path(__file__).resolve().parents[1] / '.expo'

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get('LEDGER_CHROMIUM_PATH') or shutil.which('chromium'), args=['--no-sandbox'])
    context = browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, timezone_id='Asia/Shanghai')
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    button = lambda name: page.get_by_role('button', name=name, exact=True)
    field = lambda name: page.get_by_role('textbox', name=name, exact=True)
    def records():
        return page.evaluate('(key) => JSON.parse(localStorage.getItem(key))?.transactions || []', KEY)
    def amount(value):
        for char in value:
            button('小数点' if char == '.' else '数字 ' + char).click()
    def clear_amount():
        target = button('删除一位')
        target.hover()
        page.mouse.down()
        page.wait_for_timeout(650)
        page.mouse.up()
        expect(page.get_by_test_id('entry-amount')).to_have_text('0.00')
    try:
        page.goto(BASE)
        expect(button('记一笔')).to_be_visible()
        expect(page.get_by_role('tab', name='明细', exact=True)).to_be_visible()
        expect(page.get_by_role('tab', name='我的', exact=True)).to_be_visible()
        expect(page.get_by_role('tab', name='图表', exact=True)).to_have_count(0)
        expect(page.get_by_role('tab', name='账本', exact=True)).to_have_count(0)
        expect(field('搜索账单')).to_have_count(0)
        expect(button('查看和设置本月预算')).to_have_count(0)
        expect(button('展开账单筛选')).to_have_count(0)
        box = page.get_by_test_id('add-transaction-circle').bounding_box()
        assert abs(box['x'] + box['width'] / 2 - 195) < 2
        page.screenshot(path=str(OUTPUT / 'simple-home-empty.png'))

        button('记一笔').click()
        expect(button('保存账单')).to_be_in_viewport(ratio=1)
        expect(button('保存并继续记账')).to_have_count(0)
        expect(page.get_by_role('tab', name='记账最近', exact=True)).to_have_count(0)
        expect(page.get_by_role('checkbox', name='存为常用', exact=True)).to_have_count(0)
        expect(field('记账标签')).to_have_count(0)
        for width, height in [(320, 568), (390, 844), (430, 932), (844, 390)]:
            page.set_viewport_size({'width': width, 'height': height})
            expect(button('保存账单')).to_be_in_viewport(ratio=1)
            expect(button('取消记账')).to_be_in_viewport(ratio=1)
            expect(page.get_by_test_id('keypad-date-button')).to_be_in_viewport(ratio=1)
            button('分类 医疗').scroll_into_view_if_needed()
            expect(button('分类 医疗')).to_be_in_viewport(ratio=1)
            expect(button('保存账单')).to_be_in_viewport(ratio=1)
        page.set_viewport_size({'width': 390, 'height': 844})
        button('分类 餐饮').scroll_into_view_if_needed()
        page.screenshot(path=str(OUTPUT / 'simple-entry.png'))
        amount('0.1')
        button('加号').click()
        amount('0.2')
        field('备注').click()
        expect(field('备注')).to_be_focused()
        field('备注').fill('早餐')
        expect(field('备注')).to_be_focused()
        button('完成备注').click()
        button('保存账单').click()
        assert len(records()) == 1 and records()[0]['amountCents'] == 30
        assert records()[0]['categoryId'] == 'exp_food'
        print('PASS: uncluttered home/entry, centered action, four viewport sizes, note focus, default category and direct calculation', flush=True)

        button('记一笔').click()
        page.get_by_role('tab', name='收入', exact=True).click()
        amount('8000')
        button('保存账单').click()
        assert records()[-1]['categoryId'] == 'inc_salary'
        button('记一笔').click()
        button('更多分类与常用').scroll_into_view_if_needed()
        button('更多分类与常用').click()
        button('分类 宠物').scroll_into_view_if_needed()
        button('分类 宠物').click()
        amount('35')
        field('备注').fill('猫粮')
        button('完成备注').click()
        button('保存账单').click()
        assert len(records()) == 3 and records()[-1]['categoryId'] == 'exp_pets'
        if button('关闭保存提示').is_visible(): button('关闭保存提示').click()
        expect(page.get_by_test_id('bottom-tab-dock')).to_be_in_viewport(ratio=1)
        page.wait_for_timeout(400)  # Let the closing entry modal finish its slide.
        page.screenshot(path=str(OUTPUT / 'simple-home.png'), animations='disabled')
        button('打开账单搜索').click()
        field('搜索账单').fill('早餐')
        expect(button('账单 早餐 0.30 元')).to_be_visible()
        expect(button('账单 猫粮 35.00 元')).to_have_count(0)
        button('收起账单搜索').click()
        expect(field('搜索账单')).to_have_count(0)
        expect(button('账单 猫粮 35.00 元')).to_be_visible()
        button('账单 早餐 0.30 元').click()
        button('编辑账单').click()
        clear_amount()
        amount('12')
        button('保存账单').click()
        assert len(records()) == 3
        expect(button('账单 早餐 12.00 元')).to_be_visible()
        print('PASS: income defaults, secondary categories, search expansion/reset, editing and long-press clear', flush=True)

        page.get_by_role('tab', name='我的', exact=True).click()
        expect(button('分类设置')).to_be_visible()
        expect(button('备份完整数据 JSON')).to_have_count(0)
        expect(button('定时记账')).to_have_count(0)
        button('数据备份与导入').click()
        expect(button('备份完整数据 JSON')).to_be_visible()
        button('数据备份与导入').click()
        button('安装与更新').click()
        expect(page.get_by_test_id('pwa-offline-status')).to_have_text('已可离线使用')
        button('安装与更新').click()
        button('收支统计').click()
        expect(page.get_by_role('tab', name='我的', exact=True)).to_have_attribute('aria-selected', 'true')
        page.get_by_role('tab', name='明细', exact=True).click()
        page.reload()
        expect(button('账单 早餐 12.00 元')).to_be_visible()
        page.evaluate('navigator.serviceWorker.ready')
        context.set_offline(True)
        page.reload()
        expect(button('账单 猫粮 35.00 元')).to_be_visible()
        assert len(records()) == 3
        assert not errors, errors
        print('PASS: secondary tools/update access, route navigation, saved records and offline reload', flush=True)
    except Exception:
        page.screenshot(path='/tmp/shark-simple-ui-failure.png', full_page=True)
        raise
    finally:
        browser.close()
