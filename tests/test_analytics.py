import json
import os
import threading
import unittest
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
TELEGRAM = 'https://t.me/Alexfox14'

class AnalyticsTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(('127.0.0.1', 0), partial(SimpleHTTPRequestHandler, directory=str(ROOT)))
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.pw = sync_playwright().start()
        cls.browser = getattr(cls.pw, os.getenv('BROWSER', 'chromium')).launch()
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
        self.events = []
        self.context.route('**/analytics-events', self.collect)

    def collect(self, route):
        self.events.append(route.request.post_data_json)
        route.fulfill(status=204, body='')

    def enable_mock(self):
        self.context.route('**/analytics-config.js', lambda route: route.fulfill(
            status=200, content_type='application/javascript',
            body="window.AI_PATH_ANALYTICS_ENDPOINT = '/analytics-events';"))

    def event(self, name):
        return self.page.expect_request(lambda r: r.url.endswith('/analytics-events') and
                                        r.post_data_json.get('event') == name)

    def test_default_is_disabled(self):
        self.page.goto(self.base + '/index.html?utm_source=youtube')
        expect(self.page.get_by_role('button', name='Разрешить аналитику')).to_have_count(0)
        self.page.get_by_role('button', name='Начать урок').tap()
        self.page.locator('video').dispatch_event('play')
        self.assertEqual(self.events, [])

    def test_decline_and_revoke(self):
        self.enable_mock()
        self.page.goto(self.base + '/index.html?utm_source=youtube')
        expect(self.page.get_by_role('button', name='Разрешить аналитику')).to_be_visible()
        self.page.get_by_role('button', name='Без аналитики').tap()
        self.page.get_by_role('button', name='Начать урок').tap()
        self.assertEqual(self.events, [])
        self.page.get_by_role('button', name='Настройки аналитики').tap()
        with self.event('page_view'):
            self.page.get_by_role('button', name='Разрешить аналитику').tap()
        self.page.get_by_role('button', name='Настройки аналитики').tap()
        self.page.get_by_role('button', name='Без аналитики').tap()
        self.page.reload()
        self.page.get_by_role('button', name='Начать урок').tap()
        self.assertEqual([x['event'] for x in self.events], ['page_view'])

    def test_funnel_and_allowlisted_payload(self):
        self.enable_mock()
        self.context.route(TELEGRAM, lambda route: route.fulfill(status=200, body='stub'))
        self.page.goto(self.base + '/index.html?utm_source=youtube&private=secret')
        with self.event('page_view') as req:
            self.page.get_by_role('button', name='Разрешить аналитику').tap()
        self.assertEqual(req.value.post_data_json, {'event':'page_view','page':'lesson','source':'youtube'})
        self.assertIsNone(req.value.header_value('referer'))
        with self.event('video_start'):
            self.page.locator('video').dispatch_event('play')
        with self.event('video_complete'):
            self.page.locator('video').dispatch_event('ended')
        with self.event('lesson_start'):
            self.page.get_by_role('button', name='Начать урок').tap()
        self.page.locator('#msg').fill('личный текст')
        self.page.locator('#run').tap()
        for i, answer in enumerate([0,1,2,1]):
            self.page.locator('#choices button').nth(answer).tap()
            self.page.locator('#next').tap()
        with self.event('lesson_complete'):
            self.page.locator('#choices button').nth(2).tap()
        with self.event('landing_open'):
            self.page.get_by_role('link', name='Узнать о занятии и записаться').tap()
        expect(self.page).to_have_url(self.base + '/free-lesson.html')
        with self.event('telegram_click') as cta:
            self.page.locator('.cta').first.tap()
        self.assertEqual(cta.value.post_data_json, {'event':'telegram_click','page':'landing','source':'youtube'})
        expect(self.page).to_have_url(TELEGRAM)
        self.assertTrue(all(set(e) == {'event','page','source'} for e in self.events))
        self.assertNotIn('secret', json.dumps(self.events))
        self.assertNotIn('личный текст', json.dumps(self.events, ensure_ascii=False))
        self.assertEqual(sum(e['event']=='lesson_start' for e in self.events), 1)

    def test_unknown_source_is_not_transmitted(self):
        self.enable_mock()
        self.page.goto(self.base + '/free-lesson.html?utm_source=private-person')
        with self.event('page_view') as req:
            self.page.get_by_role('button', name='Разрешить аналитику').tap()
        self.assertEqual(req.value.post_data_json['source'], 'other')

if __name__ == '__main__':
    unittest.main(verbosity=2)
