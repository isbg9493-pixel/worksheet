// 문항 블록 모음
// 블록마다: render(b) → HTML, cols(b) → 엑셀/제출 칸 목록, paint(b, A) → 표시 갱신, score(b, A) → 자동 채점
// A는 학생 답 저장소(객체). 값은 모두 문자열(순서 맞추기만 배열).
import { esc, $, $$ } from './common.js';
import { mountDraw, toolbarHTML, hasDrawing, bgClass } from './draw.js';
import { audioHTML, mountAudio, hasAudio, secText } from './audio.js';
import { beatHTML, mountBeat } from './beat.js';

// 유튜브 주소·id → { id, embed, link, title, range }
const mmss = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
export function ytInfo(b) {
  const raw = String(b.yt || b.url || '').trim();
  const m = raw.match(/(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/)([\w-]{11})/) || raw.match(/^([\w-]{11})$/);
  if (!m) return null;
  const id = m[1], start = Math.max(0, parseInt(b.start, 10) || 0), end = parseInt(b.end, 10) || 0;
  const q = new URLSearchParams({ rel: '0', playsinline: '1', modestbranding: '1' });
  if (start) q.set('start', start); if (end > start) q.set('end', end);
  return { id, embed: `https://www.youtube-nocookie.com/embed/${id}?${q}`, link: `https://youtu.be/${id}${start ? `?t=${start}` : ''}`,
    title: b.title || '수업 영상', range: start || end ? `${mmss(start)}${end > start ? `~${mmss(end)}` : '부터'}` : '' };
}
// 학습지 안 모든 영상 (엑셀 링크용)
export const sheetVideos = sheet => (sheet.tabs || []).flatMap(t => (t.boxes || []).flatMap(bx => (bx.items || []).filter(b => b.type === 'video').map(ytInfo).filter(Boolean)));

export const norm = s => String(s ?? '').replace(/\s/g, '').replace(/[.。!?]+$/, '');

