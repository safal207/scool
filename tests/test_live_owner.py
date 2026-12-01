import json, os, subprocess, tempfile, time, unittest, urllib.request, urllib.error
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
TOKEN='test-only-credential-0123456789abcdef'
ORIGIN='https://safal207.github.io'

class LiveOwnerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp=tempfile.TemporaryDirectory()
        cls.addClassCleanup(cls.temp.cleanup)
        script="""const {createService}=require('./server/analytics-server.cjs'); const s=createService({dbPath:process.env.DB_PATH,ownerToken:process.env.OWNER_TOKEN,allowedOrigin:process.env.ALLOWED_ORIGIN});s.listen(0,'127.0.0.1',()=>console.log(s.address().port));"""
        cls.proc=subprocess.Popen(['node','-e',script],cwd=ROOT,env={**os.environ,'DB_PATH':str(Path(cls.temp.name)/'test.sqlite'),'OWNER_TOKEN':TOKEN,'ALLOWED_ORIGIN':ORIGIN},stdout=subprocess.PIPE,text=True)
        cls.addClassCleanup(cls.stop_server)
        port=cls.proc.stdout.readline().strip()
        if not port.isdecimal(): raise RuntimeError('Test server failed to start')
        cls.url='http://127.0.0.1:'+port
        req=urllib.request.Request(cls.url+'/api/events',data=json.dumps({'event':'lesson_start','page':'lesson','source':'youtube'}).encode(),headers={'Origin':ORIGIN,'Content-Type':'application/json'},method='POST')
        with urllib.request.urlopen(req,timeout=10) as r: assert r.status==204
        cls.pw=sync_playwright().start();cls.addClassCleanup(cls.pw.stop)
        cls.browser=getattr(cls.pw,os.environ['BROWSER']).launch();cls.addClassCleanup(cls.browser.close)
    @classmethod
    def stop_server(cls):
        cls.proc.terminate()
        try: cls.proc.wait(timeout=5)
        except subprocess.TimeoutExpired: cls.proc.kill();cls.proc.wait()
        cls.proc.stdout.close()
    def setUp(self):
        opts=dict(self.pw.devices[os.environ['DEVICE']]);opts.pop('default_browser_type',None)
        self.context=self.browser.new_context(**opts);self.addCleanup(self.context.close);self.page=self.context.new_page()
        self.page.goto(self.url+'/owner.html')
        expect(self.page.locator('#live-panel')).to_be_visible()
    def test_owner_requires_token_and_displays_only_authorized_report(self):
        token=self.page.locator('#owner-token')
        submit=self.page.get_by_role('button',name='Получить отчёт')
        token.fill('wrong');submit.tap()
        expect(self.page.locator('#status')).to_contain_text('Неверный токен')
        expect(token).to_have_value('')
        token.fill(TOKEN);submit.tap()
        expect(self.page.locator('#status')).to_contain_text('Получен отчёт сервера')
        expect(self.page.locator('.metric').filter(has_text='Начали обучение').locator('strong')).to_have_text('1')
        expect(token).to_have_value('')
        self.assertEqual(self.page.evaluate('localStorage.length + sessionStorage.length'),0)
        self.page.reload()
        expect(self.page.locator('.metric').filter(has_text='Начали обучение').locator('strong')).to_have_text('—')
if __name__=='__main__':unittest.main(verbosity=2)
