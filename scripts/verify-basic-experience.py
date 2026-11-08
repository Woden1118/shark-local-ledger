"""Core entry/detail regression against an owned preview, using isolated storage."""
import os, re, shutil, sys
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8090'
KEY = 'shark-bookkeeping:web:v3'

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get('LEDGER_CHROMIUM_PATH') or shutil.which('chromium'), args=['--no-sandbox'])
    context = browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, timezone_id='Asia/Shanghai')
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(BASE)
    button = lambda name: page.get_by_role('button', name=name, exact=True)
    field = lambda name: page.get_by_role('textbox', name=name, exact=True)
    def data():
        return page.evaluate('(key) => JSON.parse(localStorage.getItem(key))', KEY) or {'transactions': [], 'templates': []}
    def digits(value):
        for digit in value:
            button('小数点' if digit == '.' else '数字 ' + digit).click()
    def note(value):
        field('备注').fill(value)
        button('完成备注').click()
    def category(name):
        button('分类 ' + name).scroll_into_view_if_needed()
        button('分类 ' + name).click()
    def clear_amount():
        for _ in range(len(page.get_by_test_id('entry-amount').inner_text())):
            button('删除一位').click()
    def open_note_options():
        field('备注').focus()
        if not field('记账标签').count():
            button('更多记账选项').click()
    def new_entry():
        button('记一笔').click()
        expect(page.get_by_test_id('entry-amount')).to_have_text('0.00')
    try:
        page.get_by_role('tab', name='我的', exact=True).wait_for()
        new_entry()
        button('取消记账').click()
        expect(button('记一笔')).to_be_visible()
        new_entry()
        digits('12')
        button('加号').click()
        note('尚未保存的草稿')
        button('取消记账').click()
        expect(page.get_by_text('这笔账还没有保存', exact=True)).to_be_visible()
        button('继续填写').click()
        expect(page.get_by_test_id('entry-amount')).to_have_text('12+')
        expect(field('备注')).to_have_value('尚未保存的草稿')
        page.get_by_test_id('keypad-date-button').click()
        page.keyboard.press('Escape')
        expect(page.get_by_test_id('entry-amount')).to_be_visible()
        button('取消记账').click()
        button('放弃记账').click()
        assert len(data()['transactions']) == 0
        print('PASS browser: clean exit, unfinished draft protection, nested date back, explicit discard', flush=True)

        new_entry()
        expect(page.get_by_role('tab', name='记账最近', exact=True)).to_have_count(0)
        page.get_by_role('tab', name='收入', exact=True).click()
        expect(field('分类搜索关键词')).to_have_count(0)
        expect(button('分类 工资')).to_be_visible()
        page.get_by_role('tab', name='支出', exact=True).click()
        category('餐饮')
        note('前一笔餐饮备注')
        category('交通')
        note('前一笔交通备注')
        digits('12.34')
        open_note_options()
        button('保存并继续记账').click()
        expect(page.get_by_test_id('entry-amount')).to_have_text('0.00')
        expect(field('分类搜索关键词')).to_have_count(0)
        assert len(data()['transactions']) == 1
        category('餐饮')
        expect(field('备注')).to_have_value('')
        digits('8')
        long_note = '午餐与同事聚餐，保存完整备注。' * 6
        field('备注').fill(long_note)
        open_note_options()
        field('记账标签').fill('家庭 午餐')
        button('完成备注').click()
        button('保存账单').click()
        assert len(data()['transactions']) == 2
        print('PASS browser: type selection, hidden extras and continuation clears all category notes', flush=True)

        row = button('账单 ' + long_note + ' 8.00 元')
        row.click()
        detail = page.get_by_test_id('transaction-details-sheet')
        expect(detail.get_by_text(long_note, exact=True)).to_be_visible()
        expect(detail.get_by_text('#家庭', exact=True)).to_be_visible()
        expect(detail.get_by_text('日常账本', exact=True)).to_be_visible()
        for width, height in [(320, 568), (844, 390), (390, 844)]:
            page.set_viewport_size({'width': width, 'height': height})
            expect(button('编辑账单')).to_be_in_viewport(ratio=1)
            expect(button('删除这笔账单')).to_be_in_viewport(ratio=1)
            expect(button('关闭账单详情')).to_be_in_viewport(ratio=1)
            detail.get_by_text(long_note, exact=True).scroll_into_view_if_needed()
            expect(detail.get_by_text(long_note, exact=True)).to_be_in_viewport(ratio=1)
        output = Path(__file__).resolve().parents[1] / '.expo'
        page.screenshot(path=str(output / 'verification-basic-detail.png'))
        button('编辑账单').click()
        expect(field('备注')).to_have_value(long_note)
        button('取消记账').click()
        expect(button('记一笔')).to_be_visible()
        row.click()
        button('编辑账单').click()
        clear_amount()
        digits('9.56')
        button('取消记账').click()
        button('继续填写').click()
        button('保存账单').click()
        assert len(data()['transactions']) == 2
        edited_row = button('账单 ' + long_note + ' 9.56 元')
        edited_row.click()
        button('账单存为常用').click()
        button('确定').click()
        assert len(data()['templates']) == 1
        edited_row.click()
        button('删除这笔账单').click()
        button('删除').click()
        assert len(data()['transactions']) == 1
        button('撤销').click()
        assert len(data()['transactions']) == 2
        expect(edited_row).to_be_visible()
        print('PASS browser: responsive full detail, clean/dirty edits, template, delete and undo', flush=True)

        new_entry()
        category('餐饮')
        digits('25')
        note('写入失败重试')
        page.evaluate('''() => {
          window.originalSetItem = Storage.prototype.setItem;
          Storage.prototype.setItem = function(key, value) {
            if (key === 'shark-bookkeeping:web:v3') throw new DOMException('Test quota', 'QuotaExceededError');
            return window.originalSetItem.call(this, key, value);
          };
        }''')
        button('保存账单').click()
        expect(page.get_by_text('未能保存账单，请重试。输入内容已保留。', exact=True)).to_be_visible()
        expect(page.get_by_test_id('entry-amount')).to_have_text('25')
        expect(field('备注')).to_have_value('写入失败重试')
        assert len(data()['transactions']) == 2
        page.evaluate('() => { Storage.prototype.setItem = window.originalSetItem; }')
        button('保存账单').click()
        assert len(data()['transactions']) == 3
        button('账单 写入失败重试 25.00 元').click()
        button('编辑账单').click()
        other_page = context.new_page()
        other_page.goto(BASE)
        other_page.get_by_role('tab', name='我的', exact=True).wait_for()
        other_page.evaluate('''key => {
          const state = JSON.parse(localStorage.getItem(key));
          state.transactions = state.transactions.filter(tx => tx.remark !== '写入失败重试');
          localStorage.setItem(key, JSON.stringify(state));
        }''', KEY)
        other_page.close()
        button('数字 1').click()
        button('保存账单').click()
        expect(page.get_by_text('这笔账单已被删除，请返回明细后重新记账。', exact=True)).to_be_visible()
        assert len(data()['transactions']) == 2
        button('取消记账').click()
        button('放弃修改').click()
        page.reload()
        expect(edited_row).to_be_visible()
        assert len(data()['transactions']) == 2
        page.evaluate('navigator.serviceWorker.ready')
        context.set_offline(True)
        page.reload()
        expect(edited_row).to_be_visible()
        assert len(data()['transactions']) == 2
        assert not errors, errors
        print('PASS browser: failed write retry, deleted-record conflict, reload and offline persistence', flush=True)
    except Exception:
        page.screenshot(path='/tmp/ledger-basic-experience-failure.png', full_page=True)
        print('Failure screenshot: /tmp/ledger-basic-experience-failure.png', flush=True)
        raise
    finally:
        browser.close()
