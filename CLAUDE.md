# CLAUDE.md — 웹학습지 저장소 규칙집

수업 PPT를 교사가 진행하는 동안 학생이 아이패드로 바로 쓰는 웹 학습지 모음.
GitHub Pages(정적) + Firebase Realtime DB(제출 보관) 구조. 현재는 광호 선생님 1인용, 나중에 나눔용으로 확장 예정.

## 작업 방식 (광호 선생님 요청)
- **수업 PPT를 받으면**: 묻지 않고 그 차시에 맞는 학습지를 만들어 이 앱에 바로 넣는다. (`sheets/{id}.json` 작성 → `catalog.json` 추가 → 로컬 테스트 → main에 커밋·푸시)
  - PPT의 흐름(복습 → 활동 → 정리)을 탭으로, 발문·낱말·정답·예시 답을 블록으로 옮긴다. 그림·도식 활동은 `draw` 블록.
  - 과목·학년·학기·단원·차시는 PPT 표지에서 읽는다. 애매하면 가장 그럴듯하게 정하고 답할 때 알려 준다.
  - 끝나면 학습지 주소와 선생님 미리보기 주소(`&preview=1`)를 알려 준다.

- **웹앱(HTML 학습지)을 받으면**: 아래 '웹앱 학습지 꽂기' 순서로 넣는다. (골든벨·글쓰기·카드섬 같은 큰 앱은 대상 아님)
- **PDF를 받으면**: PPT처럼 웹 학습지(json)로 바꿔 넣는다. PDF 원본·쪽 이미지는 올리지 않는다(직접 만든 것이든 교과서든).

## 절대 규칙
1. **학생 이름·답이 들어간 파일은 절대 커밋하지 않는다.** (xlsx, json 덤프, 스크린샷 모두) 테스트 데이터는 가짜 이름만.
2. **교과서 지문 전문을 넣지 않는다.** 저장소와 사이트가 공개라서. 문항, 낱말 뜻, 한두 문장 인용까지만. 노래 가사(광고·방송 랩 포함)도 옮겨 적지 않는다 — 영상(자막)으로 보여 주고, 예시 랩은 직접 지은 것만.
3. 수업 PPT 자체(이미지 포함)를 저장소에 올리지 않는다. (출판사·원저작자 저작권, 타 사이트 업로드 금지 조건)
   - 이미지 예외 (광호 선생님 결정, 2026-12-17): 그림·사진은 PPT 파일째가 아니라 **필요한 이미지만 골라** `img/{학습지id}/`에 jpg(가로 1000px 이하)로 넣고 `img` 블록으로 쓴다.
     - **저작권이 끝난 옛 자료**(1800년대~1900년대 초 사진·문서·판화·엽서 등 원본): 그대로 사용. `cap`에 무엇·언제인지.
     - **교과서 그림·사진·지도**: 출처를 밝히고 인용 가능. 꼭 필요한 것만, `credit`에 `출처: ○○출판사 사회 5-2 ○○쪽`처럼.
     - 넣지 않는 것: PPT 제작자가 직접 그린 삽화·캐릭터, 기관 워터마크가 찍힌 사진, 출처를 모르는 요즘 사진 → 필요하면 직접 그린 SVG로.
4. 학생 xlsx의 `data` 시트 형식(1행 키 / 2행 값, `sheetId·cls·num·name·done·문항id…·sc_점수키`)은 바꾸지 않는다. 오프라인 합치기가 이 형식에 기대고 있음.
5. 문항 id는 한 번 배포하면 바꾸지 않는다. 문항을 고치면 json의 `version`을 1 올린다. (기기 임시저장은 id로 답을 찾음)

