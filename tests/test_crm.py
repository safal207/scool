import os, subprocess, tempfile, unittest
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
TOKEN='test-only-credential-0123456789abcdef'
class CRMTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        temp=tempfile.TemporaryDirectory();cls.addClassCleanup(temp.cleanup)
        script="const {createService}=require('./server/analytics-server.cjs');const s=createService({dbPath:process.env.DB_PATH,ownerToken:process.env.OWNER_TOKEN,allowedOrigin:'https://safal207.github.io'});s.listen(0,'127.0.0.1',()=>console.log(s.address().port));"
        proc=subprocess.Popen(['node','-e',script],cwd=ROOT,env={**os.environ,'DB_PATH':str(Path(temp.name)/'test.sqlite'),'OWNER_TOKEN':TOKEN},stdout=subprocess.PIPE,text=True)
        def stop():
            proc.terminate()
            try: proc.wait(timeout=5)
            except subprocess.TimeoutExpired: proc.kill();proc.wait()
            proc.stdout.close()
        cls.addClassCleanup(stop)
        port=proc.stdout.readline().strip()
        if not port.isdecimal(): raise RuntimeError('Test server failed to start')
        cls.url='http://127.0.0.1:'+port
        cls.pw=sync_playwright().start();cls.addClassCleanup(cls.pw.stop)
        cls.browser=getattr(cls.pw,os.environ['BROWSER']).launch();cls.addClassCleanup(cls.browser.close)
    def test_owner_crm_full_flow(self):
        opts=dict(self.pw.devices[os.environ['DEVICE']]);opts.pop('default_browser_type',None)
        context=self.browser.new_context(**opts);self.addCleanup(context.close)
        page=context.new_page();page.goto(self.url+'/crm.html')
        expect(page.locator('#workspace')).to_be_hidden()
        page.locator('#token').fill('wrong');page.get_by_role('button',name='Открыть CRM').tap()
        expect(page.locator('#status')).to_contain_text('Неверный')
        page.locator('#token').fill(TOKEN);page.get_by_role('button',name='Открыть CRM').tap()
        expect(page.locator('#workspace')).to_be_visible()
        expect(page.locator('#token')).to_have_value('')
        self.assertEqual(page.evaluate('localStorage.length + sessionStorage.length'),0)
        page.locator('#alias').fill('Демо ученик');page.locator('#handle').fill('@demo_test')
        page.get_by_role('button',name='Добавить заявку').tap()
        expect(page.get_by_role('button',name='Открыть: Демо ученик')).to_be_visible()
        page.get_by_role('button',name='Открыть: Демо ученик').tap()
        expect(page.locator('#detail-name')).to_contain_text('Демо ученик')
        page.locator('#stage').select_option('booked');page.locator('#date').fill('2026-12-10')
        page.get_by_role('button',name='Сохранить',exact=True).tap()
        expect(page.locator('#status')).to_have_text('Изменения сохранены.')
        expect(page.locator('#history')).to_contain_text('Пробное назначено')
        self.assertTrue(page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1'))
        page.get_by_role('button',name='Удалить заявку и историю').tap()
        page.get_by_role('button',name='Да, удалить').tap()
        expect(page.locator('#status')).to_have_text('Заявка и история удалены.')
        expect(page.locator('#leads')).to_contain_text('Нет заявок')
        page.get_by_role('button',name='Закрыть CRM').tap()
        expect(page.locator('#workspace')).to_be_hidden()
        expect(page.locator('#detail-name')).to_be_empty()
if __name__=='__main__':unittest.main(verbosity=2)
