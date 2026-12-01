"""Browser regression for SCHOOL-001: python tests/test_progress.py."""
import os
import threading
import unittest
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright, expect

KEY = 'ai-path-codequest-v1'
ROOT = Path(__file__).resolve().parents[1]


class ProgressTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        handler = partial(SimpleHTTPRequestHandler, directory=str(ROOT))
        cls.server = ThreadingHTTPServer(('127.0.0.1', 0), handler)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.pw = sync_playwright().start()
        engine = getattr(cls.pw, os.getenv('BROWSER', 'chromium'))
        executable = os.getenv('BROWSER_EXECUTABLE')
        cls.browser = engine.launch(**({'executable_path': executable} if executable else {}))
        cls.url = f'http://127.0.0.1:{cls.server.server_port}/index.html'

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()

    def setUp(self):
        device = os.getenv('DEVICE')
        options = dict(self.pw.devices[device]) if device else {}
        options.pop('default_browser_type', None)
        self.context = self.browser.new_context(**options)
        self.addCleanup(self.context.close)
        self.page = self.context.new_page()
        self.page.goto(self.url)

    def choose(self, index):
        button = self.page.locator('#choices button').nth(index)
        if os.getenv('DEVICE'):
            button.tap()
        else:
            button.click()

    def assert_progress(self, count):
        expect(self.page.locator('#xp')).to_have_text(f'{count * 20} XP')
        expect(self.page.locator('#score')).to_have_text(f'{count}/5')
        expect(self.page.locator('#track')).to_have_attribute('aria-valuenow', str(count))

    def stored(self):
        return self.page.evaluate('(key) => localStorage.getItem(key)', KEY)

    def seed(self, value):
        self.page.evaluate('([key, value]) => localStorage.setItem(key, value)', [KEY, value])
        self.page.reload()

    def test_correct_answer_survives_reload_before_next(self):
        self.choose(0)
        self.assert_progress(1)
        expect(self.page.locator('#next')).to_be_visible()
        self.page.reload()
        self.assert_progress(1)
        expect(self.page.locator('#step')).to_have_text('Задание 2 из 5')
        self.assertEqual(self.stored(), '1')

    def test_wrong_answer_does_not_award_xp(self):
        self.choose(1)
        self.assert_progress(0)
        self.page.reload()
        self.assert_progress(0)
        self.assertIsNone(self.stored())

    def test_next_and_reload_do_not_double_award(self):
        self.choose(0)
        self.page.locator('#next').click()
        self.page.reload()
        self.assert_progress(1)
        self.choose(1)
        self.assert_progress(2)
        self.page.reload()
        self.assert_progress(2)
        self.assertEqual(self.stored(), '2')

    def test_final_answer_survives_reload_before_finish(self):
        self.seed('4')
        self.choose(2)
        self.assert_progress(5)
        self.page.reload()
        self.assert_progress(5)
        expect(self.page.locator('#win')).to_be_visible()
        expect(self.page.locator('#quiz')).to_be_hidden()
        self.assertEqual(self.stored(), '5')

    def test_restart_clears_saved_progress(self):
        self.seed('5')
        self.page.locator('#restart').click()
        self.page.reload()
        self.assert_progress(0)
        expect(self.page.locator('#step')).to_have_text('Задание 1 из 5')
        self.assertEqual(self.stored(), '0')

    def test_existing_progress_is_compatible(self):
        self.seed('3')
        self.assert_progress(3)
        expect(self.page.locator('#step')).to_have_text('Задание 4 из 5')

    def test_invalid_saved_values_fall_back_to_zero(self):
        for value in ('invalid', '-1', '6', '1.5'):
            with self.subTest(value=value):
                self.seed(value)
                self.assert_progress(0)


    @unittest.skipUnless(os.getenv('DEVICE'), 'mobile device profile required')
    def test_mobile_layout_and_touch_labs(self):
        self.page.evaluate("window.__touchSeen = false; document.addEventListener('touchstart', () => { window.__touchSeen = true; }, {once: true})")
        self.assertEqual(self.page.evaluate('window.innerWidth'), self.page.viewport_size['width'])
        self.assertTrue(self.page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'))
        self.page.get_by_role('button', name='Начать урок').tap()
        self.assertTrue(self.page.evaluate('window.__touchSeen'), 'Expected touchstart on mobile tap')
        self.page.locator('#msg').fill('Мобильный тест')
        self.page.locator('#run').tap()
        expect(self.page.locator('#out')).to_have_text('Мобильный тест')
        self.page.locator('#add').tap()
        expect(self.page.locator('#coins')).to_have_text('15')
        self.page.locator('#buy').tap()
        expect(self.page.locator('#coins')).to_have_text('5')
        expect(self.page.locator('#buy')).to_be_disabled()
        self.page.locator('#resetCoins').tap()
        expect(self.page.locator('#coins')).to_have_text('10')
        self.choose(0)
        self.assert_progress(1)
        self.page.reload()
        self.assert_progress(1)
        self.assertTrue(self.page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'))

    @unittest.skipUnless(os.getenv('DEVICE'), 'mobile device profile required')
    def test_mobile_media_resources_and_controls(self):
        video = self.page.locator('video')
        expect(video).to_be_visible()
        self.assertTrue(video.evaluate('(v) => v.controls && v.playsInline'))
        for attr in ('src', 'poster'):
            url = video.evaluate('(v, attr) => new URL(v.getAttribute(attr), location.href).href', attr)
            response = self.context.request.get(url)
            self.assertTrue(response.ok, url)
            self.assertGreater(len(response.body()), 0)
        image = self.page.locator('img.cheat')
        image.scroll_into_view_if_needed()
        expect(image).to_be_visible()
        self.page.wait_for_function("document.querySelector('img.cheat').naturalWidth > 0")
        expect(self.page.get_by_role('link', name='Сохранить шпаргалку')).to_be_visible()


if __name__ == '__main__':
    unittest.main(verbosity=2)