## 폴더 구조
```
index.html            대문(로그인) → 학습지 저장소(책꽂이 화면) (sheets/catalog.json)
sheet.html            학생 화면 (?id=학습지id)
teacher.html          선생님 현황판 (구글 로그인, 실시간 제출, 도장·코멘트, 반 전체 xlsx, 학생 열쇠·카드 인쇄, 파일 합치기)
me.html               학생 '내 책장' (제출한 학습지 모음, 도장·코멘트, 나의 성장)
engine/common.js      유틸, 학습지 불러오기, Firebase 연결, 기기 임시저장, 화면 안 확인창
engine/blocks.js      문항 블록 정의 + buildModel(학습지 → 칸 목록·채점)
engine/export.js      xlsx 만들기(학생/반 전체), 사진 엑셀 조립(fflate로 drawing·media 끼워 넣기), 학생 파일 읽기
engine/snap.js        학습지+답 → 탭별 사진(JPEG). 화면을 찍지 않고 json·답으로 캔버스에 직접 그림 (학생·현황판 공용)
engine/sheet.js       학생 화면 흐름
engine/teacher.js     현황판 흐름
engine/me.js          내 책장 흐름
engine/beat.js        쿵짝 박자 연습기 (beat 블록)
engine/audio.js       녹음 칸 (녹음·재생, 기기 IndexedDB 보관, 제출용 dataURL 만들기)
engine/keys.js        학생 책장 열쇠 (만들기·확인·기기 저장)
engine/bridge.js      웹앱 연결 장치 (앱 HTML이 불러 씀: 학생 정보·임시저장·완성도·제출)
engine/autobridge.js  웹앱 자동 연결 (localStorage 바꿔치기·입력칸 수집·이름 자동·제출 단추)
engine/door.js        공용 로그인 화면 (책꽂이 색감 흐린 빛 배경 + 반투명 유리 카드, 화면 한가운데, 학생 열쇠/선생님 구글 전환)
engine/shelf.css      책꽂이 디자인 (목록·내 책장 공용)
engine/ws.css         디자인 시스템 (색은 json theme 또는 과목 색)
engine/subjects.js    과목 목록·순서·기본 색
engine/firebase-config.js  Firebase 웹 설정 + 선생님 이메일 (비어 있으면 파일 제출 모드)
vendor/xlsx.mini.min.js    SheetJS 0.18.5 mini (CDN 안 거침)
vendor/fflate.js           fflate 0.8.2 (zip 읽기·쓰기, MIT) — 사진 엑셀·학생별 zip
sheets/catalog.json   목록
sheets/{id}.json      학습지 하나 = 파일 하나 (type:'app'이면 웹앱 학습지)
apps/{id}/index.html  웹앱 학습지 HTML
engine/hub-roster.js  📋 체크보드 명단 가져오기 (자체개발앱 공용, 사계절 나무와 같은 파일): 현황판 열쇠 탭 [📋 체크보드 명단 가져오기] → 명단 칸에 채우기만, 저장은 [열쇠 만들기]. 명단은 체크보드에 한 번만 올린다
tools/e2e.py          🧪 자동 시험: `python3 tools/e2e.py` → '모두 통과 ✅' (가짜 Firebase + Playwright, 가짜 이름만)
tools/fake/*.js       가짜 Firebase SDK (로그인·DB·규칙 핵심 흉내) — 규칙·경로를 바꾸면 canRead/canWrite 도 함께
database.rules.json   Realtime DB 보안 규칙 (선생님 이메일 포함, 바꾸면 Firebase 콘솔 규칙 탭에 다시 붙여넣기)
```

## 학습지 id 규칙
`과목-학년-학기-단원(2자리)-차시` 예) `kor-5-2-06-46`
과목(책)은 `engine/subjects.js`에 정한 9개: kor 국어, soc 사회, mat 수학, sci 과학, eng 영어, mus 음악, art 미술, cre 창체, prj 프로젝트.
프로젝트는 여러 교과를 묶은 융합 수업용: id 예) `prj-5-2-xmas-03` (단원 자리에 프로젝트 이름 영문 짧게, 차시 자리에 회차). json `unit`에 프로젝트 이름, `lesson`에 '3회차'처럼.
학습지 json의 `subject`는 한글 과목명. `theme`를 빼면 과목 기본 색을 씀. 과목을 늘릴 때는 subjects.js에 한 줄 추가.

## 🎯 성취기준 (2026-12-17)
- `data/standards.json`: 2022 개정 초등 성취기준 607개 `{c:코드, g:'5~6', s:교과, t:내용}` (출처: 광호 선생님이 준 '초등 성취기준 검색' GAS 페이지, PDF 줄바꿈 깨짐만 손봄. [6실03-05]는 원문이 잘려 있음, [6과01-02]는 원본 순서상 맨 끝).
- **학습지를 넣을 때 `catalog.json` 항목에 `"std": ["6사05-02", …]`를 꼭 단다.** (학습지 json에도 같이 두면 좋음) 코드는 standards.json에 있는 것만.
- 책꽂이: 과목 책장 정렬 '성취기준별' · 첫 화면 [🎯 성취기준으로 보기] = `index.html#std`(학년군·교과·학습지 있는 것만·검색). 검색창은 코드로도 찾음.

