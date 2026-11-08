"""Chart period regression against an owned preview, using isolated browser storage."""
import json
import os
import shutil
import sys
from datetime import datetime, timezone

from playwright.sync_api import expect, sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8090'
KEY = 'shark-bookkeeping:web:v3'


def run():
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            executable_path=os.environ.get('LEDGER_CHROMIUM_PATH') or shutil.which('chromium'),
            headless=True, args=['--no-sandbox'])
        try:
            for start_day in [1, 15]:
                context = browser.new_context(
                    viewport={'width': 390, 'height': 844}, is_mobile=True,
                    has_touch=True, timezone_id='Asia/Shanghai', service_workers='block')
                page = context.new_page()
                errors = []
                page.on('pageerror', lambda error: errors.append(str(error)))
                page.clock.set_fixed_time(datetime(2026, 11, 5, 4, tzinfo=timezone.utc))
                rows = []
                for index, (date, cents) in enumerate([
                        ('2026-10-15', 100), ('2026-11-05', 200),
                        ('2026-11-14', 300), ('2026-11-15', 1000)]):
                    rows.append({
                        'id': f'chart-{index}', 'type': 'expense', 'bookId': 'default',
                        'amountCents': cents, 'date': date, 'createdAt': index + 1,
                        'categoryId': 'exp_food', 'categoryName': '餐饮',
                        'categoryIcon': 'restaurant-outline', 'categoryColor': '#FF7043',
                        'remark': f'图表验证{index}', 'tags': []})
                state = {'version': 3, 'transactions': rows, 'templates': [], 'budgets': {},
                         'settings': {'ledger.preferences': {'key': 'ledger.preferences',
                                     'value': json.dumps({'startDay': start_day}), 'updatedAt': 1}}}
                page.add_init_script(
                    f'if (!localStorage.getItem({json.dumps(KEY)})) '
                    f'localStorage.setItem({json.dumps(KEY)}, {json.dumps(json.dumps(state))});')
                page.goto(BASE)
                page.get_by_role('tab', name='我的', exact=True).click()
                page.get_by_role('button', name='收支统计', exact=True).click()
                month_label = '2026年 11月' if start_day == 1 else '2026-10-15 至 2026-11-14'
                expect(page.get_by_text(month_label, exact=True)).to_be_visible()
                total = page.get_by_role('button', name='显示统计总额', exact=True)
                expect(total.get_by_text('¥15.00' if start_day == 1 else '¥6.00', exact=True)).to_be_visible()
                page.get_by_role('button', name='查看下一期', exact=True).click()
                next_label = '2026年 12月' if start_day == 1 else '2026-11-15 至 2026-12-14'
                expect(page.get_by_text(next_label, exact=True)).to_be_visible()
                page.get_by_role('button', name='回到当前周期', exact=True).click()
                expect(page.get_by_text(month_label, exact=True)).to_be_visible()
                page.get_by_role('tab', name='按周查看', exact=True).click()
                expect(page.get_by_text('11月02日 ~ 11月08日', exact=True)).to_be_visible()
                expect(total.get_by_text('¥2.00', exact=True)).to_be_visible()
                page.get_by_role('tab', name='按月查看', exact=True).click()
                expect(page.get_by_text(month_label, exact=True)).to_be_visible()
                page.get_by_role('button', name='查看分类明细 餐饮', exact=True).click()
                expect(page.get_by_role('button', name='账单 图表验证1 2.00 元', exact=True)).to_be_visible()
                absent = '图表验证0 1.00' if start_day == 1 else '图表验证3 10.00'
                expect(page.get_by_role('button', name=f'账单 {absent} 元', exact=True)).to_have_count(0)
                assert not errors, errors
                context.close()
                print(f'PASS browser: startDay={start_day}, current month/week, next period, Today and chart detail range', flush=True)
        finally:
            browser.close()


if __name__ == '__main__':
    run()
