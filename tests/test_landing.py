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


    def test_release_progress_survives_landing_round_trip(self):
        self.page.get_by_role('link', name='Попробовать урок', exact=True).tap()
        expect(self.page.locator('#xp')).to_have_text('0 XP')
        self.page.locator('#choices button').first.tap()
        expect(self.page.locator('#xp')).to_have_text('20 XP')
        self.page.reload()
        expect(self.page.locator('#xp')).to_have_text('20 XP')
        expect(self.page.locator('#step')).to_have_text('Задание 2 из 5')
        self.page.get_by_role('link', name='Узнать о занятии и записаться').tap()
        expect(self.page).to_have_url(self.base + '/free-lesson.html')
        self.page.get_by_role('link', name='Попробовать урок', exact=True).tap()
        expect(self.page.locator('#xp')).to_have_text('20 XP')

    def test_public_release_contains_no_tracking_or_admin_pages(self):
        for path in ('/free-lesson.html','/index.html'):
            self.page.goto(self.base + path)
            expect(self.page.locator('script[src*="analytics"]')).to_have_count(0)
            expect(self.page.locator('a[href*="owner.html"], a[href*="crm.html"]')).to_have_count(0)
        for path in ('/owner.html','/crm.html','/analytics-config.js','/server/analytics-server.cjs'):
            self.assertEqual(self.context.request.get(self.base + path).status,404)


    def test_share_metadata_and_image(self):
        for path, url in (('/index.html','https://safal207.github.io/scool/'),('/free-lesson.html','https://safal207.github.io/scool/free-lesson.html')):
            self.page.goto(self.base + path)
            expect(self.page.locator('meta[property="og:url"]')).to_have_attribute('content',url)
            expect(self.page.locator('meta[property="og:description"]')).to_have_attribute('content', __import__('re').compile('Запишись|запишись'))
            expect(self.page.locator('meta[property="og:image"]')).to_have_attribute('content','https://safal207.github.io/scool/cover_youtube.jpg')
            expect(self.page.locator('meta[name="twitter:card"]')).to_have_attribute('content','summary_large_image')
            response=self.context.request.get(self.base+'/cover_youtube.jpg')
            self.assertTrue(response.ok)
            self.assertTrue(response.body().startswith(b'\xff\xd8'))
            self.assertGreater(len(response.body()),1000)
            expect(self.page.locator('#share-text')).to_have_value(__import__('re').compile('бесплатное'))
            self.assertTrue(self.page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1'))

    def test_share_native_payload(self):
        self.page.add_init_script("Object.defineProperty(navigator,'share',{configurable:true,value:async d=>{window.shared=d}})")
        self.page.reload()
        self.page.locator('#share-native').tap()
        expect(self.page.locator('#share-status')).to_contain_text('меню отправки')
        data=self.page.evaluate('window.shared')
        self.assertEqual(data['url'],'https://safal207.github.io/scool/free-lesson.html')
        self.assertIn('бесплатное',data['text'])

    def test_share_copy_fallback_and_telegram_link(self):
        from urllib.parse import urlparse, parse_qs
        self.page.add_init_script("Object.defineProperty(navigator,'share',{configurable:true,value:undefined});Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>{window.copied=t}}})")
        self.page.reload()
        self.page.locator('#share-native').tap()
        expect(self.page.locator('#share-status')).to_have_text('Приглашение скопировано.')
        self.assertIn('https://safal207.github.io/scool/free-lesson.html',self.page.evaluate('window.copied'))
        link=urlparse(self.page.locator('#share-telegram').get_attribute('href'))
        self.assertEqual((link.scheme,link.netloc,link.path),('https','t.me','/share/url'))
        params=parse_qs(link.query)
        self.assertEqual(params['url'],['https://safal207.github.io/scool/free-lesson.html'])
        self.assertIn('бесплатное',params['text'][0])

if __name__ == '__main__':
    unittest.main(verbosity=2)
