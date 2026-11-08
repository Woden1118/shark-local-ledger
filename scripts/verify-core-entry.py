"""Verify core entry workflows against an owned preview with isolated browser storage."""
import os
import shutil
import sys
from playwright.sync_api import sync_playwright, expect

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8090'
KEY = 'shark-bookkeeping:web:v3'


def run():
    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path=os.environ.get('LEDGER_CHROMIUM_PATH') or shutil.which('chromium'),
            headless=True, args=['--no-sandbox'])
        context = browser.new_context(
            viewport={'width': 390, 'height': 844}, is_mobile=True,
            has_touch=True, timezone_id='Asia/Shanghai')
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))

        def button(name):
            return page.get_by_role('button', name=name, exact=True)

        def records():
            return page.evaluate('(key) => JSON.parse(localStorage.getItem(key))?.transactions || []', KEY)

        def amount(value):
            for digit in str(value):
                button('小数点' if digit == '.' else '数字 ' + digit).click()

        def note(value):
            page.get_by_role('textbox', name='备注', exact=True).fill(value)
            button('完成备注').click()

        def clear_amount():
            for _ in range(len(page.get_by_test_id('entry-amount').inner_text())):
                button('删除一位').click()

        def new_entry():
            button('记一笔').click()
            button('分类 餐饮').click()

        def edit_row(name):
            button(name).click()
            button('编辑账单').click()

        try:
            page.goto(BASE)
            page.get_by_role('tab', name='我的', exact=True).wait_for()
            assert records() == []

            new_entry()
            amount('12.34')
            note('临时草稿')
            button('取消记账').click()
            expect(page.get_by_role('heading', name='这笔账还没有保存', exact=True)).to_be_visible()
            button('继续填写').click()
            expect(page.get_by_test_id('entry-amount')).to_have_text('12.34')
            expect(page.get_by_role('textbox', name='备注', exact=True)).to_have_value('临时草稿')
            assert records() == [], 'Continuing a draft must not create a transaction'
            button('取消记账').click()
            button('放弃记账').click()
            expect(button('取消记账')).to_be_hidden()
            assert records() == [], 'Discarding a draft must not create a transaction'
            print('PASS browser: cancel confirmation preserves draft; discard writes nothing', flush=True)

            new_entry()
            button('保存账单').click()
            expect(page.get_by_role('alert')).to_contain_text('请输入大于 0 的金额')
            assert records() == []
            amount('12')
            button('加号').click()
            amount('3')
            button('减号').click()
            amount('7')
            expect(page.get_by_test_id('entry-amount')).to_have_text('15-7')
            note('核心账单')
            page.get_by_role('textbox', name='备注', exact=True).focus()
            button('更多记账选项').click()
            button('保存并继续记账').click()
            expect(page.get_by_test_id('entry-amount')).to_have_text('0.00')
            expect(page.get_by_role('textbox', name='备注', exact=True)).to_have_value('')
            assert len(records()) == 1 and records()[0]['amountCents'] == 800
            original_id = records()[0]['id']
            button('取消记账').click()
            expect(button('取消记账')).to_be_hidden()
            expect(button('放弃记账')).to_be_hidden()
            print('PASS browser: zero rejected, direct arithmetic, save-and-continue clears draft', flush=True)

            edit_row('账单 核心账单 8.00 元')
            button('取消记账').click()
            expect(button('取消记账')).to_be_hidden()
            expect(button('放弃修改')).to_be_hidden()
            assert len(records()) == 1

            edit_row('账单 核心账单 8.00 元')
            clear_amount()
            amount('42.5')
            note('修改后账单')
            button('取消记账').click()
            expect(page.get_by_role('heading', name='放弃本次修改？', exact=True)).to_be_visible()
            button('继续填写').click()
            expect(page.get_by_test_id('entry-amount')).to_have_text('42.5')
            expect(page.get_by_role('textbox', name='备注', exact=True)).to_have_value('修改后账单')
            assert records()[0]['amountCents'] == 800, 'Pending edits must not mutate the stored transaction'
            button('保存账单').click()
            expect(button('账单 修改后账单 42.50 元')).to_be_visible()
            saved = records()
            assert len(saved) == 1 and saved[0]['id'] == original_id and saved[0]['amountCents'] == 4250
            print('PASS browser: unchanged edit closes directly; changed edit prompts and updates same record', flush=True)

            new_entry()
            amount('7.6')
            note('保存失败重试')
            page.evaluate('''(key) => {
                const original = Storage.prototype.setItem;
                window.restoreEntryTestStorage = () => { Storage.prototype.setItem = original; };
                Storage.prototype.setItem = function (name, value) {
                    if (name === key) throw new DOMException('Isolated storage failure', 'QuotaExceededError');
                    return original.call(this, name, value);
                };
            }''', KEY)
            button('保存账单').click()
            expect(page.get_by_role('alert')).to_contain_text('未能保存账单')
            expect(page.get_by_test_id('entry-amount')).to_have_text('7.6')
            expect(page.get_by_role('textbox', name='备注', exact=True)).to_have_value('保存失败重试')
            assert len(records()) == 1
            button('取消记账').click()
            button('继续填写').click()
            page.evaluate('window.restoreEntryTestStorage()')
            button('保存账单').click()
            expect(button('账单 保存失败重试 7.60 元')).to_be_visible()
            assert len(records()) == 2
            page.reload()
            expect(button('账单 修改后账单 42.50 元')).to_be_visible()
            expect(button('账单 保存失败重试 7.60 元')).to_be_visible()
            assert len(records()) == 2
            assert not errors, errors
            print('PASS browser: storage failure keeps draft, retry saves once, reload retains records', flush=True)
        except Exception:
            page.screenshot(path='/tmp/ledger-core-entry-failure.png', full_page=True)
            print('Saved failure screenshot /tmp/ledger-core-entry-failure.png', flush=True)
            raise
        finally:
            context.close()
            browser.close()


if __name__ == '__main__':
    run()