## 📅 계기교육 학습지 달력 (2026-12-17, `index.html#vid`, `data/videos.json`)
- 기념일 `occasions[{md:'12-25', name, from:'12-18', to:'12-25'}]` — from~to가 **보여 줄 기간**(기본 7일 전~당일, 선생님이 바꾸라 하면 바꿈). 오늘이 기간 안이면 맨 위 '🔔 지금 할 계기교육'에 뜸. 기념일 목록은 직접 정리한 것.
- 영상 `videos[{yt:유튜브id, title, min, grades, occ:['12-25'], sheet:학습지id}]` — **sheet가 붙은 영상만 달력에 보임**(학습지 없는 영상은 숨김).
- **작업 방식: 선생님이 영상 링크 + 자막 스크립트를 주면** (스크립트는 선생님의 '유튜브 스크립트 추출기'로 뽑음)
  1. 스크립트 흐름대로 학습지 json을 만든다: 보기 전(예상) → 보면서(장면 순서대로 빈칸·고르기, 필요하면 `video` 블록 start/end로 구간 나눔) → 본 뒤(정리·내 생각·실천). 스크립트에 없는 내용은 묻지 않는다. 스크립트 전문은 넣지 않는다(한두 문장 인용까지).
     - **영상 위치 지침 (광호 선생님 결정, 2026-12-17)**: 혼자 보는 학생도 있으니 **영상은 '보면서' 상자 맨 위, 그 장면 문제 바로 위에 둔다.** '보기 전' 탭에는 영상을 두지 않는다(먼저 예상하게). 장면 탭마다 영상 블록을 하나씩 넣는다.
       - 스크립트에 시간이 있으면 장면마다 `start`·`end`(초)로 그 구간만 나오게 자른다. 시간이 없으면 장면마다 전체 영상을 넣고 title에 '이 장면을 찾아 봐요'처럼 안내하며, 선생님께 시간 포함 스크립트를 부탁한다.
  2. id: `cre-gg-{MMDD}-{번호2자리}` (예 `cre-gg-1025-01`), subject '창체', unit '계기교육', lesson 기념일 이름. catalog에 grade·semester(그 수업 학년·학기)와 `std`(관련 있으면) 달기.
  3. videos.json에 영상(occ·sheet)을 넣고, 그 날짜 기념일이 없으면 occasions에 기간과 함께 추가.
- 영상 고르기는 자투리타임(jaturi.me) 참고. 사이트 글(요약·활용 팁)은 옮기지 않는다.

## 📚 주제별 교육 책장 (2026-12-17, `index.html#t-{코드}`, `data/topics.json`)
- 첫 화면 '주제별 교육 책장': 📅 계기교육 달력 + 14개 주제 — 2022 개정 범교과 학습 주제 10개(안전·건강, 인성, 진로, 민주시민, 인권, 다문화, 통일, 독도, 경제·금융, 환경·지속가능발전)를 학교 쓰임에 맞게 나누고 학교폭력예방·생명존중·장애인식개선·디지털·미디어(정보통신윤리·미디어 리터러시·AI)를 더함.
- 코드: safety 안전, health 건강·보건, bully 학교폭력예방, life 생명존중, char 인성, career 진로, demo 민주시민·인권, multi 다문화·세계시민, unify 통일, dokdo 독도, eco 경제·금융, env 환경·지속가능발전, disab 장애인식개선, digital 디지털·미디어.
- **학습지 catalog에 `"topics": ["safety"]`** (여러 개 가능). **안전은 `"sub": "교통안전"`처럼 학교안전교육 7대 영역**(생활안전·교통안전·폭력예방·신변보호·약물·사이버중독 예방·재난안전·직업안전·응급처치) 중 하나 — 안전 책장이 영역별로 묶어 보여 줌(시수 챙기기).
- 주제 학습지도 영상 링크 + 스크립트로 만들면 계기교육과 같은 방식(영상 위치 지침 그대로). id `cre-{주제코드}-{번호2자리}` (예 `cre-safety-01`), subject '창체', unit '안전교육'처럼 주제 이름. 날짜가 있는 기념일과 겹치면 videos.json에도 넣어 달력에 같이 보이게.