// 학습지 id를 씨앗으로 한 고정 섞기 (모든 기기에서 같은 순서)
function seeded(str) { let h = 2166136261; for (const c of str) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 10000) / 10000; }; }
export function shuffle(arr, seed) {
  const r = seeded(seed), a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

function setMark(id, ok, okText = '○', noText = '다시!') {
  const m = document.getElementById('mk_' + id); if (!m) return;
  m.className = 'mark' + (ok == null ? '' : ok ? ' ok' : ' no');
  m.textContent = ok == null ? '' : ok ? okText : noText;
}
const exBtn = (id, text) => text ? `<div class="ex"><button type="button" data-exb="${esc(id)}">예시 답 보기</button><p hidden>${esc(text)}</p></div>` : '';
const hint = h => h ? ` <span class="hint">${esc(h)}</span>` : '';
const peopleSelect = (id, people, label) => `<select id="${id}" data-k="${id}" aria-label="${esc(label)}"><option value="">인물을 골라요</option>${people.map(p => `<option>${esc(p)}</option>`).join('')}</select>`;
const txt = (A, id) => String(A[id] ?? '').trim();

/* 사진 주소: 저장소 안 img/… 만 허용 (밖 주소·../ 막기) */
export const imgSrc = b => /^img\/[a-z0-9._\/-]+\.(jpg|jpeg|png|webp|svg)$/i.test(b.src || '') && !String(b.src).includes('..') ? b.src : '';

export const T = {
  /* 안내 */
  note: { render: b => `<div class="note">${esc(b.text)}</div>`, cols: () => [] },
  img: {   // 사진·그림 (저장소 안 img/ 폴더만)
    render: b => imgSrc(b) ? `<figure class="fig"><img src="${esc(imgSrc(b))}" alt="${esc(b.cap || '')}" loading="lazy" decoding="async">${b.cap || b.credit ? `<figcaption>${esc(b.cap || '')}${b.credit ? ` <span class="hint">${esc(b.credit)}</span>` : ''}</figcaption>` : ''}</figure>` : '',
    cols: () => []
  },
  cards: {
    render: b => `<div class="cards">${b.items.map(c => `<div class="card"><b>${esc(c.title)}</b><span>${esc(c.text)}</span></div>`).join('')}</div>`,
    cols: () => []
  },

  /* 고르기 */
  choice: {
    render: b => `<div class="q"><span class="lab">${esc(b.q)}${hint(b.hint)} <span class="mark" id="mk_${b.id}"></span></span><div class="chips" data-chips="${b.id}">${b.options.map(o => `<button type="button" data-v="${esc(o)}">${esc(o)}</button>`).join('')}</div></div>`,
    cols: b => [{ id: b.id, label: b.label || b.q, req: !b.optional, val: A => txt(A, b.id), mark: b.answer != null ? A => A[b.id] ? (A[b.id] === b.answer ? 'O' : 'X') : '' : null }],
    paint: (b, A) => {
      $$(`[data-chips="${b.id}"] button`).forEach(x => x.classList.toggle('sel', A[b.id] === x.dataset.v));
      if (b.answer != null) setMark(b.id, A[b.id] ? A[b.id] === b.answer : null);
    },
    score: (b, A) => b.answer != null ? { got: A[b.id] === b.answer ? 1 : 0, max: 1, done: !!A[b.id] } : null
  },

  /* 쓰기 */
  text: {
    render: b => `<div class="q"><label for="${b.id}">${esc(b.q)}${hint(b.hint)}</label><input class="t" id="${b.id}" data-k="${b.id}" placeholder="${esc(b.ph || '')}" autocomplete="off">${exBtn(b.id, b.example)}</div>`,
    cols: b => [{ id: b.id, label: b.label || b.q, req: !b.optional, val: A => txt(A, b.id), mark: null }]
  },
  area: {
    render: b => `<div class="q"><label for="${b.id}">${esc(b.q)}${hint(b.hint)}</label><textarea id="${b.id}" data-k="${b.id}" placeholder="${esc(b.ph || '')}"></textarea>${exBtn(b.id, b.example)}</div>`,
    cols: b => [{ id: b.id, label: b.label || b.q, req: !b.optional, val: A => txt(A, b.id), mark: null }]
  },

  /* 근거 보고 쓰기 (인물 성격 등) */
  evidence: {
    render: b => `<div class="grid2">${b.items.map(c => `<div class="evi"><span class="tag">${esc(c.who)}</span><p>${esc(c.quote)}</p><input class="t" id="${c.id}" data-k="${c.id}" placeholder="${esc(b.ph || '그래서 성격은?')}" aria-label="${esc(c.who)}" autocomplete="off">${exBtn(c.id, c.example)}</div>`).join('')}</div>`,
    cols: b => b.items.map(c => ({ id: c.id, label: `${c.who}: ${c.quote}`, req: !b.optional, val: A => txt(A, c.id), mark: null }))
  },

  /* 초성 보고 낱말 찾기 */
  words: {
    render: b => `${b.lead ? `<p class="hint">${esc(b.lead)}</p>` : ''}${b.items.map(w => `<div class="word"><div><div>${esc(w.mean)}</div><div class="row"><span class="cho">${esc(w.cho)}</span><input class="t" id="${w.id}" data-k="${w.id}" data-clear="${w.id}" aria-label="${esc(w.mean)}" autocomplete="off" autocapitalize="off"><span class="mark" id="mk_${w.id}"></span></div></div>${w.page ? `<span class="pg">교과서 ${esc(w.page)}쪽</span>` : ''}</div>`).join('')}
      <div class="chk"><button class="btn" type="button" data-check="${b.id}">정답 확인</button> <span class="mark ok" id="mk_${b.id}"></span></div>`,
    cols: b => b.items.map(w => ({ id: w.id, label: `${w.mean} (${w.cho})`, req: !b.optional, val: A => txt(A, w.id), mark: A => A[w.id] ? (norm(A[w.id]) === norm(w.answer) ? 'O' : 'X') : '' })),
    check: (b, A) => b.items.forEach(w => { A['_c_' + w.id] = A[w.id] ? '1' : ''; }),
    paint: (b, A) => {
      let any = false;
      b.items.forEach(w => { if (A['_c_' + w.id] === '1') { any = true; setMark(w.id, norm(A[w.id]) === norm(w.answer)); } else setMark(w.id, null); });
      const s = T.words.score(b, A), m = document.getElementById('mk_' + b.id);
      if (m) m.textContent = any ? `${s.got} / ${s.max}` : '';
    },
    score: (b, A) => ({ got: b.items.filter(w => norm(A[w.id]) === norm(w.answer)).length, max: b.items.length, done: b.items.every(w => A[w.id]) })
  },

  /* 낱말과 뜻 짝 맞추기 */
  match: {
    render: b => {
      const opts = shuffle(b.items.map(i => i.mean), b.id);
      return `<div class="grid2">${b.items.map(i => `<div class="q"><label for="${i.id}">${esc(i.word)} <span class="mark" id="mk_${i.id}"></span></label><select id="${i.id}" data-k="${i.id}" data-clear="${i.id}"><option value="">뜻을 골라요</option>${opts.map(o => `<option>${esc(o)}</option>`).join('')}</select></div>`).join('')}</div>
      <div class="chk"><button class="btn" type="button" data-check="${b.id}">정답 확인</button> <span class="mark ok" id="mk_${b.id}"></span></div>`;
    },
    cols: b => b.items.map(i => ({ id: i.id, label: i.word, req: !b.optional, val: A => txt(A, i.id), mark: A => A[i.id] ? (A[i.id] === i.mean ? 'O' : 'X') : '' })),
    check: (b, A) => b.items.forEach(i => { A['_c_' + i.id] = A[i.id] ? '1' : ''; }),
    paint: (b, A) => {
      let any = false;
      b.items.forEach(i => { if (A['_c_' + i.id] === '1') { any = true; setMark(i.id, A[i.id] === i.mean); } else setMark(i.id, null); });
      const s = T.match.score(b, A), m = document.getElementById('mk_' + b.id);
      if (m) m.textContent = any ? `${s.got} / ${s.max}` : '';
    },
    score: (b, A) => ({ got: b.items.filter(i => A[i.id] === i.mean).length, max: b.items.length, done: b.items.every(i => A[i.id]) })
  },

  /* 순서 맞추기: A[id] = 현재 순서(정답 번호 배열), A[id+'_ok'] = '1'|'0'|'' */
  order: {
    init: (b, A) => {
      const n = b.items.length;
      if (!Array.isArray(A[b.id]) || A[b.id].length !== n) {
        let s = b.start || shuffle([...Array(n).keys()], b.id);
        if (s.every((v, i) => v === i)) s = s.slice().reverse();
        A[b.id] = s;
      }
    },
    render: b => `${b.lead ? `<p class="hint">${esc(b.lead)}</p>` : ''}<ol class="order" id="ord_${b.id}"></ol><div class="chk"><button class="btn" type="button" data-check="${b.id}">순서 확인</button> <span class="mark" id="mk_${b.id}"></span></div>`,
    cols: b => [{ id: b.id, label: b.label || '순서', req: !b.optional, val: A => (A[b.id] || []).map((v, i) => `${i + 1}. ${b.items[v]}`).join('\n'), mark: A => A[b.id + '_ok'] ? (T.order.ok(b, A) ? 'O' : 'X') : '', filled: A => !!A[b.id + '_ok'] }],
    ok: (b, A) => (A[b.id] || []).every((v, i) => v === i),
    check: (b, A) => { A[b.id + '_ok'] = T.order.ok(b, A) ? '1' : '0'; },
    move: (b, A, i, d) => { const o = A[b.id], j = i + d; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; A[b.id + '_ok'] = ''; },
    paint: (b, A) => {
      const el = document.getElementById('ord_' + b.id); if (!el) return;
      el.innerHTML = A[b.id].map((v, i) => `<li><span>${esc(b.items[v])}</span><span class="mv"><button type="button" data-mv="-1" data-i="${i}" data-ord="${b.id}" aria-label="위로">▲</button><button type="button" data-mv="1" data-i="${i}" data-ord="${b.id}" aria-label="아래로">▼</button></span></li>`).join('');
      const k = A[b.id + '_ok'];
      setMark(b.id, k ? k === '1' : null, '○ 순서가 맞아요', '아직 순서가 달라요');
    },
    score: (b, A) => ({ got: A[b.id + '_ok'] === '1' ? 1 : 0, max: 1, done: !!A[b.id + '_ok'] })
  },

  /* 편지지: id_to, id_hello, id_body, id_bye */
  letter: {
    render: b => `<div class="q"><label for="${b.id}_to">편지를 받을 인물</label>${peopleSelect(b.id + '_to', b.people, '받는 인물')}</div>
      <div class="letter">
        <input class="t" id="${b.id}_hello" data-k="${b.id}_hello" placeholder="첫인사 (예: ○○에게, 안녕? 나는 …)" aria-label="첫인사">
        <textarea id="${b.id}_body" data-k="${b.id}_body" placeholder="${esc(b.ph || '인물에게 하고 싶은 말을 써요.')}" aria-label="하고 싶은 말"></textarea>
        <input class="t" id="${b.id}_bye" data-k="${b.id}_bye" placeholder="끝인사" aria-label="끝인사">
        <p class="sign"><span data-today></span><br><span data-myname></span> 씀</p>
      </div>`,
    cols: b => [['_to', '받는 인물'], ['_hello', '첫인사'], ['_body', '하고 싶은 말'], ['_bye', '끝인사']].map(([s, l]) => ({ id: b.id + s, label: `편지 ${l}`, req: !b.optional, val: A => txt(A, b.id + s), mark: null }))
  },

  /* 포스트잇 답장 */
  postit: {
    render: b => `<div class="postit"><div class="q"><label for="${b.id}_char">${esc(b.q || '내가 된 인물')}</label>${peopleSelect(b.id + '_char', b.people, '인물')}</div><div class="q"><label for="${b.id}_body">답장</label><textarea id="${b.id}_body" data-k="${b.id}_body"></textarea></div></div>`,
    cols: b => [{ id: b.id + '_char', label: '답장 인물', req: !b.optional, val: A => txt(A, b.id + '_char'), mark: null }, { id: b.id + '_body', label: '포스트잇 답장', req: !b.optional, val: A => txt(A, b.id + '_body'), mark: null }]
  },

  /* 그리기 칸: A[id] = 선 좌표 문자열. ratio = 세로/가로 (기본 0.5), bg = plain|lines|grid|manu */
  draw: {
    render: b => `<div class="q dbox" data-draw="${b.id}"><span class="lab">${esc(b.q)}${hint(b.hint)}</span>${toolbarHTML()}<div class="dpad ${bgClass(b.bg)}"><canvas aria-label="${esc(b.q)} 그리기 칸"></canvas></div><p class="hint dnote">펜슬로 그려요. 손가락으로는 화면이 움직여요.</p></div>`,
    cols: b => [{ id: b.id, label: b.label || b.q, req: !b.optional, val: A => hasDrawing(A[b.id]) ? '(그림)' : '', mark: null, draw: true, ratio: b.ratio || 0.5, bg: b.bg || 'plain' }],
    paint: (b, A) => {
      const root = document.querySelector(`[data-draw="${b.id}"]`); if (!root) return;
      mountDraw(root, { value: A[b.id] || '', ratio: b.ratio || 0.5, onChange: v => root.dispatchEvent(new CustomEvent('ws-draw', { bubbles: true, detail: { id: b.id, v } })) });
    }
  },

  /* 녹음 칸: A[id] = 녹음 길이(초). 소리 파일은 기기 IndexedDB(engine/audio.js), 제출 때 audio/{sheet}/{반-번호}로 따로 감 */
  audio: {
    render: b => audioHTML(b),
    cols: b => [{ id: b.id, label: b.label || b.q, req: !b.optional, val: A => hasAudio(A[b.id]) ? `(녹음 ${secText(A[b.id])})` : '', mark: null, audio: true }],
    paint: (b, A) => {
      const root = document.querySelector(`[data-audio="${b.id}"]`); if (!root) return;
      const fire = (name, detail) => root.dispatchEvent(new CustomEvent(name, { bubbles: true, detail }));
      mountAudio(root, { id: b.id, value: A[b.id] || '', onChange: v => fire('ws-audio', { id: b.id, v }), onClear: fn => fire('ws-aclear', fn), onMsg: m => fire('ws-msg', m) });
    }
  },

  /* 유튜브 영상: yt(영상 id 또는 주소), start?·end?(초), title?. 답 칸 없음 (엑셀엔 링크로) */
  video: {
    render: b => {
      const v = ytInfo(b); if (!v) return `<div class="note">영상 주소가 올바르지 않아요.</div>`;
      return `<div class="q vbox"><span class="lab">▶ ${esc(v.title)}${v.range ? ` <span class="hint">${esc(v.range)}</span>` : ''}</span>
        <div class="vframe"><iframe src="${esc(v.embed)}" title="${esc(v.title)}" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>
        <p class="hint">재생이 안 되면 <a href="${esc(v.link)}" target="_blank" rel="noopener">유튜브에서 열기</a></p></div>`;
    },
    cols: () => []
  },

  /* 쿵짝 박자 연습기: q?, hint?, bpm?(60~110, 기본 80). 답 칸 없음 */
  beat: {
    render: b => beatHTML(b),
    cols: () => [],
    paint: () => document.querySelectorAll('[data-beat]').forEach(mountBeat)
  },

  /* 별점 자기평가 */
  stars: {
    render: b => b.items.map(s => `<div class="q"><span class="lab">${esc(s.q)}</span><div class="stars" data-stars="${s.id}">${[1, 2, 3].map(n => `<button type="button" data-v="${n}" aria-label="${n}점">★</button>`).join('')}</div></div>`).join(''),
    cols: b => b.items.map(s => ({ id: s.id, label: `자기평가: ${s.q}`, req: !b.optional, val: A => A[s.id] ? '★'.repeat(+A[s.id]) : '', mark: null })),
    paint: (b, A) => b.items.forEach(s => $$(`[data-stars="${s.id}"] button`).forEach(x => x.classList.toggle('on', +x.dataset.v <= +(A[s.id] || 0))))
  }
};

/* ---------- 정답 채운 답 (선생님 '정답 보기' · 수업 모드) ---------- */
export function answerKey(sheet) {
  const A = {};
  if (sheet.type === 'app') return A;
  (sheet.tabs || []).forEach(tab => (tab.boxes || []).forEach(box => (box.items || []).forEach(b => {
    if (b.type === 'choice' && b.answer != null) A[b.id] = b.answer;
    else if (b.type === 'words') b.items.forEach(w => { A[w.id] = w.answer; A['_c_' + w.id] = '1'; });
    else if (b.type === 'match') b.items.forEach(i => { A[i.id] = i.mean; A['_c_' + i.id] = '1'; });
    else if (b.type === 'order') { A[b.id] = b.items.map((_, i) => i); A[b.id + '_ok'] = '1'; }
    else if ((b.type === 'text' || b.type === 'area') && b.example) A[b.id] = b.example;
    else if (b.type === 'evidence') b.items.forEach(e => { if (e.example) A[e.id] = e.example; });
  })));
  return A;
}

/* ---------- 학습지 전체 모델 ---------- */
export function buildModel(sheet) {
  if (sheet.type === 'app') return appModel(sheet);
  const cols = [], blocks = [];
  sheet.tabs.forEach(tab => (tab.boxes || []).forEach(box => (box.items || []).forEach(b => {
    const t = T[b.type];
    if (!t) { console.warn('모르는 블록', b.type); return; }
    blocks.push({ b, t, tab: tab.id });
    t.cols(b).forEach(c => cols.push({ ...c, tab: tab.id, sec: tab.name + (box.title ? ` · ${box.title}` : '') }));
  })));
  const filled = (c, A) => c.filled ? c.filled(A) : !!c.val(A);
  // 자동 채점: 고르기는 탭별로 묶고, 나머지는 블록별로
  function scores(A) {
    const out = [], byTab = {};
    blocks.forEach(({ b, t, tab }) => {
      if (!t.score) return;
      const s = t.score(b, A); if (!s) return;
      if (b.type === 'choice') { const x = byTab[tab] || (byTab[tab] = { label: (sheet.tabs.find(v => v.id === tab).name).split(' ')[0] + ' 고르기', got: 0, max: 0, key: 'ch_' + tab }); x.got += s.got; x.max += s.max; }
      else out.push({ label: b.label || ({ words: '낱말 찾기', match: '낱말 짝', order: '순서' }[b.type]), got: s.got, max: s.max, key: b.id });
    });
    return [...Object.values(byTab), ...out];
  }
  const req = cols.filter(c => c.req);
  const doneRate = A => req.length ? Math.round(req.filter(c => filled(c, A)).length / req.length * 100) : 100;
  return { cols, blocks, scores, filled, doneRate, req };
}

/* 웹앱 학습지: json의 fields가 곧 엑셀·현황판 칸, 점수는 앱이 보낸 값(A._scores) */
function appModel(sheet) {
  // audio:true 칸 = 앱 안 녹음(engine/audio.js 를 앱이 불러 씀, 같은 scope). 답은 녹음 길이(초), 제출 때 sheet.js submitAudio 가 소리를 따로 올림 (2026-12-20)
  const cols = (sheet.fields || []).map(f => ({ id: f.id, label: f.label, req: !f.optional, sec: f.sec || '앱', tab: 'app', mark: null, ...(f.audio ? { audio: true, val: A => hasAudio(A[f.id]) ? `(녹음 ${secText(A[f.id])})` : '' } : { val: A => String(A[f.id] ?? '').trim() }) }));
  const filled = (c, A) => !!c.val(A);
  const req = cols.filter(c => c.req);
  const scores = A => (sheet.scores || []).map(d => { const [g, m] = String((A._scores || {})[d.key] || '0/0').split('/').map(Number); return { key: d.key, label: d.label, got: g || 0, max: m || 0 }; });
  const doneRate = A => A._done != null ? Math.max(0, Math.min(100, +A._done)) : (req.length ? Math.round(req.filter(c => filled(c, A)).length / req.length * 100) : 100);
  return { cols, blocks: [], scores, filled, doneRate, req, app: true };
}

export function boxHTML(box) {
  if (box.plain) {
    const html = (box.items || []).map(b => T[b.type] ? T[b.type].render(b) : '').join('');
    // 사진만 2장 이상인 plain 상자는 나란히 (한 화면에 한 덩어리)
    return (box.items || []).length > 1 && box.items.every(b => b.type === 'img') ? `<div class="figrow">${html}</div>` : html;
  }
  return `<div class="box">${box.title ? `<h3>${box.tag ? `<span class="tag">${esc(box.tag)}</span>` : ''}${esc(box.title)}${box.hint ? ` <span class="hint">${esc(box.hint)}</span>` : ''}</h3>` : ''}${(box.items || []).map(b => T[b.type] ? T[b.type].render(b) : '').join('')}</div>`;
}
