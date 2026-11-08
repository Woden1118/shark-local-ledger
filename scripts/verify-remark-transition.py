"""Exercise keyboard geometry in isolated browser storage; no real device data.

The mocked visualViewport reproduces WebKit's ordering: focus comes before
keyboard resize, and blur comes before the closing resize sequence. This checks
layout continuity, not the frame rate of a physical iPhone's system keyboard.
"""
import json
import os
import shutil
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8090'
KEY = 'shark-bookkeeping:web:v3'
HEIGHT = 844


def settle(page):
    page.evaluate('''() => new Promise(resolve =>
        requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))))''')


def field_top(field):
    return field.bounding_box()['y']


def viewport(page, height):
    page.evaluate('(height) => window.__setKeyboardViewport(height)', height)
    settle(page)


def near(actual, expected, message):
    assert abs(actual - expected) <= 2, f'{message}: expected {expected:.2f}, got {actual:.2f}'


with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path=os.environ.get('LEDGER_CHROMIUM_PATH') or shutil.which('chromium'),
        args=['--no-sandbox'])
    try:
        cases = [(width, bottom_inset, note_count)
                 for width in [390, 320]
                 for bottom_inset, note_count in [(0, 12), (34, 1), (34, 12), (34, 0)]]
        for width, bottom_inset, note_count in cases:
            context = browser.new_context(
                viewport={'width': width, 'height': HEIGHT}, is_mobile=True,
                has_touch=True, service_workers='block')
            context.add_init_script('''(() => {
                const viewport = new EventTarget();
                Object.assign(viewport, {height: 844, width: WIDTH, scale: 1,
                    offsetTop: 0, offsetLeft: 0, pageTop: 0, pageLeft: 0});
                Object.defineProperty(window, 'visualViewport', {value: viewport, configurable: true});
                Object.defineProperty(navigator, 'standalone', {value: true, configurable: true});
                window.__setKeyboardViewport = height => {
                    viewport.height = height;
                    viewport.dispatchEvent(new Event('resize'));
                };
                const date = new Date().toLocaleDateString('sv-SE');
                const transactions = Array.from({length: NOTE_COUNT}, (_, i) => ({
                    id: 'keyboard-note-' + i, type: 'expense', bookId: 'default',
                    amountCents: 1000, date, createdAt: i + 1, categoryId: 'exp_food',
                    categoryName: '餐饮', categoryIcon: 'restaurant-outline',
                    categoryColor: '#FF7043', remark: '横向快捷备注' + i, tags: []
                }));
                localStorage.setItem(KEY, JSON.stringify({version: 3, transactions,
                    templates: [], budgets: {}, settings: {}}));
            })();'''.replace('WIDTH', str(width)).replace('NOTE_COUNT', str(note_count)).replace('KEY', json.dumps(KEY)))
            page = context.new_page()
            # Real CSS env values reach safe-area-context as well as the keypad
            # wrapper. A zero-inset desktop simulation missed the iPhone gap.
            client = context.new_cdp_session(page)
            client.send('Emulation.setSafeAreaInsetsOverride', {
                'insets': {'top': 59 if bottom_inset else 0, 'bottom': bottom_inset,
                           'left': 0, 'right': 0}})
            errors = []
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.goto(BASE)
            page.get_by_role('button', name='记一笔', exact=True).click()
            page.get_by_role('button', name='分类 餐饮', exact=True).click()
            field = page.get_by_role('textbox', name='备注', exact=True)
            expect(field).to_be_visible()
            page.evaluate('''() => Promise.all(document.getAnimations()
                .filter(a => a.effect?.getTiming().iterations !== Infinity)
                .map(a => a.finished.catch(() => {})))''')
            settle(page)
            frame = page.get_by_test_id('entry-remark-frame')
            initial_background = frame.evaluate('(el) => getComputedStyle(el).backgroundColor')
            assert initial_background == 'rgb(246, 247, 249)', initial_background
            expect(frame).to_have_css('border-top-width', '0px')
            initial = field_top(field)
            initial_height = field.bounding_box()['height']
            keypad = page.get_by_test_id('keypad-transition')
            expect(keypad).to_be_visible()
            original_space = keypad.bounding_box()['height']
            assert original_space > 190, original_space

            field.click()
            settle(page)
            expect(field).to_be_focused()
            expect(frame).to_have_css('background-color', initial_background)
            expect(frame.get_by_role('button')).to_have_count(0)
            expect(page.get_by_role('button', name='完成备注', exact=True)).to_have_count(0)
            expect(page.get_by_test_id('amount-keypad')).to_be_visible()
            expect(keypad.locator('[inert]')).to_have_count(1)
            expect(keypad.locator('[aria-hidden="true"]')).to_have_count(1)
            near(field_top(field), initial, 'Focus must not drop the remark dock before keyboard resize')
            near(field.bounding_box()['height'], initial_height, 'Focus must preserve input height')
            near(keypad.bounding_box()['height'], original_space, 'Reserve numeric keypad space while keyboard starts')

            positions = [initial]
            heights = [HEIGHT, 824, 784, 724, 644, 564, 484]
            for previous, height in zip(heights, heights[1:]):
                viewport(page, height)
                top = field_top(field)
                assert top <= positions[-1] + 2, f'Opening bounced down at {width}px: {positions + [top]}'
                assert positions[-1] - top <= previous - height + 2, f'Opening skipped a layout step: {positions + [top]}'
                positions.append(top)
                near(keypad.bounding_box()['height'], max(0, original_space - (HEIGHT - height)),
                     'Custom keyboard space must compensate the visible system keyboard')
            assert positions[-1] < initial - 50, positions
            near(keypad.bounding_box()['height'], 0, 'Amount keypad must be fully clipped when the system keyboard is open')
            expect(page.get_by_test_id('entry-header-backdrop')).to_have_css('opacity', '1')
            expect(page.get_by_test_id('entry-category-backdrop')).to_have_css('opacity', '1')

            # The last app element must reach the visible viewport edge. This
            # catches a retained numeric safe-area padding above the OS keyboard.
            box = keypad.bounding_box()
            near(box['y'] + box['height'], heights[-1],
                 'Opened keyboard must leave no home-inset or keypad gap')
            strip = page.get_by_test_id('remark-shortcuts')
            if note_count:
                expect(strip.get_by_role('button')).to_have_count(min(10, note_count))
                last_chip = strip.get_by_role('button').first.bounding_box()
                near(heights[-1] - (last_chip['y'] + last_chip['height']), 4,
                     'Only the compact shortcut row padding may remain above keyboard')
                if note_count > 10:
                    assert strip.evaluate('(el) => el.scrollWidth > el.clientWidth')
                    strip.evaluate('(el) => el.scrollLeft = el.scrollWidth')
                scroll_before = strip.evaluate('(el) => el.scrollLeft')
                page.evaluate('''() => {
                    window.__remarkBlurCount = 0;
                    document.querySelector('[data-testid="entry-remark-input"]')
                        .addEventListener('blur', () => window.__remarkBlurCount++);
                }''')
                before_chip = field_top(field)
                note_index = 2 if note_count > 10 else 0
                shortcut = page.get_by_role('button', name=f'使用备注 横向快捷备注{note_index}', exact=True)
                for method in ['click', 'tap']:
                    getattr(shortcut, method)()
                    settle(page)
                    expect(field).to_have_value(f'横向快捷备注{note_index}')
                    expect(field).to_be_focused()
                    assert page.evaluate('window.__remarkBlurCount') == 0, 'Shortcut selection must not blur and reopen keyboard'
                expect(frame).to_have_css('background-color', initial_background)
                expect(shortcut).to_have_css('background-color', 'rgb(245, 245, 245)')
                near(field_top(field), before_chip, 'Shortcut click must not move the dock')
                assert strip.evaluate('(el) => el.scrollLeft') >= scroll_before - 2, 'Picking a shortcut must retain scroll position'
            else:
                expect(strip).to_have_count(0)
                near(heights[-1] - (field_top(field) + field.bounding_box()['height']), 4,
                     'Empty shortcut history must not reserve a blank row')

            if (width, bottom_inset, note_count) == (390, 34, 1):
                output = Path(__file__).resolve().parents[1] / '.expo' / 'entry-unified.png'
                output.parent.mkdir(exist_ok=True)
                page.screenshot(path=str(output), clip={'x': 0, 'y': 0, 'width': width, 'height': heights[-1]})

            before_blur = field_top(field)
            if note_count == 0:
                page.get_by_test_id('entry-category-backdrop').click()
            elif note_count == 1:
                page.get_by_role('button', name='填写金额', exact=True).click()
            else:
                field.press('Enter')
            expect(field).not_to_be_focused()
            settle(page)
            near(field_top(field), before_blur, 'Blur must not restore full-screen layout before the keyboard closes')
            assert page.evaluate('parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--app-keyboard-height"))') >= 350
            positions = [before_blur]
            for previous, height in zip([484, 564, 644, 724, 784, 824], [564, 644, 724, 784, 824, HEIGHT]):
                viewport(page, height)
                top = field_top(field)
                assert top >= positions[-1] - 2, f'Closing bounced upward at {width}px: {positions + [top]}'
                assert top - positions[-1] <= height - previous + 2, f'Closing skipped a layout step: {positions + [top]}'
                positions.append(top)
            near(field_top(field), initial, 'Keyboard close must restore original remark position')
            near(keypad.bounding_box()['height'], original_space, 'Restore custom keypad space')
            expect(page.get_by_test_id('amount-keypad')).to_be_visible()
            expect(keypad.locator('[inert]')).to_have_count(0)
            expect(frame).to_have_css('background-color', initial_background)
            expect(page.get_by_test_id('entry-header-backdrop')).to_have_css('opacity', '0')
            expect(page.get_by_test_id('entry-category-backdrop')).to_have_css('opacity', '0')
            expect(field).to_have_value(f'横向快捷备注{2 if note_count > 10 else 0}' if note_count else '')
            assert not errors, errors
            context.close()
            print(f'PASS {width}px, bottom inset {bottom_inset}px, {min(10, note_count)} shortcuts: no blank keyboard gap, continuous focus/open/blur/close geometry, fixed field height, focused shortcut selection and scroll retention')
    finally:
        browser.close()