## 새 학습지 추가 순서
1. PPT에서 흐름(복습 → 활동 → 정리)과 문항, 정답, 예시 답을 뽑는다.
2. `sheets/{id}.json` 작성 (아래 블록 사용). 탭 = PPT의 활동 단위. 제출 탭은 엔진이 자동으로 붙임.
3. `sheets/catalog.json`에 한 줄 추가 (`std` 성취기준 코드, 해당하면 `topics`·`sub` 포함).
4. 로컬 서버(`python3 -m http.server`)로 열어 입장 → 작성 → 저장(xlsx)까지 확인.
5. 커밋 메시지: `학습지 추가: 국어 5-2 6단원 46차시 나비를 잡는 아버지`

## 학습지 json 뼈대
```json
{ "id": "", "version": 1, "subject": "국어", "grade": 5, "semester": 2,
  "unit": "6. 작품을 감상해요", "lesson": "46차시", "pages": "262~273쪽",
  "title": "", "goal": "학습 목표", "defaultClass": 1,
  "theme": { "main": "#2f6b3a", "accent": "#d9481f", "soft": "#f6c431" },
  "tabs": [ { "id": "a1", "name": "탭 이름(짧게)", "title": "큰 제목", "lead": "안내",
      "boxes": [ { "title": "상자 제목", "tag": "작은 꼬리표", "hint": "회색 안내", "plain": false, "items": [ 블록… ] } ] } ] }
```

## 블록 (engine/blocks.js)
| type | 필드 | 엑셀 칸 / 채점 |
|---|---|---|
| note | text | 없음 |
| img | src(`img/…` 저장소 안 경로만, 밖 주소 안 됨), cap?, credit?(출처) | 없음. 화면에 그림 + 사진 엑셀에도 같이 그려짐(snap.js `loadImgs`) |
| cards | items[{title,text}] | 없음 (인물 소개 등) |
| choice | id, q, options[], answer?, hint? | 1칸, answer 있으면 자동 채점(탭별 합산) |
| text | id, q, hint?, ph?, example? | 1칸 |
| area | id, q, hint?, ph?, example? | 1칸 |
| evidence | items[{id,who,quote,example}], ph? | 항목마다 1칸 (근거 보고 성격 쓰기) |
| words | id, label, lead?, items[{id,mean,cho,answer,page}] | 항목마다 1칸, 자동 채점 |
| match | id, label, items[{id,word,mean}] | 항목마다 1칸, 자동 채점 (보기는 id로 고정 섞기) |
| order | id, label, lead?, items[정답 순서], start?[처음 배치] | 1칸, 확인 눌러야 '한 것'으로 침 |
| letter | id, people[], ph? | id_to/_hello/_body/_bye 4칸, 반 엑셀에 '편지 모음' 시트 |
| postit | id, people[], optional | id_char/_body 2칸 |
| stars | items[{id,q}] | 항목마다 1칸 (★ 1~3) |
| draw | id, q, hint?, bg?(plain·lines·grid·manu), ratio?(세로/가로, 기본 0.5), optional? | 1칸. 엑셀에는 '(그림)'만, 그림은 현황판·그림 모아 보기·내 책장에서 봄 |
| video | yt(유튜브 주소나 id), start?·end?(초), title? | 없음. 학습지 안에서 바로 재생(youtube-nocookie) + '유튜브에서 열기'. 엑셀은 학습지·답 정리 시트에 누르면 열리는 링크 |
| beat | q?, hint?, bpm?(60~110, 기본 80) | 없음. 쿵짝 박자 연습기 (engine/beat.js, WebAudio라 인터넷 없이 소리, 1·2·3·4 박 불빛) |
| audio | id, q, hint?, max?(초, 최대 60), optional? | 1칸. 엑셀에는 '(녹음 23초)'만, 소리는 현황판 ▶ 듣기·녹음 모아 듣기에서 |

그리기 칸(engine/draw.js): 펜슬은 그리기·손가락은 스크롤, '손가락으로 그리기' 켜면 손가락도 그림. 선 좌표 문자열(가로 1000 기준)로 저장, 최대 120,000자. 제출 시 `draws{문항id: 문자열}`로 subs·shelves에 따로 저장(answers 3000자 제한과 분리).

