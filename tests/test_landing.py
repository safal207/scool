import os
import threading
import unittest
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
TELEGRAM = 'https://t.me/Alexfox14'

class LandingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(('127.0.0.1', 0), partial(SimpleHTTPRequestHandler, directory=str(ROOT)))
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.pw = sync_playwright().start()
        cls.browser = getattr(cls.pw, os.environ['BROWSER']).launch()
        cls.base = f'http://127.0.0.1:{cls.server.server_port}'

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()

    def setUp(self):
        opts = dict(self.pw.devices[os.environ['DEVICE']])
        opts.pop('default_browser_type', None)
        self.context = self.browser.new_context(**opts)
        self.addCleanup(self.context.close)
        self.page = self.context.new_page()
        self.page.goto(self.base + '/free-lesson.html')

    def test_mobile_layout_and_cover(self):
        expect(self.page.locator('h1')).to_be_visible()
        self.page.wait_for_function("document.querySelector('.cover').naturalWidth > 0")
        self.assertTrue(self.page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1'))
        self.assertGreaterEqual(self.page.locator('.cta').first.bounding_box()['height'], 44)

    def test_every_signup_link_targets_telegram(self):
        links = self.page.locator('a.cta')
        expect(links).to_have_count(3)
        for link in links.all():
            expect(link).to_have_attribute('href', TELEGRAM)
        # Intercept external navigation. Never send a message or contact the account.
        self.context.route(TELEGRAM, lambda route: route.fulfill(status=200, content_type='text/plain', body='Telegram navigation stub'))
        links.first.tap()
        expect(self.page).to_have_url(TELEGRAM)
        expect(self.page.locator('body')).to_have_text('Telegram navigation stub')

    def test_faq_expands_by_touch(self):
        faq = self.page.locator('details').first
        faq.locator('summary').tap()
        expect(faq.locator('p')).to_be_visible()
        faq.locator('summary').tap()
        expect(faq.locator('p')).to_be_hidden()

    def test_lesson_round_trip(self):
        self.page.get_by_role('link', name='Попробовать урок', exact=True).tap()
        expect(self.page).to_have_url(self.base + '/index.html')
        expect(self.page.locator('h1')).to_contain_text('Python + C++')
        self.page.get_by_role('link', name='Узнать о занятии и записаться').tap()
        expect(self.page).to_have_url(self.base + '/free-lesson.html')

if __name__ == '__main__':
    unittest.main(verbosity=2)
