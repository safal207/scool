import json, os, threading, unittest
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
def row(event,count,source='youtube',page='lesson',date='2026-12-01'):
    return dict(date=date,source=source,page=page,event=event,count=count)
class OwnerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=str(ROOT)))
        cls.thread=threading.Thread(target=cls.server.serve_forever,daemon=True);cls.thread.start()
        cls.pw=sync_playwright().start();cls.browser=getattr(cls.pw,os.environ['BROWSER']).launch()
        cls.url=f'http://127.0.0.1:{cls.server.server_port}/owner.html'
    @classmethod
    def tearDownClass(cls):
        cls.browser.close();cls.pw.stop();cls.server.shutdown();cls.server.server_close();cls.thread.join()
    def setUp(self):
        opts=dict(self.pw.devices[os.environ['DEVICE']]);opts.pop('default_browser_type',None)
        self.context=self.browser.new_context(**opts);self.addCleanup(self.context.close);self.page=self.context.new_page()
        self.requests=[];self.page.on('request',lambda r:self.requests.append(r))
        self.page.goto(self.url)
    def upload(self,rows):
        self.page.locator('#dataset').set_input_files({'name':'test.json','mimeType':'application/json','buffer':json.dumps({'schema':1,'rows':rows}).encode()})
    def metric(self,label):
        return self.page.locator('.metric').filter(has_text=label).locator('strong')
    def test_empty_and_mobile_layout(self):
        expect(self.metric('Клики Telegram')).to_have_text('—')
        expect(self.page.locator('#funnel')).to_contain_text('Загрузи отчёт')
        self.assertTrue(self.page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1'))
        self.assertEqual(self.page.evaluate("document.querySelector('meta[name=robots]').content"),'noindex,nofollow')
    def test_import_filter_and_clear(self):
        self.upload([row('lesson_start',10),row('lesson_complete',5),row('lesson_start',2,'telegram'),row('page_view',20,'youtube','landing'),row('telegram_click',4,'youtube','landing')])
        expect(self.metric('Начали обучение')).to_have_text('12')
        expect(self.metric('Клики Telegram')).to_have_text('4')
        self.page.locator('#source').select_option('youtube')
        expect(self.metric('Начали обучение')).to_have_text('10')
        expect(self.metric('Завершения / старты')).to_have_text('50%')
        self.page.locator('#from').fill('2026-12-02')
        self.page.locator('#from').dispatch_event('change')
        expect(self.metric('Начали обучение')).to_have_text('—')
        self.page.locator('#reset-filter').tap()
        expect(self.metric('Начали обучение')).to_have_text('12')
        self.page.locator('#clear').tap()
        expect(self.metric('Начали обучение')).to_have_text('—')
    def test_invalid_upload_removes_old_stats(self):
        self.upload([row('lesson_start',10)])
        expect(self.metric('Начали обучение')).to_have_text('10')
        self.upload([row('lesson_start',-1)])
        expect(self.page.locator('#status')).to_contain_text('Некорректная')
        expect(self.metric('Начали обучение')).to_have_text('—')
    def test_file_never_sent_and_reload_forgets(self):
        self.upload([row('lesson_start',7)])
        expect(self.metric('Начали обучение')).to_have_text('7')
        self.assertFalse(any(r.method!='GET' for r in self.requests))
        self.page.reload()
        expect(self.metric('Начали обучение')).to_have_text('—')
if __name__=='__main__':unittest.main(verbosity=2)