녹음 칸(engine/audio.js): 소리 파일은 기기 IndexedDB `ws-audio`(열쇠 `{dKey}|{문항id}`, 45일 지나면 자동 삭제), 학생 답 A에는 길이(초)만. 제출 때 dataURL로 `audio/{sheetId}/{반-번호}`에 따로 씀(subs에 섞지 않음 → 현황판 실시간 구독이 가벼움). 현황판은 ▶ 누를 때 그 녹음 하나만 내려받음. 한 개 최대 1,400,000자(규칙과 같게). 학기 끝나면 현황판 '녹음만 지우기'로 용량 비우기.

공통: `optional: true`면 완성도 계산에서 빠짐. `example`은 학생이 5글자 이상 써야 열림.
새 블록이 필요하면 `T`에 render/cols(+paint/score/check)를 추가하고 이 표를 갱신.

## 엑셀 파일 모양
- **학생 파일** (학생 '저장하기', 현황판 '이 학생 사진 엑셀'·'학생별 사진 엑셀'): `학습지`(탭마다 사진 1장, 세로로) → `답 정리`(영역·문항·답·정답 표) → `data`(합치기용, 형식 고정). 넘버스로 열어 보는 용도.
  - 사진은 서버에 저장하지 않음. 그 자리에서 답으로 다시 그림 → Firebase 용량 영향 없음. 한 명 약 1~2MB.
  - 학생별 받기는 고른 학생 파일을 zip 하나로 (아이패드 사파리 여러 파일 다운로드 방지). 한 명이면 xlsx 그대로.
  - 사진 만들기가 실패하면 학생 쪽은 예전처럼 값만 저장. 웹앱 학습지(type:'app')는 사진 없이 값만.
  - 녹음은 엑셀에 못 넣음 → 사진에 '🎤 녹음 23초'로만 표시.
- **반 전체 엑셀**: 값만 (채점 요약·전체 답·편지 모음). 그대로.

## 웹앱 학습지 꽂기 (apps/)
**빠른 길(자동 연결)**: 앱 `<head>` 맨 위에 `bridge.js` + `autobridge.js` 두 줄만 넣으면 앱 코드를 거의 안 고쳐도 됨.
- autobridge가 앱의 localStorage·`window.claude.hot`를 학생별 상태로 바꿔치기(이어쓰기·공용 기기 안전), 입력칸 값 모으기, 이름·번호·반 칸 자동 채우기, 왼쪽 아래 '📤 선생님께 제출' 단추를 붙임.
- 점수·버튼식 답은 앱 블록 안 맨 끝에 `WSAuto.use({ scores(){…}, answers(){…}, progress(){…}, fields(){…}, form:false, skip:'정규식', xfields:[…] })` 한 줄.
- 입력칸 id는 `id` → `name` → `가까운 id 조상#순번`. json `fields`의 id는 이 규칙과 같아야 함 (앱 구조를 바꾸면 fields도 다시 뽑기).
- 부모(sheet.js)가 iframe 만들기 전에 `sessionStorage['ws:boot:{앱id}']`에 학생 정보·상태를 놓아 둠 → 앱이 처음부터 바로 읽음.
- 앱 안 학생 명단(실명 배열)은 반드시 지우고 넣기. 교과서·평가지 그림은 직접 그린 SVG로 바꾸기.

**직접 연결(수작업)**:
1. 앱 HTML을 `apps/{id}/index.html`에 넣는다. id는 학습지 id 규칙 + `-app` (예 `kor-5-2-06-46-app`). 외부 CDN 대신 `../../vendor/xlsx.mini.min.js` 등 저장소 안 파일을 쓴다.
2. 맨 아래 앱 스크립트 앞에 `<script src="../../engine/bridge.js"></script>` 한 줄.
3. 앱 코드에서 (자세한 사용법은 engine/bridge.js 머리말):
   - `WS.inFrame`이면 `WS.on('hello', d => …)`를 기다렸다가 시작. `d.who`(반·번호·이름, preview)로 이름칸 채우고 잠그기, `d.state`로 이어쓰기.
   - 바뀔 때마다 `WS.save(상태)` + `WS.progress(완성도%)`.
   - 제출 버튼에서 `WS.submit({ answers:{칸id:값}, scores:{키:'3/5'}, stars:[{q,v}], done:% })`, 결과는 `WS.on('submitted', r => …)`.
   - 혼자 열리면(`!WS.inFrame`) 예전처럼 동작. 앱 자체 엑셀 받기는 그대로 둬도 됨.
