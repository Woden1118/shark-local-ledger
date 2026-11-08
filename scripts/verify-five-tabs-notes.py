"""Five tabs, capped scrolling notes and chart values in isolated mobile storage."""
import json, shutil
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=shutil.which('chromium'), args=['--no-sandbox'])
    for width in [390, 320]:
        context = browser.new_context(viewport={'width': width, 'height': 844}, is_mobile=True, has_touch=True, service_workers='block')
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto('http://127.0.0.1:8090')
        date = page.evaluate('new Date().toLocaleDateString("sv-SE")')
        rows = [dict(id=f'note-{i}', type='expense', bookId='default', amountCents=1000, date=date, createdAt=i+1, categoryId='exp_food', categoryName='餐饮', categoryIcon='restaurant-outline', categoryColor='#FF7043', remark=f'餐饮备注{i}', tags=[]) for i in range(12)]
        rows.append(dict(rows[0], id='transport', categoryId='exp_transport', categoryName='交通', categoryIcon='bus-outline', amountCents=8000, remark='交通备注'))
        page.evaluate('(state) => localStorage.setItem("shark-bookkeeping:web:v3", JSON.stringify(state))', dict(version=3, transactions=rows, templates=[], budgets={}, settings={}))
        page.reload()
        for label in ['明细', '图表', '账本', '我的']:
            expect(page.get_by_role('tab', name=label, exact=True)).to_be_visible()
        page.get_by_role('tab', name='图表', exact=True).click()
        expect(page.get_by_text('60.0%', exact=True).first).to_be_visible()
        expect(page.get_by_text('40.0%', exact=True).first).to_be_visible()
        expect(page.get_by_text('¥120.00', exact=True).first).to_be_visible()
        expect(page.get_by_text('¥80.00', exact=True).first).to_be_visible()
        page.get_by_role('tab', name='走势视图', exact=True).click()
        expect(page.get_by_text('支出排行榜', exact=True)).to_be_visible()
        page.get_by_role('tab', name='账本', exact=True).click()
        expect(page.get_by_role('tab', name='账本', exact=True)).to_have_attribute('aria-selected', 'true')
        page.get_by_role('button', name='记一笔', exact=True).click()
        page.get_by_role('button', name='分类 餐饮', exact=True).click()
        field = page.get_by_role('textbox', name='备注', exact=True)
        field.click()
        strip = page.get_by_test_id('remark-shortcuts')
        expect(strip.get_by_role('button')).to_have_count(10)
        expect(page.get_by_role('button', name='使用备注 交通备注', exact=True)).to_have_count(0)
        assert strip.evaluate('(el) => el.scrollWidth > el.clientWidth')
        strip.evaluate('(el) => el.scrollLeft = el.scrollWidth')
        page.get_by_role('button', name='使用备注 餐饮备注2', exact=True).click()
        expect(field).to_have_value('餐饮备注2')
        expect(page.get_by_test_id('keypad-transition').locator('[inert]')).to_have_count(1)
        field.fill('新备注')
        Path('app-source/.expo').mkdir(exist_ok=True)
        page.screenshot(path=f'app-source/.expo/notes-{width}.png')
        field.press('Enter')
        page.get_by_role('button', name='数字 5', exact=True).click()
        page.get_by_role('button', name='保存账单', exact=True).click()
        page.reload()
        page.get_by_role('button', name='记一笔', exact=True).click()
        page.get_by_role('button', name='分类 餐饮', exact=True).click()
        expect(page.get_by_test_id('remark-shortcuts').get_by_role('button')).to_have_count(10)
        expect(page.get_by_role('button', name='使用备注 新备注', exact=True)).to_be_visible()
        assert not errors, errors
        context.close()
    browser.close()
print('PASS: five tabs, chart amounts and proportions, horizontal ten-note limit, selection, save and reload at 320/390px')
