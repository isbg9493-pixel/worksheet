#!/usr/bin/env python3
"""학습지 저장소 기본 흐름 시험 (2026-12-16)
   가짜 Firebase SDK(tools/fake/*.js — 규칙 핵심 흉내) + Playwright 로 선생님 1 + 학생 1 을 돌린다.
   쓰는 법:  python3 tools/e2e.py     (pip install playwright, playwright install chromium)
   가짜 이름만 쓴다. 진짜 학생 이름·답을 넣지 말 것.
   규칙(database.rules.json)·데이터 경로를 바꾸면 tools/fake/firebase-database.js 의 canRead/canWrite 와 이 시험도 함께 고친다."""
import json, os, re, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get('PORT', 8791)); BASE = f'http://localhost:{PORT}/'
SHEET = 'kor-5-2-06-46'
TEACHER = {'uid': 'g1', 'email': 'isbg9493@gmail.com', 'emailVerified': True}
RULES = json.load(open(os.path.join(ROOT, 'database.rules.json'), encoding='utf-8'))['rules']
RV = re.search(r"r\d{8}[a-z]", RULES['_rv']['$v']['.read']).group(0)
CODE_VER = re.search(r"RULES_VER = '(r\d{8}[a-z])'", open(os.path.join(ROOT, 'engine/teacher.js'), encoding='utf-8').read()).group(1)
HUB = "export const configFromCode=(c)=>String(c).split('.').length===3?{}:null;export async function connectHub(){return{roster:async()=>[{sid:'s01',no:1,name:'가나다'},{sid:'s02',no:2,name:'라마바'},{sid:'s03',no:3,name:'사아자'}],className:async()=>'시험반'};}"

ok_n = bad_n = 0
def check(cond, msg):
    global ok_n, bad_n
    if cond: ok_n += 1; print('  ✅', msg)
    else: bad_n += 1; print('  ❌', msg)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(.8)