4. `sheets/{id}.json`: `{ id, type:'app', version, subject, grade, semester, unit, lesson, title, goal, src:'apps/{id}/index.html', scores:[{key,label}], fields:[{id,label,sec,optional}] }` — fields가 현황판·엑셀·내 책장의 칸. 앱 안에 칸 목록(COLS 등)이 있으면 그걸로 만든다.
5. `catalog.json`에 `"type":"app"` 붙여 한 줄 추가 → 책꽂이 카드에 '앱' 표시.
6. 테스트: 열쇠로 입장 → 앱에 이름 자동 → 새로고침 후 이어쓰기 → 제출 → 현황판·내 책장.
- 저장소 쪽(sheet.js `renderApp`/`bindApp`)이 앱을 액자(iframe)로 띄우고 같은 주소(origin)의 메시지만 받음. src는 `apps/…/….html` 형식만 허용.
- 예시: `apps/kor-5-2-06-46-app` (처음 만든 46차시 HTML을 연결한 것)
- **넓게 보기** (2026-12-17, sheet.js `renderApp` · ws.css `.appwrap.wide`): 웹앱 액자는 기본으로 화면 가득(위에 얇은 띠 `.appbar` = 제목 + [줄이기]). 줄이면 학습지 정보·상태가 다시 보이는 예전 크기(높이 620px~). 고른 쪽은 기기에 기억(`ws:appwide`, '0'이면 줄임).
- 긴 앱은 **한 화면에 한 단계**(단계 띠 + 이전/다음 단추)로 만든다 — 액자 안에서 길게 스크롤하면 보이는 면적이 좁다. 예시: `apps/soc-5-2-01-pungsok-app`.

## 데이터 구조 (Firebase Realtime DB)
```
state/{sheetId}/closed            true면 제출 닫힘 (없으면 열림)
keys/{열쇠}                        { slot:'반-번호', cls, num, name }  열쇠를 아는 사람만 한 건 읽기, 목록 불가
roster/{반}/{번호}                 { name, key }  선생님만
subs/{sheetId}/{반-번호}           { key, uid, cls, num, name, v, answers{문항id: 문자열, _sheet}, draws{문항id: 선 좌표}, scores{키:'x/y'}, done, count, firstAt, lastAt }  현황판용
shelves/{열쇠}/{sheetId}           { title, subject, grade, semester, unit, lesson, stars[{q,v}], answers, draws, scores, done, count, firstAt, lastAt }  내 책장용
stamps/{열쇠}/{sheetId}            { stamp, comment, at }  선생님만 쓰기
audio/{sheetId}/{반-번호}          { key, items{문항id: 'data:audio/…'}, secs{문항id: 초}, at }  녹음 (학생 쓰기, 선생님만 읽기)
live/{sheetId}/{반-번호}           { key, done:'40%', at, q?(지금 문항 id), qs?(그 문항에 머문 초) }  학생이 쓰는 중 신호(15초에 한 번까지), 현황판 '작성 중' 표시(15분 지나면 안 보임)
drafts/{열쇠}/{sheetId}           { A:쓰던 답 JSON 문자열(≤100만 자), v, at }  서버 임시저장. 쓰는 중 3초마다·화면 나갈 때 올림. 다른 기기에서 열쇠로 들어오면 이 기기 것보다 새로우면 불러옴. 열쇠를 아는 사람만 읽기·쓰기
config/pseudo                     true면 가명 모드 (선생님만 쓰기)
```
- 학생: 익명 로그인 + **책장 열쇠**. 제출은 subs와 shelves 두 군데에 씀.
  - subs 쓰기 조건: `keys/{보낸 key}.slot === 경로의 반-번호` 이고, 기존 제출이 있으면 같은 key여야 함, 제출 닫힘이 아니어야 함.
  - shelves/stamps: 열쇠를 아는 사람만 읽기. 열쇠 = 비밀번호 역할.
- 선생님: 구글 로그인, 규칙의 이메일과 같아야 전체 읽기·삭제·열기/닫기·도장·열쇠 관리 가능.
- 열쇠 재발급: 옛 열쇠 삭제 → 새 열쇠로 shelves·stamps·drafts 옮기고 subs의 key도 바꿈 (teacher.js reissue).
- 모든 $sheet 경로는 규칙에서 학습지 id 형식(`^[a-z0-9-]{3,60}$`)을 검사.
- **가명 모드**: 켜면 roster·keys·subs에서 이름을 지우고(subs는 'n번') 이름은 선생님 기기 `ws:t:names`에만. 현황판·엑셀·그림 모아 보기는 `nameOf()`로 기기 명단을 붙여 보여 줌. 새 기기에서는 열쇠 탭에 명단을 다시 붙여 넣으면 됨.
- 학습지 문항이 바뀌어도 shelves에 학습지 정보(title 등)를 같이 보관해서 책장은 그대로 보임.

