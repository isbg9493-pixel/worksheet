// 내 책장: 제출한 학습지 모아보기 + 선생님 도장·코멘트 + 나의 성장
// 흐름: (?k=열쇠 로 들어오면 확인 후 기기에 저장) → 책장 → 책 펼치기(내 답 보기)
import { $, esc, toast, ask, firebase, anonUser, hasFirebase, loadSheet, timeStr, readLS, draftKey } from './common.js';
import { openBundle } from './bundle.js';
import { getMe, setMe, clearMe, lookupKey, normKey, validKey } from './keys.js';
import { SUBJECTS, subjectOf } from './subjects.js';
import { buildModel } from './blocks.js';
import { renderDrawing } from './draw.js';
import { showDoor, closeDoor } from './door.js';

let fb = null, me = null, shelf = {}, stamps = {}, openId = null;
const app = () => $('#app');

init();

async function init() {
  if (!hasFirebase) { app().innerHTML = '<p class="empty">아직 제출 서버가 연결되지 않아서 내 책장을 쓸 수 없어요.</p>'; return; }
  fb = await firebase();
  if (!fb) { app().innerHTML = '<p class="empty">서버에 연결하지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.</p>'; return; }
  try { await anonUser(fb); } catch (e) { app().innerHTML = '<p class="empty">로그인하지 못했어요. 새로고침해 주세요.</p>'; return; }

  const qk = new URLSearchParams(location.search).get('k');
  if (qk) {
    const found = await lookupKey(fb, qk).catch(() => null);
    history.replaceState(null, '', 'me.html');
    if (found) { setMe(found); toast(`${found.name}의 책장 열쇠를 이 기기에 저장했어요.`); }
    else toast('없는 열쇠예요. 카드를 다시 확인해 주세요.');
  }
  me = getMe();
  if (!me) return keyForm();
  start();
}

function keyForm(msg = '') {
  app().innerHTML = '';
  showDoor({
    mode: 'student', title: '내 책장', sub: '내가 낸 학습지가 한 권씩 쌓여요', msg,
    onKey: async raw => {
      const k = normKey(raw);
      if (!validKey(k)) return '열쇠 8글자를 확인해 주세요.';
      const found = await lookupKey(fb, k).catch(() => null);
      if (!found) return '없는 열쇠예요. 선생님께 확인해 주세요.';
      setMe(found); me = found; closeDoor(); start(); return null;
    }
  });
}

function start() {
  const D = fb.D; let a = false, b = false;
  const go = () => { if (a && b) draw(); };
  D.onValue(D.ref(fb.db, `shelves/${me.key}`), s => { shelf = s.val() || {}; a = true; go(); },
    e => { console.warn(e); keyForm('이 열쇠로는 책장을 열 수 없어요. 선생님께 확인해 주세요.'); });
  D.onValue(D.ref(fb.db, `stamps/${me.key}`), s => { stamps = s.val() || {}; b = true; go(); }, () => { stamps = {}; b = true; go(); });
}

/* ---------- 책장 그리기 ---------- */
const books = () => Object.entries(shelf).map(([id, v]) => ({ id, ...v, sub: subjectOf(v.subject) })).sort((a, b) => (a.firstAt || 0) - (b.firstAt || 0));

