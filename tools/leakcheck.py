"""정답이 화면에 새는지 찾기: 빈칸·고르기의 정답 글자가 같은 학습지의 제목·차시·목표·탭 이름, 같은 탭의 안내·상자 제목·글·사진 설명·카드·다른 문항에 있으면 알려 준다.
쓰는 법: python3 tools/leakcheck.py [학습지id …]  (읽고 확인하는 이야기 글처럼 일부러 둔 것은 사람이 보고 넘긴다. 웹앱 학습지는 안 봄)"""
import json, re, sys
n = lambda s: re.sub(r'[\s·]', '', str(s or ''))
ids = sys.argv[1:] or [x['id'] for x in json.load(open('sheets/catalog.json')) if x.get('type') != 'app']
for i in ids:
    d = json.load(open(f'sheets/{i}.json'))
    top = [('제목', d['title']), ('차시', d['lesson']), ('목표', d.get('goal'))] + [('탭 이름', t['name']) for t in d['tabs']]
    for t in d['tabs']:
        seen = [('큰 제목', t.get('title')), ('안내', t.get('lead'))]
        for b in t['boxes']:
            seen += [('상자 ' + k, b.get(k)) for k in ('title', 'tag', 'hint')]
            for q in b['items']:
                if q['type'] == 'words': seen += [(w['id'], w['mean']) for w in q['items']]
                elif q['type'] == 'cards': seen += [('카드', f"{c.get('title')} {c.get('text')}") for c in q['items']]
                else: seen += [(q.get('id') or q['type'], ' '.join(str(q.get(k) or '') for k in ('q', 'text', 'cap', 'ph', 'hint', 'title')))]
        for b in t['boxes']:
            for q in b['items']:
                ans = [(w['id'], w['answer']) for w in q['items']] if q['type'] == 'words' else [(q['id'], q['answer'])] if q['type'] == 'choice' and q.get('answer') else []
                for k, a in ans:
                    if len(n(a)) < 2: continue
                    hit = [w for w, v in top + seen if n(a) in n(v)]
                    if hit: print(f'⚠️ {i} [{t["name"]}] {k} "{a}" ← {", ".join(hit)}')
print('찾기 끝')