## 로그인 주의
- 서버 모드(firebase-config 있음)에서 학생 입장은 **책장 열쇠**로만. 기기에 `ws:me`가 있으면 자동 입장. 파일 모드에서만 반·번호·이름 입장.
- 학생 화면은 `anonUser()`로 익명 로그인하되, 반드시 `authReady()`로 저장된 로그인을 다 불러온 뒤 판단한다. (안 그러면 선생님 구글 로그인을 익명이 덮어씀)
- 로그인 화면은 모두 `showDoor()`(engine/door.js) 하나로 통일: 대문(학생+선생님), 현황판(선생님), 학습지 입장(학생+선생님→미리보기), 내 책장(학생). 마지막에 고른 탭(학생/선생님)은 기기에 기억(`ws:door`).
- **대문**: 서버 모드에서 index.html은 로그인해야 책꽂이가 열림. 선생님=구글 로그인(규칙의 이메일), 학생=책장 열쇠. 파일 모드는 바로 열림. (화면만 잠그는 것. catalog.json·학습지 json 파일 자체는 공개 저장소라 주소를 알면 열림 → 학생 정보는 절대 json에 넣지 말 것)
- 선생님 로그아웃은 현황판·목록 상단 버튼.
- 현황판 **설정** 탭: 보안 규칙 복사 → Firebase 규칙 화면 바로가기 → 게시 후 '게시했어요'. 게시됐는지는 **서버에 직접 확인**(2026-12-16): 규칙 맨 끝 `_rv/{버전}` 은 그 판 규칙이 게시돼 있을 때만 읽힘(로그인 없이도 — 자체개발앱 운영실 myapps/ops.html 규칙 상태판이 밖에서 확인하려고, 데이터는 없음) → `engine/teacher.js` 의 `RULES_VER` 로 읽어 보고 거절되면 '규칙이 바뀌었어요' 알림 + 설정 탭에 ✅/⚠️ (예전엔 '게시했어요'를 누른 기기에만 기억해서 다른 기기에선 게시했는데도 알림이 다시 떴다. 서버에 못 물어볼 때만 기기 기억). **규칙을 고치면 `_rv` 버전과 `RULES_VER` 를 같이 올리고** 꼭 이 흐름을 안내할 것.
- **선생님 미리보기**: 선생님 구글 로그인이 된 기기에서 학습지를 열면 열쇠 없이 자동으로 미리보기. 로그인 안 된 기기(TV 컴퓨터 등)는 `sheet.html?id=…&preview=1`. 미리보기는 제출 안 됨, 예시 답 바로 열림, 임시저장 키 `ws:{id}:preview`. 위쪽 '← 돌아가기'는 왔던 페이지(현황판·책꽂이)로.

## 기기 임시저장 (localStorage)
- `ws:{sheetId}:{반}-{번호}` → { name, v, A, savedAt, submittedAt }
- 제출 30일 지난 것, 90일 손 안 댄 것은 자동 삭제 (공용 아이패드 대비)
- `ws:me` 이 기기의 학생 열쇠 { key, cls, num, name } ('내가 아니에요'로 지움)
- **공용 기기 모드** `ws:shared=1`(로그인 화면 체크박스): 열쇠는 sessionStorage에만, 제출 후 '다 했어요 · 열쇠 빼기', 10분 쉬면 자동으로 열쇠 뺌
- `ws:t:idle` 현황판 자동 잠금 분(기본 30, 0=끔), `ws:t:names` 가명 모드 이름
- `ws:lastcls` 마지막 반, `ws:view`·`ws:sort` 목록 보기 설정, `ws:t:*` 현황판 설정