function draw() {
  const list = books(), now = new Date();
  const month = list.filter(b => { const d = new Date(b.firstAt || 0); return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth(); }).length;
  const nStamp = list.filter(b => stamps[b.id]).length;
  const maxN = Math.max(1, ...SUBJECTS.map(s => list.filter(b => b.sub.name === s.name).length));
  const hs = [170, 158, 176, 164, 182, 152, 168, 174];
  const spines = list.map((b, i) => `<button type="button" class="mybook" data-open="${esc(b.id)}" style="--c:${b.sub.main};--s:${b.sub.soft};min-height:${Math.max(hs[i % hs.length], 62 + Math.min(String(b.title).replace(/\s+/g, '').length, 9) * 18)}px" aria-label="${esc(b.title)} 펼치기">${stamps[b.id] ? '<span class="st">★</span>' : ''}<span class="n">${esc(String(b.title).replace(/\s+/g, '').slice(0, 9))}</span></button>`).join('');
  const grow = list.filter(b => (b.stars || []).length);
  app().innerHTML = `
    <section class="hero"><div class="who"><span class="av">${me.num}</span><div><h1>${esc(me.name)}의 책장</h1><small>${me.cls}반 ${me.num}번</small></div></div>
      <div class="acts"><button type="button" id="bundle" class="hot">📚 학습지 묶어 받기</button><a href="./">학습지 저장소</a><button type="button" id="notMe">내가 아니에요</button></div></section>
    <section class="stats">
      <div class="stat"><b>${list.length}</b>꽂은 책</div>
      <div class="stat"><b>${month}</b>이번 달</div>
      <div class="stat"><b>${nStamp}</b>받은 도장</div>
    </section>
    <section class="shelfbox"><h2>내가 꽂은 학습지</h2>
      ${list.length ? `<div class="shelf mshelf">${spines}</div>` : `<p class="empty" style="margin:0 0 18px">아직 꽂은 책이 없어요.<br>학습지를 제출하면 여기에 한 권씩 꽂혀요.</p>`}</section>
    <section><h2 style="font-size:24px;margin:0 0 10px">과목별로 모은 책</h2>
      <div class="bars">${SUBJECTS.map(s => { const n = list.filter(b => b.sub.name === s.name).length; return `<div class="bar1" style="--c:${s.main}"><span>${s.name}</span><i><span style="width:${n / maxN * 100}%"></span></i><span>${n}권</span></div>`; }).join('')}</div></section>
    <section><h2 style="font-size:24px;margin:0 0 10px">나의 성장 기록</h2>
      ${grow.length ? `<div class="grow">${grow.map(b => `<div class="g" style="--c:${b.sub.main}"><span class="d">${esc(dateStr(b.firstAt))}</span><span class="t">${esc(b.title)}</span><span class="q">${b.stars.map(x => `<span>${esc(short(x.q))} <b>${'★'.repeat(x.v)}${'☆'.repeat(Math.max(0, 3 - x.v))}</b></span>`).join('')}</span></div>`).join('')}</div>` : '<p class="empty">학습지 끝에 있는 별점 자기평가를 하면 여기에 쌓여요.</p>'}</section>`;
  $('#notMe').onclick = async () => { if (!(await ask(`${me.name}이(가) 아닌가요?\n이 기기에서 열쇠를 지울게요.`, '지우기'))) return; clearMe(); location.href = './'; };
  $('#bundle').onclick = openMine;
  app().onclick = e => { const b = e.target.closest('[data-open]'); if (b) openBook(b.dataset.open); };
  if (openId) openBook(openId);
}
const dateStr = ms => { if (!ms) return ''; const d = new Date(ms); return `${d.getMonth() + 1}/${d.getDate()}`; };
const short = q => { q = String(q || ''); return q.length > 16 ? q.slice(0, 16) + '…' : q; };

