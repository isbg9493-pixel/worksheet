#!/usr/bin/env python3
"""👥 웹앱 모둠 쓰기 시험 (2026-12-22): python3 tools/e2e_group_app.py — 가짜 Firebase, 가짜 이름만.
   극본만 함께·나머지는 각자 / 쓰는 중 잠금 / 늦게 들어와도 안 덮임 / 장면 바꾸기 막기 / 제출은 각자 / 다른 모둠 차단 / 모둠 끄면 혼자."""
import json, os, re, subprocess, sys, time
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PORT=int(os.environ.get('PORT',8793)); BASE=f'http://localhost:{PORT}/'; SHEET='prj-5-2-movie-01-app'
TEACHER={'uid':'g1','email':'isbg9493@gmail.com','emailVerified':True}
errs=[]; bad=[0]
def ok(c,m):
    print(('✅ ' if c else '❌ ')+m)
    if not c: bad[0]+=1
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(.8)
with sync_playwright() as pw:
    br=pw.chromium.launch(args=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']); ctx=br.new_context(viewport={'width':1080,'height':810},permissions=['microphone'])
    ctx.route('**/www.gstatic.com/firebasejs/**', lambda r: r.fulfill(path=os.path.join(ROOT,'tools/fake',r.request.url.split('/')[-1]), content_type='text/javascript'))
    ctx.route(re.compile(r'https://(fonts\.|cdn\.)[^/]*/.*'), lambda r: r.fulfill(body='', content_type='text/css'))
    def page(user=None):
        p=ctx.new_page(); p.on('pageerror',lambda e: errs.append(str(e)))
        p.add_init_script("if(top===window){localStorage.setItem('ws:shared','1');localStorage.removeItem('ws:me')}"+(f"if(!sessionStorage.getItem('__fakeuser'))sessionStorage.setItem('__fakeuser',{json.dumps(json.dumps(user))});" if user else ''))
        return p
    DB=lambda p: json.loads(p.evaluate("localStorage.getItem('__fakedb')||'{}'"))
    t=page(TEACHER); t.goto(BASE+'teacher.html'); t.wait_for_timeout(1500)
    t.click('[data-tab=keys]'); t.wait_for_timeout(300); t.fill('#kCls','1'); t.fill('#kNames','1 가나다\n2 라마바\n3 사아자'); t.dispatch_event('#kNames','input'); t.click('#kMake'); t.wait_for_timeout(900)
    keys={v['slot']:k for k,v in DB(t)['keys'].items()}
    t.evaluate("""async()=>{const D=await import('https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js');await D.set(D.ref(D.getDatabase(),'groups/1'),{g1:{name:'해님',m:{'1-1':true,'1-2':true}},g2:{name:'달님',m:{'1-3':true}}})}""")
    t.click('[data-tab=subs]'); t.wait_for_timeout(300); t.click('#subPick [data-s="프로젝트"]'); t.wait_for_timeout(300); t.select_option('#pick',SHEET); t.wait_for_timeout(1000)
    ok(t.is_visible('#tgroup'),'현황판: 웹앱에도 [모둠으로 쓰기] 단추'); 
    def stu(k):
        s=page(); s.goto(BASE+f'sheet.html?id={SHEET}'); s.wait_for_timeout(1200); s.fill('#door2 input[name=k]',k); s.click('#door2 .d2-s .d2-btn'); s.wait_for_timeout(2500); return s
    F=lambda s: s.frame_locator('#appFrame')
    def go(s,i): F(s).locator(f'#band [data-step="{i}"]').dispatch_event('click'); s.wait_for_timeout(500)
    z=stu(keys['1-1']); go(z,8); ok(F(z).locator('#gbar').count()==0,'모둠을 안 켜면 혼자 쓰기 그대로'); z.close()
    t.click('#tgroup'); t.wait_for_timeout(700); ok(DB(t)['state'][SHEET].get('group') is True,'모둠으로 쓰기 켜짐')
    a=stu(keys['1-1']); b=stu(keys['1-2']); a.wait_for_timeout(1000)
    go(a,0); ok('해님' in F(a).locator('#gbar').inner_text() and '라마바' in F(a).locator('#gbar').inner_text(),'모둠 띠: 이름과 모둠원')
    go(a,1); F(a).locator('.bingo button').first.click(); go(a,7); go(b,7)
    F(a).locator('[data-sc="헤어짐"]').click(); b.wait_for_timeout(1500)
    ok('sel' in F(b).locator('[data-sc="헤어짐"]').get_attribute('class'),'A가 고른 장면이 B에도')
    go(a,8); go(b,8)
    L=lambda s,i,f='t': F(s).locator(f'[data-gk="L{i}_{f}"]')
    L(a,0).click(); L(a,0).press_sequentially('잘 다녀와',delay=20); b.wait_for_timeout(1500)
    ok(L(b,0).input_value()=='잘 다녀와','A의 대사가 B 화면에'); ok('가나다 쓰는 중' in F(b).locator('.gwho').first.inner_text() and L(b,0).get_attribute('readonly') is not None,'B: "가나다 쓰는 중" 잠금')
    L(b,1).click(); L(b,1).press_sequentially('다녀올게요',delay=20); a.wait_for_timeout(1500)
    ok(L(a,1).input_value()=='다녀올게요' and L(a,0).input_value()=='잘 다녀와','동시에 다른 줄 쓰기: 둘 다 남음')
    ok(a.evaluate("document.getElementById('appFrame').contentDocument.activeElement.dataset.gk")=='L0_t','친구가 써도 내가 쓰던 칸에서 안 튕김')
    go(a,7); F(a).locator('[data-sc="날기 연습"]').click(); a.wait_for_timeout(400)
    ok('쓰고 있어요' in F(a).locator('#mtext').inner_text() and not F(a).locator('#mno').is_visible(),'친구가 쓰는 중이면 장면 못 바꿈'); F(a).locator('#myes').click()
    ok(L(b,1).input_value()=='다녀올게요','B의 글 그대로')
    F(b).locator('h2').click(); L(b,1).evaluate('e=>e.blur()'); b.wait_for_timeout(1200); go(a,8)
    ok(F(a).locator('.gwho').count()==0,'칸을 떠나면 잠금 풀림')
    L(b,2,'j').select_option('웃으며'); F(b).locator('[data-ladd]').click(); a.wait_for_timeout(1500)
    ok(L(a,2,'j').input_value()=='웃으며' and L(a,4).count()==1,'지문 고르기·한 줄 더도 함께')
    b.close(); L(a,1).fill('나중에 고친 대사'); L(a,1).evaluate('e=>e.blur()'); a.wait_for_timeout(1500)
    b=stu(keys['1-2']); go(b,8); ok(L(b,1).input_value()=='나중에 고친 대사' and L(a,1).input_value()=='나중에 고친 대사','다시 들어온 B의 옛 답이 모둠 답을 안 덮음')
    go(b,1); ok(F(b).locator('.bingo button.sel').count()==0,'빙고는 각자')
    go(a,9); go(b,9)
    F(b).locator('[data-role="1"]').click(); a.wait_for_timeout(1500)
    ok('라마바' in F(a).locator('[data-role="1"]').inner_text(),'역할: B가 맡은 로즈가 A 화면에 B 이름으로')
    F(a).locator('[data-role="1"]').click(); ok('맡은 역할' in F(a).locator('#mtext').inner_text(),'친구가 맡은 역할은 못 뺏음'); F(a).locator('#myes').click()
    ok(F(b).locator('.script .my').count()>=1 and all('로즈' in x for x in F(b).locator('.script .my').all_inner_texts()),'내 대사만 색칠')
    F(b).locator('[data-audio="r_1"] button').first.click(); b.wait_for_timeout(1500)
    F(a).locator('[data-role="0"]').click(); b.wait_for_timeout(1500)
    ok('가나다' in F(b).locator('[data-role="0"]').inner_text() and b.evaluate("document.getElementById('appFrame').contentWindow.AUD.isRecording()"),'녹음 중에 친구가 역할을 골라도 녹음이 안 끊김')
    b.screenshot(path='/tmp/gr.png')
    b.evaluate("document.getElementById('appFrame').contentWindow.AUD.stopRecording()"); a.wait_for_timeout(2500)
    ok('🎤✓' in F(a).locator('[data-role="1"]').inner_text(),'녹음하면 친구 화면에 🎤✓')
    go(a,8); L(a,0).fill('조심히 다녀와'); L(a,0).evaluate('e=>e.blur()'); b.wait_for_timeout(1500)
    ok('조심히 다녀와' in F(b).locator('#scr').inner_text(),'역할 녹음 쪽: 극본이 따라 바뀜')
    go(a,11); a.screenshot(path='/tmp/ga.png'); F(a).locator('#wsSend').click(); F(a).locator('#wsTip .yes').click(); a.wait_for_timeout(2500)
    sb=DB(t).get('subs',{}).get(SHEET,{}); ok(set(sb)=={'1-1'} and '조심히 다녀와' in sb['1-1']['answers']['script'],'제출은 각자(모둠 극본 포함)')
    ok(sb['1-1']['answers'].get('roles')=='해설' and 'r_1' not in sb['1-1']['answers'],'맡은 역할만 답에')
    t.wait_for_timeout(800); ok('냄 1/2명' in t.inner_text('#grpLine'),'현황판 모둠 줄: 냄 1/2명')
    c=stu(keys['1-3']); go(c,8); ok('조심히' not in F(c).locator('#sheet').inner_text() and '달님' in F(c).locator('#gbar').inner_text() if F(c).locator('#gbar').count() else True,'다른 모둠에는 안 보임')
    m=page(TEACHER); m.goto(BASE+f'class.html?id={SHEET}&cls=1'); m.wait_for_timeout(5000); ok('냄 1/2명' in (m.locator('#grpGrid').text_content() or ''),'수업 모드 모둠 카드')
    go(b,8); b.wait_for_timeout(300); L(a,0).count(); go(a,8); L(a,2).click(); b.wait_for_timeout(900); b.screenshot(path='/tmp/gb.png')
    go(b,11); F(b).locator('#wsSend').click(); F(b).locator('#wsTip .yes').click(); b.wait_for_timeout(3000)
    au=DB(t).get('audio',{}).get(SHEET,{}).get('1-2',{}).get('items',{}); ok(list(au)==['r_1'] and au['r_1'].startswith('data:audio/'),'B의 로즈 녹음이 선생님께')
    go(b,9)
    b.set_viewport_size({'width':390,'height':844}); b.wait_for_timeout(500); ok(b.evaluate("(()=>{const d=document.getElementById('appFrame').contentDocument.documentElement;return d.scrollWidth<=d.clientWidth})()"),'휴대폰 폭 가로 스크롤 없음'); b.screenshot(path='/tmp/gp.png')
srv.terminate()
ok(not errs,'화면 오류 없음 '+str(errs[:3]))
print('모두 통과 ✅' if not bad[0] else f'실패 {bad[0]}'); sys.exit(1 if bad[0] else 0)