## 점검 체크리스트 (배포 전)
- [ ] **`python3 tools/e2e.py` → 모두 통과** (2026-12-16, 29개: 규칙 파일·코드 버전 같음 · 선생님 현황판·체크보드 명단 가져오기·열쇠 발급·이름만 고치기 · 옛 규칙 알림 · 학생 틀린/맞는 열쇠·쓰기·새로고침 이어쓰기·제출(subs+shelves) · 규칙 거절(남의 번호·남의 열쇠·명단/남의 제출 읽기·도장·닫힌 학습지) · 선생님 번호판·답 보기·도장 → 내 책장 · 다른 구글 계정 차단). 아래 항목 중 시험에 없는 것(엑셀·사진·녹음·가명·공용 기기·웹앱 학습지·인쇄)은 손으로 확인
- [ ] 입장 → 작성 → 새로고침 후 이어쓰기 / 다른 기기에서 같은 열쇠로 이어쓰기(서버 임시저장)
- [ ] 같은 번호 다른 이름 입장 시 확인창
- [ ] 정답 확인 버튼(낱말/짝/순서)
- [ ] 제출(서버) 또는 파일 저장, 파일명 `차시_제목_반번호_이름.xlsx`
- [ ] 현황판: 번호판(제출·작성 중·미제출 QR), 문항별 정답률, 학생 답, 도장, 열기/닫기, 반 엑셀, 파일 합치기, 자동 잠금
- [ ] 공용 기기 모드: 체크 → 제출 → 열쇠 빼기 / 가명 모드: 켜기 → 서버 이름 사라짐, 현황판엔 보임
- [ ] 열쇠: 명단 → 발급 → 카드 인쇄 → QR로 내 책장 → 재발급 후 책 옮겨짐
- [ ] 아이패드 사파리 세로/가로

## 🧰 공용 도우미 `engine/appkit.js` · 홈 화면 아이콘 (2026-12-16, 자체개발앱 공용)
- 네 화면 모두에 넣음: **연결 끊김 띠**(인터넷이 끊기면 위에 띠 — 쓰던 답은 기기·서버 임시저장이 지킨다) · 앱 안 입력 창 `AK.prompt`(현황판 [📋 체크보드 명단 가져오기]의 연결 코드 — `hub-roster.js` 는 AK 가 있으면 그것, 없으면 기본 창).
- 새 버전 알림은 이 저장소에서는 꺼져 있다(파일 주소에 ?v= 를 쓰지 않아서 견줄 버전이 없음).
- 🏠 `icons/` + `manifest.webmanifest`(display browser — 사파리로 열림. 선생님 구글 로그인 팝업이 홈 화면 앱 모드에서 불안해서 일부러).
- 시험(e2e)은 `window.__AK_AUTO` 로 입력 창에 글을 넣는다.

## 🧭 지금 머무는 문항 (2026-12-16, sheet.js `noteQ`·`pushLive` · teacher.js `stuckList`·`paintStuck`)
- 학생 화면이 '작성 중' 신호(live)에 **지금 문항 id(q)와 거기 머문 초(qs)** 를 같이 보낸다 — 마지막으로 누르거나 쓴 칸(`data-k`·`data-chips`). 답 내용은 보내지 않는다. 규칙 변경 없음(live 는 다른 칸을 막지 않음).
- 현황판 번호판 위 `#stuck`: 아직 안 낸 학생들의 신호를 문항별로 모아 **2명 이상이거나 혼자라도 2분 넘게** 머무는 문항 3개까지(이름표 = 문항 글 22자, title 에 영역·번호). 머문 시간 = qs + 신호 뒤 지난 시간(막힌 학생은 안 쓰니 신호가 안 옴 → 그 침묵도 셈), 10분 넘게 조용하면 뺀다. 3명 이상·3분 이상은 주황. 20초마다 다시 계산.
- ⏸ **하다 멈춤**(2026-12-17, teacher.js `paintBoard`): 쓰다가 제출 안 하고 나간 학생은 15분 뒤 '미제출'이 아니라 **'⏸ 하다 멈춤 40% · 12/17 14:20'**(점선 칸, 마지막 live 신호의 done·at — 신호는 지우지 않으므로 그대로 읽음). 신호가 아예 없는 학생(안 연 학생)만 '미제출'. 위 숫자 줄에 '하다 멈춤 n명'. 학생 화면은 탭을 떠날 때(`visibilitychange` hidden) 마지막 진행률을 한 번 더 보낸다. 들어오기만 해도 신호가 가므로 0% 도 '하다 멈춤 0%'(= 열어만 봄). 규칙 변경 없음.
- 한계: 웹앱 학습지(type app)·그리기·별점·순서 블록은 문항을 알 수 없다(입력칸·고르기만). 문항을 바꿔 가며 훑는 학생은 마지막 칸으로 잡힌다.