/* ---------- 책 펼치기 ---------- */
async function openBook(id) {
  const b = books().find(x => x.id === id); if (!b) return;
  openId = id;
  document.querySelector('.open')?.remove();
  const st = stamps[id];
  const w = document.createElement('div'); w.className = 'open';
  w.innerHTML = `<div class="pg" style="--c:${b.sub.main}" role="dialog" aria-modal="true">
    <div class="ph"><small>${esc(b.sub.name)} ${b.grade}-${b.semester} · ${esc(b.unit)} · ${esc(b.lesson)}</small><h2>${esc(b.title)}</h2><button type="button" class="x" aria-label="닫기">✕</button></div>
    <div class="pb">
      ${st ? `<div class="stampbox"><div class="bigstamp">${esc(st.stamp)}</div>${st.comment ? `<div class="bubble"><b>선생님</b><br>${esc(st.comment)}</div>` : ''}</div>` : '<p class="hint">선생님 도장을 기다리는 중이에요.</p>'}
      <div class="chips2"><span>완성도 ${esc(b.done || '')}</span><span>${b.count || 1}번 제출</span><span>처음 ${esc(timeStr(b.firstAt))}</span><span>마지막 ${esc(timeStr(b.lastAt))}</span>${Object.values(b.scores || {}).length ? `<span>점수 ${esc(Object.values(b.scores).join(' · '))}</span>` : ''}</div>
      <p><a class="btn" href="sheet.html?id=${encodeURIComponent(id)}">학습지 열어서 고치기</a></p>
      <div class="ans2" id="ans2"><p class="hint">내 답을 불러오는 중…</p></div>
    </div></div>`;
  w.onclick = e => { if (e.target === w || e.target.closest('.x')) { w.remove(); openId = null; } };
  document.body.append(w);
  const ans = b.answers || {};
  try {
    const sheet = await loadSheet(id), model = buildModel(sheet);
    let sec = '';
    $('#ans2').innerHTML = model.cols.map(c => {
      const v = ans[c.id] || '', m = c.mark && !c.filled && v ? c.mark(ans) : '';
      const head = c.sec !== sec ? `<div class="sec">${esc(sec = c.sec)}</div>` : '';
      if (c.draw) return `${head}<div class="a"><span class="l">${esc(c.label)}</span>${(b.draws || {})[c.id] ? `<div data-dimg="${esc(c.id)}"></div>` : '<span class="v none">비어 있음</span>'}</div>`;
      return `${head}<div class="a"><span class="l">${esc(c.label)}</span><span class="v${v ? '' : ' none'}">${v ? esc(v) : '비어 있음'} ${m === 'O' ? '<span class="o">○</span>' : m === 'X' ? '<span class="xx">✕</span>' : ''}</span></div>`;
    }).join('');
    document.querySelectorAll('#ans2 [data-dimg]').forEach(el => { const c = model.cols.find(x => x.id === el.dataset.dimg); renderDrawing(el, b.draws[c.id], c.ratio, c.bg); });
  } catch (e) {
    $('#ans2').innerHTML = Object.entries(ans).filter(([k]) => k !== '_sheet').map(([k, v]) => `<div class="a"><span class="l">${esc(k)}</span><span class="v">${esc(v)}</span></div>`).join('') || '<p class="hint">답이 없어요.</p>';
  }
}

/* ---------- 📚 학습지 묶어 받기 (2026-12-19, bundle.js) ----------
   내 것만: 이 기기에 쓰던 것(ws:{id}:{반}-{번호}) · 서버 임시저장(drafts/{열쇠}/{id}) 가운데 새것 → 없으면 낸 기록(shelves) → 없으면 빈 학습지 */
const parseA = v => { try { return v && v.A ? (typeof v.A === 'string' ? JSON.parse(v.A) : v.A) : null; } catch (e) { return null; } };
function openMine() {
  openBundle({
    title: `${me.cls}반 ${me.num}번 ${me.name} · 과목·단원·차시를 골라 엑셀 하나로`,
    who: { cls: me.cls, num: me.num, name: me.name },
    status: async (w, list) => {
      const st = {};
      list.forEach(s => { const d = readLS(draftKey(s.id, me.cls, me.num)); if (d && d.A && Object.keys(d.A).length) st[s.id] = 'wip'; });
      try { const v = (await fb.D.get(fb.D.ref(fb.db, `drafts/${me.key}`))).val() || {}; Object.keys(v).forEach(id => { if (!st[id]) st[id] = 'wip'; }); } catch (e) { }
      Object.keys(shelf).forEach(id => { st[id] = 'done'; });
      return st;
    },
    load: async (w, id) => {
      const loc = readLS(draftKey(id, me.cls, me.num));
      let srv = null; try { srv = (await fb.D.get(fb.D.ref(fb.db, `drafts/${me.key}/${id}`))).val(); } catch (e) { }
      const a = loc && loc.A && Object.keys(loc.A).length ? { A: loc.A, at: loc.savedAt || 0 } : null, b = parseA(srv) ? { A: parseA(srv), at: srv.at || 0 } : null;
      const best = a && b ? (a.at >= b.at ? a : b) : a || b;
      if (best) return { A: best.A };
      return shelf[id] ? { sub: shelf[id] } : null;
    }
  });
}