try:
    with sync_playwright() as pw:
        br = pw.chromium.launch(); ctx = br.new_context(viewport={'width': 1180, 'height': 820})
        ctx.route('**/www.gstatic.com/firebasejs/**', lambda r: r.fulfill(path=os.path.join(ROOT, 'tools/fake', r.request.url.split('/')[-1]), content_type='text/javascript'))
        ctx.route('**/wonri-engine/v1/bank-client.js', lambda r: r.fulfill(body=HUB, content_type='text/javascript'))
        ctx.route(re.compile(r'https://(fonts\.|cdn\.|www\.youtube|i\.ytimg)[^/]*/.*'), lambda r: r.fulfill(body='', content_type='text/css'))
        errs = []
        def page(user=None, rv=None):
            p = ctx.new_page()
            p.on('pageerror', lambda e: errs.append(str(e)))
            p.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'PERMISSION' not in m.text and 'Failed to load resource' not in m.text else None)
            p.add_init_script(f"window.__RV={json.dumps(RV if rv is None else rv)};" + (f"if(!sessionStorage.getItem('__fakeuser'))sessionStorage.setItem('__fakeuser',{json.dumps(json.dumps(user))});" if user else ''))
            return p
        DB = lambda p: json.loads(p.evaluate("localStorage.getItem('__fakedb')||'{}'"))

        print('① 규칙 파일·코드 버전')
        check(RV == CODE_VER, f'database.rules.json 의 _rv({RV}) = teacher.js RULES_VER({CODE_VER})')

        print('② 선생님: 현황판 → 열쇠 만들기')
        t = page(TEACHER); t.goto(BASE + 'teacher.html'); time.sleep(1.5)
        check(t.locator('#door2').count() == 0 and t.locator('#tabs [data-tab]').count() >= 3, '선생님 계정이면 문 없이 현황판')
        check(t.locator('#rulesBanner').is_hidden(), '규칙이 최신이면 알림 띠 없음')
        t.click('[data-tab=keys]'); time.sleep(.3); t.fill('#kCls', '1')
        t.evaluate("window.__AK_AUTO = () => 'KEY.classcheck-x.asia-southeast1'"); t.click('#kHub'); time.sleep(1.0); t.evaluate('window.__AK_AUTO = null')   # 앱 안 입력 창(appkit.js)에 연결 코드
        check(t.input_value('#kNames') == '1 가나다\n2 라마바\n3 사아자', '📋 체크보드 명단 가져오기 → 명단 칸에 채움')
        check('roster' not in DB(t), '가져오기만으로는 저장되지 않음')
        t.click('#kMake'); time.sleep(.8)
        db = DB(t); k1 = db['roster']['1']['1']['key']; k2 = db['roster']['1']['2']['key']
        check(len(db['keys']) == 3 and db['keys'][k1]['slot'] == '1-1' and db['keys'][k1]['name'] == '가나다', '열쇠 3개 발급(keys·roster)')
        t.fill('#kNames', '1 가나다라'); t.dispatch_event('#kNames', 'input'); t.click('#kMake'); time.sleep(.6)
        check(DB(t)['roster']['1']['1'] == {'name': '가나다라', 'key': k1}, '이름만 고치면 열쇠는 그대로')

        print('③ 옛 규칙이면 알림')
        o = page(TEACHER, rv='r00000000a'); o.goto(BASE + 'teacher.html'); time.sleep(2.5)
        try: o.wait_for_selector('#rulesBanner', state='visible', timeout=5000)
        except Exception: pass
        check(o.locator('#rulesBanner').is_visible(), '게시된 규칙이 옛 판 → 알림 띠')
        o.click('[data-tab=setup]'); time.sleep(.4)
        check('옛 규칙' in o.inner_text('#rState'), '설정 탭 ⚠️ 옛 규칙'); o.close()

        print('④ 학생: 열쇠로 입장 → 쓰기 → 이어쓰기 → 제출')
        s = page(); s.goto(BASE + f'sheet.html?id={SHEET}'); time.sleep(1.5)
        check(s.locator('#door2').count() == 1, '열쇠가 없으면 문')
        s.fill('#door2 input[name=k]', 'ZZZZ9999'); s.click('#door2 .d2-s .d2-btn'); time.sleep(.8)
        check(s.locator('#door2').count() == 1 and s.inner_text('#door2 .d2-err') != '', '틀린 열쇠 → 안내')
        s.fill('#door2 input[name=k]', k1); s.click('#door2 .d2-s .d2-btn'); time.sleep(1.2)
        check(s.locator('#door2').count() == 0 and '가나다라' in s.inner_text('#meText'), '맞는 열쇠 → 이름이 보임')
        s.click('[data-chips="rev_char"] button[data-v="인물"]'); s.fill('#main textarea >> nth=0', '재미있었던 장면을 가짜로 적어 봄'); time.sleep(.5)
        check('sel' in s.get_attribute('[data-chips="rev_char"] button[data-v="인물"]', 'class'), '고르기 칸 선택')
        lv = {}
        for _ in range(36):   # 작성 중 신호는 15초에 한 번까지만 보낸다 → 그만큼 기다림
            lv = (DB(s).get('live', {}).get(SHEET, {}) or {}).get('1-1') or {}
            if lv.get('q'): break
            time.sleep(.5)
        check(bool(lv.get('q')) and isinstance(lv.get('qs'), (int, float)) and 'answers' not in lv, '🧭 작성 중 신호에 지금 문항(q)·머문 초(qs)만 — 답은 안 보냄')
        s.reload(); time.sleep(1.5)
        check(s.locator('#door2').count() == 0 and 'sel' in s.get_attribute('[data-chips="rev_char"] button[data-v="인물"]', 'class') and '가짜로' in s.input_value('#main textarea >> nth=0'), '새로고침 → 자동 입장·이어쓰기')
        s.click('[data-tab="_submit"]'); time.sleep(.4); s.click('#doSubmit'); time.sleep(.4)
        if s.locator('.dlg [data-r="1"]').count(): s.click('.dlg [data-r="1"]')
        time.sleep(1.2)
        db = DB(s); sub = db.get('subs', {}).get(SHEET, {}).get('1-1')
        check(bool(sub) and sub['key'] == k1 and sub['answers'].get('rev_char') == '인물' and sub['count'] == 1, '제출 → subs 에 답·열쇠·1회')
        check(db.get('shelves', {}).get(k1, {}).get(SHEET, {}).get('answers', {}).get('rev_char') == '인물', '제출 → 내 책장(shelves)에도')
        check('제출했어요' in s.inner_text('#main'), '제출 완료 화면')

        print('⑤ 규칙: 남의 자리·닫힌 학습지')
        den = lambda js: s.evaluate("async()=>{const D=await import('https://www.gstatic.com/firebasejs/11.0.2/firebase-database.js');try{" + js + ";return false}catch(e){return /PERMISSION/.test(String(e.code||e.message))}}")
        body = "{key:'%s',cls:1,num:2,name:'x',answers:{a:'b'},count:1,lastAt:1}"
        check(den(f"await D.set(D.ref(null,'subs/{SHEET}/1-2'),{body % k1})"), '내 열쇠로 남의 번호에 제출 → 거절')
        check(den(f"await D.set(D.ref(null,'subs/{SHEET}/1-1'),{body.replace('num:2','num:1') % k2})"), '남의 열쇠로 내 자리 덮어쓰기 → 거절')
        check(den("await D.get(D.ref(null,'roster'))") and den(f"await D.get(D.ref(null,'subs/{SHEET}'))"), '학생은 명단·남의 제출을 못 읽음')
        check(den(f"await D.set(D.ref(null,'stamps/{k1}/{SHEET}'),{{stamp:'최고예요'}})"), '학생이 도장을 찍을 수 없음')

        print('⑥ 선생님: 제출 현황 → 도장 → 닫기')
        t.click('[data-tab=subs]'); time.sleep(.3)
        t.evaluate(f"(()=>{{const p=document.querySelector('#pick');if(p&&p.value!=='{SHEET}'){{const o=[...p.options].find(o=>o.value==='{SHEET}');if(o){{p.value='{SHEET}';p.dispatchEvent(new Event('change',{{bubbles:true}}))}}}}}})()"); time.sleep(.4)
        if t.input_value('#pick') != SHEET:
            t.click('#subPick [data-s="국어"]'); time.sleep(.3); t.select_option('#pick', SHEET)
        time.sleep(1.0)
        if t.locator('#cls option[value="1"]').count(): t.select_option('#cls', '1'); time.sleep(.5)
        check(t.locator('.tile.on[data-slot="1-1"]').count() == 1, '번호판에 제출한 학생')
        # 🧭 지금 머무는 문항: 아직 안 낸 2·3번이 같은 문항에 3분째(가짜 신호를 서버에 넣고 번호판을 다시 그리게 함)
        qid = t.evaluate("(async()=>{const m=await import('./engine/blocks.js');const sh=await (await fetch('sheets/%s.json')).json();return m.buildModel(sh).cols[1].id})()" % SHEET)
        t.evaluate("(async(q)=>{const D=await import('https://www.gstatic.com/firebasejs/11.0.2/firebase-database.js');for(const n of [2,3]) await D.set(D.ref(null,'live/%s/1-'+n),{key:'T',done:'20%%',at:Date.now()-60000,q:q,qs:120});})('%s')" % (SHEET, qid)); time.sleep(.8)
        check(t.locator('#stuck').is_visible() and '2명' in t.inner_text('#stuck') and '3분' in t.inner_text('#stuck'), '🧭 지금 머무는 문항: 2명 · 평균 3분')
        t.evaluate("(async()=>{const D=await import('https://www.gstatic.com/firebasejs/11.0.2/firebase-database.js');for(const n of [2,3]) await D.set(D.ref(null,'live/%s/1-'+n),null);})()" % SHEET); time.sleep(.6)
        check(t.locator('#stuck').is_hidden(), '신호가 없으면 줄이 사라짐')
        # ⏸ 하다 멈춤: 2번이 40%까지 쓰고 20분 전에 나감 → 미제출 대신 진행률·시각, 3번(신호 없음)은 미제출
        t.evaluate("(async()=>{const D=await import('https://www.gstatic.com/firebasejs/11.0.2/firebase-database.js');await D.set(D.ref(null,'live/%s/1-2'),{key:'T',done:'40%%',at:Date.now()-20*60000});})()" % SHEET); time.sleep(.8)
        tiles = t.evaluate("Array.from(document.querySelectorAll('#board .tile')).map(x=>[x.className,x.innerText])")
        t2 = next((x for x in tiles if x[1].strip().startswith('2')), ['', '']); t3 = next((x for x in tiles if x[1].strip().startswith('3')), ['', ''])
        check('paused' in t2[0] and '하다 멈춤 40%' in t2[1] and '미제출' in t3[1] and 'paused' not in t3[0] and '하다 멈춤 1명' in t.inner_text('#countOf'), '⏸ 쓰다 나간 학생은 "하다 멈춤 40% · 시각", 안 연 학생만 미제출')
        # 📝 임시저장 보기: 2번이 쓰다 만 답(서버 임시저장)을 번호판에서 눌러 봄 — 제출 안 함 표시, 도장 없음
        t.evaluate("(async(q)=>{const D=await import('https://www.gstatic.com/firebasejs/11.0.2/firebase-database.js');const A={};A[q]='쓰다 만 가짜 답';await D.set(D.ref(null,'drafts/%s/%s'),{A:JSON.stringify(A),v:1,at:Date.now()-30000});})('%s')" % (k2, SHEET, qid)); time.sleep(.5)
        t.click('#board [data-draft="2"]'); time.sleep(.8)
        dt = t.inner_text('#detail')
        check('임시저장' in dt and '아직 제출하지 않았어요' in dt and '쓰다 만 가짜 답' in dt and t.locator('#saveStamp').count() == 0, '📝 하다 멈춤 칸을 누르면 쓰던 답(임시저장)이 보임 — 도장 없음')
        t.click('#closeDetail'); time.sleep(.3)
        check(t.locator('#detail').is_hidden(), '임시저장 보기 닫기')
        t.evaluate("(async()=>{const D=await import('https://www.gstatic.com/firebasejs/11.0.2/firebase-database.js');await D.set(D.ref(null,'drafts/%s/%s'),null);})()" % (k2, SHEET)); time.sleep(.3)
        t.evaluate("(async()=>{const D=await import('https://www.gstatic.com/firebasejs/11.0.2/firebase-database.js');await D.set(D.ref(null,'live/%s/1-2'),null);})()" % SHEET); time.sleep(.5)
        t.click('.tile.on[data-slot="1-1"]'); time.sleep(.5)
        check('인물' in t.inner_text('#detail'), '학생 답 보기')
        t.click('#detail [data-stamp="최고예요"]'); t.click('#saveStamp'); time.sleep(.8)
        check(DB(t).get('stamps', {}).get(k1, {}).get(SHEET, {}).get('stamp') == '최고예요', '도장 → stamps')
        m = page(); m.goto(BASE + 'me.html'); time.sleep(1.5); m.click(f'[data-open="{SHEET}"]'); time.sleep(.5)
        check('최고예요' in m.inner_text('body'), '학생 내 책장에 도장이 보임'); m.close()
        t.evaluate(f"(async()=>{{const D=await import('https://www.gstatic.com/firebasejs/11.0.2/firebase-database.js');await D.set(D.ref(null,'state/{SHEET}/closed'),true)}})()"); time.sleep(.8)
        check(den(f"await D.set(D.ref(null,'subs/{SHEET}/1-1'),{body.replace('num:2','num:1') % k1})"), '제출 닫힘 → 학생 제출 거절')

        print('⑦ 선생님 아닌 구글 계정')
        x = page(); x.add_init_script("window.__GOOGLE={email:'someone@example.com'}"); x.goto(BASE + 'teacher.html')
        try: x.wait_for_selector('#door2', timeout=8000)   # 느린 컴퓨터에서 1.2초로 모자랄 때가 있었음
        except Exception: pass
        check(x.locator('#door2').count() == 1, '로그인 전에는 문')
        x.click('#door2 [data-g]'); time.sleep(1.0)
        check(x.locator('#door2').count() == 1 and x.locator('#tabs').is_hidden(), '다른 계정은 현황판에 못 들어감'); x.close()

        print('ERRORS:', errs[:6])
        check(not errs, '화면 오류 없음')
        br.close()
finally:
    srv.terminate()
print(f'\n통과 {ok_n} · 실패 {bad_n}'); print('모두 통과 ✅' if not bad_n else '실패가 있어요 ❌'); sys.exit(1 if bad_n else 0)
