#!/usr/bin/env python3
"""👥 모둠 학습지 시험 (2026-12-21): python3 tools/e2e_group.py — 가짜 Firebase + 가짜 체크보드, 가짜 이름만.
   선생님 체크보드 모둠 가져오기·저장 → 모둠으로 쓰기 → 두 학생 함께 쓰기·쓰는 중 잠금·늦게 들어와도 안 덮임·한 명 제출=모두 제출 → 다른 모둠 차단 → 수업 모드."""
import json, os, re, subprocess, sys, time
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PORT=int(os.environ.get('PORT',8792)); BASE=f'http://localhost:{PORT}/'; SHEET='kor-5-2-06-46'
TEACHER={'uid':'g1','email':'isbg9493@gmail.com','emailVerified':True}
HUB="export const configFromCode=(c)=>String(c).split('.').length===3?{}:null;export async function connectHub(){return{dbURL:'https://fakehub.test',idToken:async()=>'tok',roster:async()=>[{sid:'s01',no:1,name:'가나다'},{sid:'s02',no:2,name:'라마바'},{sid:'s03',no:3,name:'사아자'}],className:async()=>'시험반'};}"
GR={'g1':{'name':'해님','members':{'s01':True,'s02':True}},'g2':{'name':'달님','members':{'s03':True}}}
errs=[]; bad=[0]
def ok(c,m):
    print(('✅ ' if c else '❌ ')+m)
    if not c: bad[0]+=1
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(.8)
with sync_playwright() as pw:
    br=pw.chromium.launch(); ctx=br.new_context(viewport={'width':1180,'height':820})
    ctx.route('**/www.gstatic.com/firebasejs/**', lambda r: r.fulfill(path=os.path.join(ROOT,'tools/fake',r.request.url.split('/')[-1]), content_type='text/javascript'))
    ctx.route('**/wonri-engine/v1/bank-client.js', lambda r: r.fulfill(body=HUB, content_type='text/javascript'))
    ctx.route('https://fakehub.test/**', lambda r: r.fulfill(body=json.dumps(GR if '2026-12' in r.request.url else None), content_type='application/json', headers={'Access-Control-Allow-Origin':'*'}))
    ctx.route(re.compile(r'https://(fonts\.|cdn\.|www\.youtube|i\.ytimg)[^/]*/.*'), lambda r: r.fulfill(body='', content_type='text/css'))
    def page(user=None):
        p=ctx.new_page(); p.on('pageerror',lambda e: errs.append(str(e)))
        p.add_init_script("localStorage.setItem('ws:shared','1');localStorage.removeItem('ws:me');"+(f"if(!sessionStorage.getItem('__fakeuser'))sessionStorage.setItem('__fakeuser',{json.dumps(json.dumps(user))});" if user else ''))
        return p
    DB=lambda p: json.loads(p.evaluate("localStorage.getItem('__fakedb')||'{}'"))
    t=page(TEACHER); t.goto(BASE+'teacher.html'); time.sleep(1.5)
    t.click('[data-tab=keys]'); time.sleep(.3); t.fill('#kCls','1')
    t.evaluate("window.__AK_AUTO = () => 'KEY.classcheck-x.asia-southeast1'"); t.click('#kHub'); time.sleep(1); t.click('#kMake'); time.sleep(.8)
    t.click('#gHub'); time.sleep(1.2); t.evaluate('window.__AK_AUTO=null')
    print('msg:',t.inner_text('#gMsg'))
    t.click('#gSave'); time.sleep(.6)
    db=DB(t); ok(db.get('groups',{}).get('1',{}).get('g1',{}).get('m')=={'1-1':True,'1-2':True},'체크보드 모둠 → groups 저장')
    keys={v['slot']:k for k,v in db['keys'].items()}
    t.click('[data-tab=subs]'); time.sleep(.3)
    t.click('#subPick [data-s="국어"]'); time.sleep(.3); t.select_option('#pick', SHEET); time.sleep(1)
    if t.locator('#cls option[value="1"]').count(): t.select_option('#cls', '1'); time.sleep(.3)
    t.click('#tgroup'); time.sleep(.6)
    ok(DB(t)['state'][SHEET].get('group') is True,'모둠으로 쓰기 켜짐')
    ok('이제 모둠이' in t.inner_text('#toast'),'켤 때 알림: 이제 모둠이 같이 써요')
    t.click('#tgroup'); time.sleep(.6); ok(not DB(t)['state'][SHEET].get('group') and '껐어요' in t.inner_text('#toast'),'끌 때 알림: 모둠 쓰기를 껐어요')
    t.click('#tgroup'); time.sleep(.6)
    def stu(k):
        s=page(); s.goto(BASE+f'sheet.html?id={SHEET}'); time.sleep(1.2)
        s.fill('#door2 input[name=k]',k); s.click('#door2 .d2-s .d2-btn'); time.sleep(1.8); return s
    a=stu(keys['1-1']); b=stu(keys['1-2'])
    print('barA:',a.inner_text('#gbarSlot')[:120])
    a.click('[data-chips="rev_char"] button[data-v="인물"]')
    ta=a.locator('#main textarea').first; ta.click(); ta.type('가나다가 쓴 가짜 답',delay=10); time.sleep(.8)
    b.click('[data-tab]:not([data-tab=_submit]) >> nth=0'); time.sleep(1.5)
    tb=b.locator('#main textarea').first
    ok(tb.input_value()=='가나다가 쓴 가짜 답','B 화면에 A가 쓴 글이 들어옴')
    ok('sel' in (b.get_attribute('[data-chips="rev_char"] button[data-v="인물"]','class') or ''),'B 화면에 A의 고르기')
    ok(b.locator('.gbadge').count()>=1 and '쓰는 중' in b.inner_text('.gbadge >> nth=0'),'B 화면: "가나다 쓰는 중" 잠금 표시')
    ok(tb.get_attribute('readonly') is not None,'B 화면: 잠긴 칸은 못 씀')
    # A leaves field -> B can write
    a.locator('h2').first.click(); time.sleep(1.5)
    ok(b.locator('.gbadge').count()==0,'A가 칸을 떠나면 잠금 풀림')
    tb.click(); tb.press('End'); tb.type(' + 라마바 덧붙임',delay=10); time.sleep(1.2)
    ok(a.locator('#main textarea').first.input_value()=='가나다가 쓴 가짜 답 + 라마바 덧붙임','A 화면에 B가 고친 글')
    # other textarea by A simultaneously
    # B 닫음 → A가 고침 → B 다시 열기: 서버(A) 답이 이겨야 함
    bkey=keys['1-2']; b.close()
    ta=a.locator('#main textarea').first; ta.click(); ta.fill('A가 나중에 고친 답'); a.locator('h2').first.click(); time.sleep(1.5)
    b=stu(bkey); time.sleep(1.5)
    b.click('[data-tab]:not([data-tab=_submit]) >> nth=0'); time.sleep(.5)
    ok(b.locator('#main textarea').first.input_value()=='A가 나중에 고친 답','다시 들어온 B: 이 기기의 옛 답 대신 모둠 답')
    ok(a.locator('#main textarea').first.input_value()=='A가 나중에 고친 답','B가 들어와도 A 답이 덮이지 않음')
    # submit by B
    b.click('[data-tab=_submit]'); time.sleep(.3); b.click('#doSubmit'); time.sleep(.4)
    if b.locator('.dlg [data-r="1"]').count(): b.click('.dlg [data-r="1"]')
    time.sleep(2.5)
    db=DB(t); subs=db.get('subs',{}).get(SHEET,{})
    ok('1-1' in subs and '1-2' in subs,'B가 내면 A도 저절로 제출 (subs 둘 다)')
    ok(subs.get('1-1',{}).get('answers')==subs.get('1-2',{}).get('answers'),'둘의 답이 같음')
    ok(SHEET in db.get('shelves',{}).get(keys['1-1'],{}),'A 책장에도 꽂힘')
    # student 3 in other group cannot read
    c=stu(keys['1-3']); time.sleep(.5)
    ok('1-3' not in DB(c).get('subs',{}).get(SHEET,{}),'다른 모둠은 제출 안 됨')
    ok('가나다가' not in c.locator('#main textarea').first.input_value(),'다른 모둠 화면엔 안 들어옴')
    den=c.evaluate("""async()=>{const D=await import('https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js');try{await D.get(D.ref(D.getDatabase(),'gdocs/%s/1/g1'));return 'read'}catch(e){return 'denied'}}"""%SHEET)
    ok(den=='denied','다른 모둠의 답 읽기 거절')
    t.click('[data-tab=subs]'); time.sleep(.8); print('grpLine:',t.inner_text('#grpLine'))
    cm=page(TEACHER); cm.goto(BASE+f'class.html?id={SHEET}&cls=1'); time.sleep(2.5)
    for _ in range(12):
        if not cm.locator('#grpCard').is_hidden() and '해님' in cm.inner_text('#grpGrid'): break
        time.sleep(.5)
    ok(not cm.locator('#grpCard').is_hidden() and '해님' in cm.inner_text('#grpGrid'),'수업 모드: 모둠별 카드'); print('cm:',cm.inner_text('#grpGrid').replace('\n',' | '))
    # phone
    a.set_viewport_size({'width':390,'height':844}); time.sleep(.4)
    ok(a.evaluate('document.documentElement.scrollWidth')<=390,'휴대폰 폭 가로 스크롤 없음')
srv.terminate()
ok(not errs,'화면 오류 없음 '+str(errs[:3]))
print('모두 통과 ✅' if not bad[0] else f'실패 {bad[0]}'); sys.exit(1 if bad[0] else 0)
