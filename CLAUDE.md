# CLAUDE.md — 웹학습지 저장소 규칙집

수업 PPT를 교사가 진행하는 동안 학생이 아이패드로 바로 쓰는 웹 학습지 모음.
GitHub Pages(정적) + Firebase Realtime DB(제출 보관) 구조. 현재는 광호 선생님 1인용, 나중에 나눔용으로 확장 예정.

## 절대 규칙
1. **학생 이름·답이 들어간 파일은 절대 커밋하지 않는다.** (xlsx, json 덤프, 스크린샷 모두) 테스트 데이터는 가짜 이름만.
2. **교과서 지문 전문을 넣지 않는다.** 저장소와 사이트가 공개라서. 문항, 낱말 뜻, 한두 문장 인용까지만.
3. 수업 PPT 자체(이미지 포함)를 저장소에 올리지 않는다. (출판사·원저작자 저작권, 타 사이트 업로드 금지 조건)
4. 학생 xlsx의 `data` 시트 형식(1행 키 / 2행 값, `sheetId·cls·num·name·done·문항id…·sc_점수키`)은 바꾸지 않는다. 오프라인 합치기가 이 형식에 기대고 있음.
5. 문항 id는 한 번 배포하면 바꾸지 않는다. 문항을 고치면 json의 `version`을 1 올린다. (기기 임시저장은 id로 답을 찾음)

## 폴더 구조
```
index.html            학습지 목록 (sheets/catalog.json)
sheet.html            학생 화면 (?id=학습지id)
teacher.html          선생님 현황판 (구글 로그인, 실시간 제출, 반 전체 xlsx, 파일 합치기)
engine/common.js      유틸, 학습지 불러오기, Firebase 연결, 기기 임시저장, 화면 안 확인창
engine/blocks.js      문항 블록 정의 + buildModel(학습지 → 칸 목록·채점)
engine/export.js      xlsx 만들기(학생/반 전체), 학생 파일 읽기
engine/sheet.js       학생 화면 흐름
engine/teacher.js     현황판 흐름
engine/ws.css         디자인 시스템 (색은 json theme 또는 과목 색)
engine/subjects.js    과목 목록·순서·기본 색
engine/firebase-config.js  Firebase 웹 설정 + 선생님 이메일 (비어 있으면 파일 제출 모드)
vendor/xlsx.mini.min.js    SheetJS 0.18.5 mini (CDN 안 거침)
sheets/catalog.json   목록
sheets/{id}.json      학습지 하나 = 파일 하나
database.rules.json   Realtime DB 보안 규칙 (TEACHER_EMAIL 자리)
```

## 학습지 id 규칙
`과목-학년-학기-단원(2자리)-차시` 예) `kor-5-2-06-46`
과목은 `engine/subjects.js`에 정한 7개: kor 국어, soc 사회, mat 수학, sci 과학, eng 영어, mus 음악, art 미술.
학습지 json의 `subject`는 한글 과목명. `theme`를 빼면 과목 기본 색을 씀. 과목을 늘릴 때는 subjects.js에 한 줄 추가.

## 새 학습지 추가 순서
1. PPT에서 흐름(복습 → 활동 → 정리)과 문항, 정답, 예시 답을 뽑는다.
2. `sheets/{id}.json` 작성 (아래 블록 사용). 탭 = PPT의 활동 단위. 제출 탭은 엔진이 자동으로 붙임.
3. `sheets/catalog.json`에 한 줄 추가.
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

공통: `optional: true`면 완성도 계산에서 빠짐. `example`은 학생이 5글자 이상 써야 열림.
새 블록이 필요하면 `T`에 render/cols(+paint/score/check)를 추가하고 이 표를 갱신.

## 데이터 구조 (Firebase Realtime DB)
```
state/{sheetId}/closed : true면 제출 닫힘 (없으면 열림)
subs/{sheetId}/{반}-{번호} : { uid, cls, num, name, v, answers{문항id: 문자열, _sheet}, scores{키:'x/y'}, done, count, firstAt, lastAt }
```
- 학생: 익명 로그인. 자기 칸만 읽기/쓰기, 처음 쓴 uid만 덮어쓰기 가능, 닫힘이면 쓰기 불가.
- 선생님: 구글 로그인, 이메일이 규칙의 TEACHER_EMAIL과 같아야 전체 읽기·삭제·열기/닫기 가능.
- 다른 기기에서 다시 내야 하면 현황판에서 그 학생 제출을 지워 잠금 해제.

## 로그인 주의
- 학생 화면은 `anonUser()`로 익명 로그인하되, 반드시 `authReady()`로 저장된 로그인을 다 불러온 뒤 판단한다. (안 그러면 선생님 구글 로그인을 익명이 덮어씀)
- 선생님 로그아웃은 현황판·목록 상단 버튼.

## 기기 임시저장 (localStorage)
- `ws:{sheetId}:{반}-{번호}` → { name, v, A, savedAt, submittedAt }
- 제출 30일 지난 것, 90일 손 안 댄 것은 자동 삭제 (공용 아이패드 대비)
- `ws:lastcls` 마지막 반, `ws:t:*` 현황판 설정

## 점검 체크리스트 (배포 전)
- [ ] 입장 → 작성 → 새로고침 후 이어쓰기
- [ ] 같은 번호 다른 이름 입장 시 확인창
- [ ] 정답 확인 버튼(낱말/짝/순서)
- [ ] 제출(서버) 또는 파일 저장, 파일명 `차시_제목_반번호_이름.xlsx`
- [ ] 현황판: 번호판, 학생 답, 열기/닫기, 반 엑셀, 파일 합치기
- [ ] 아이패드 사파리 세로/가로
