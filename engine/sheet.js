// 학생용 학습지 화면
// 상태 흐름: 불러오기 → 입장(반·번호·이름) → 작성(탭) → 제출(서버) → 완료(내 기기에 저장)
import { $, $$, esc, toast, ask, loadSheet, applyTheme, draftKey, readLS, writeLS, cleanupDrafts, firebase, anonUser, hasFirebase, timeStr } from './common.js';
import { buildModel, boxHTML } from './blocks.js';
import { studentWorkbook, studentFileName, saveWB } from './export.js';

const sheetId = new URLSearchParams(location.search).get('id');
let sheet, model, who = null, A = {}, key = null, submittedAt = null;
let fb = null, closed = false, remote = null, cur = null;

const SUBMIT = { id: '_submit', name: '제출' };

init();

async function init() {
  cleanupDrafts();
  try { sheet = await loadSheet(sheetId); }
  catch (e) {
    $('#unit').textContent = '';
    $('#main').innerHTML = `<div class="gate"><h2>학습지를 열 수 없어요</h2><p>${esc(e.message)}</p><a class="btn" href="./">학습지 목록으로</a></div>`;
    return;
  }
  applyTheme(sheet.theme, sheet.subject);
  document.title = `${sheet.title} · 웹학습지`;
  $('#unit').textContent = `${sheet.subject} ${sheet.grade}-${sheet.semester} · ${sheet.unit} · ${sheet.lesson}${sheet.pages ? ` (${sheet.pages})` : ''}`;
  $('#title').textContent = sheet.title;
  $('#sub').textContent = sheet.goal || '';
  model = buildModel(sheet);
  bindOnce();
  showGate();
  firebase().then(async f => {
    if (!f) { if (hasFirebase) banner('제출 서버에 연결하지 못했어요. 다 쓰면 파일로 저장해서 내요.'); return; }
    fb = f;
    try {
      await anonUser(fb);
      fb.D.onValue(fb.D.ref(fb.db, `state/${sheet.id}/closed`), s => { closed = s.val() === true; paintSubmit(); paintStatus(); }, () => { });
      if (who) checkRemote();
    } catch (e) { console.warn(e); banner('제출 서버 로그인에 실패했어요. 인터넷 연결을 확인해 주세요.'); }
  });
}

/* ---------- 입장 ---------- */
function showGate() {
  $('#nav').hidden = true; $('#me').hidden = true; $('#status').innerHTML = '';
  const lastCls = readLS('ws:lastcls') || sheet.defaultClass || '';
  $('#main').innerHTML = `<form class="gate" id="gate">
    <h2>누구의 학습지인가요?</h2>
    <p class="hint">같은 반·번호로 다시 들어오면 쓰던 답이 이어져요.</p>
    <div class="row3">
      <label>반<input class="t" id="gCls" inputmode="numeric" value="${esc(lastCls)}" required></label>
      <label>번호<input class="t" id="gNum" inputmode="numeric" required></label>
      <label>이름<input class="t" id="gName" maxlength="10" required autocomplete="off"></label>
    </div>
    <p class="mark no" id="gErr"></p>
    <button class="btn hot" type="submit" style="width:100%">학습지 시작하기</button>
  </form>`;
  $('#gate').onsubmit = e => { e.preventDefault(); enter(); };
  (lastCls ? $('#gNum') : $('#gCls')).focus();
}

async function enter() {
  const cls = parseInt($('#gCls').value, 10), num = parseInt($('#gNum').value, 10), name = $('#gName').value.trim().replace(/\s+/g, ' ');
  const err = m => { $('#gErr').textContent = m; };
  if (!(cls >= 1 && cls <= 20)) return err('반을 숫자로 써 주세요.');
  if (!(num >= 1 && num <= 40)) return err('번호를 숫자로 써 주세요.');
  if (!name) return err('이름을 써 주세요.');
  key = draftKey(sheet.id, cls, num);
  let d = readLS(key);
  if (d && d.name && d.name !== name) {
    const keep = await ask(`이 기기에 ${cls}반 ${num}번 답이 '${d.name}' 이름으로 저장돼 있어요.\n이어서 쓸까요, 새로 시작할까요?`, '이어서 쓰기', '새로 시작');
    if (!keep) d = null;
  }
  A = d && d.A ? d.A : {};
  submittedAt = d ? d.submittedAt || null : null;
  who = { cls, num, name };
  writeLS('ws:lastcls', String(cls));
  model.blocks.forEach(({ b, t }) => t.init && t.init(b, A));
  persist();
  renderWork();
  remote = null;
  if (fb) checkRemote(); else paintStatus();
}

function persist() {
  if (!key || !who) return;
  const ok = writeLS(key, { name: who.name, v: sheet.version || 1, A, savedAt: Date.now(), submittedAt });
  if (!ok && !persist.warned) { persist.warned = true; toast('이 기기에 임시 저장이 안 돼요. 다 쓰면 꼭 제출해 주세요.'); }
}

/* ---------- 작성 화면 ---------- */
function renderWork() {
  const tabs = [...sheet.tabs, SUBMIT];
  $('#me').hidden = false; $('#meText').textContent = `${who.cls}반 ${who.num}번 ${who.name}`;
  $('#nav').hidden = false;
  $('#tabs').innerHTML = tabs.map(t => `<button role="tab" type="button" data-tab="${t.id}">${esc(t.name)}<span class="dot" id="dot_${t.id}"></span></button>`).join('');
  $('#main').innerHTML = tabs.map((t, i) => `<section class="pane" id="p_${t.id}">${t === SUBMIT ? submitHTML() : `<h2>${esc(t.title || t.name)}</h2>${t.lead ? `<p class="lead">${esc(t.lead)}</p>` : ''}${(t.boxes || []).map(boxHTML).join('')}`}
    <div class="navbtns">${i ? `<button class="btn alt" type="button" data-go="${tabs[i - 1].id}">← ${esc(tabs[i - 1].name)}</button>` : '<span></span>'}${i < tabs.length - 1 ? `<button class="btn" type="button" data-go="${tabs[i + 1].id}">${esc(tabs[i + 1].name)} →</button>` : ''}</div></section>`).join('');
  $$('[data-k]').forEach(el => { const v = A[el.dataset.k]; if (v != null && typeof v === 'string') el.value = v; });
  $$('[data-today]').forEach(el => el.textContent = new Date().toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' }));
  $$('[data-myname]').forEach(el => el.textContent = who.name);
  paintAll();
  show(tabs.some(t => t.id === A._tab) ? A._tab : tabs[0].id, false);
}

function show(id, scroll = true) {
  cur = id; A._tab = id; persist();
  $$('.pane').forEach(p => p.classList.toggle('on', p.id === 'p_' + id));
  $$('[data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === id)));
  if (id === SUBMIT.id) paintSubmit();
  if (scroll) window.scrollTo({ top: $('#nav').offsetTop, behavior: 'smooth' });
}

function paintAll() {
  model.blocks.forEach(({ b, t }) => t.paint && t.paint(b, A));
  paintEx(); paintProgress();
  if (cur === SUBMIT.id) paintSubmit();
}
function paintEx() {
  $$('[data-exb]').forEach(b => {
    const ok = String(A[b.dataset.exb] || '').trim().length >= 5, p = b.nextElementSibling;
    b.disabled = !ok;
    if (!ok) { p.hidden = true; b.textContent = '예시 답 보기 (먼저 써 보세요)'; }
    else b.textContent = p.hidden ? '예시 답 보기' : '예시 답 접기';
  });
}
function paintProgress() {
  $('#prog').style.width = model.doneRate(A) + '%';
  sheet.tabs.forEach(t => {
    const cs = model.req.filter(c => c.tab === t.id), d = cs.filter(c => model.filled(c, A)).length;
    const el = $('#dot_' + t.id); if (el) el.textContent = cs.length ? `${d}/${cs.length}` : '';
  });
}

/* ---------- 이벤트 (한 번만 연결) ---------- */
function bindOnce() {
  $('#meChange').onclick = () => { persist(); who = null; key = null; showGate(); };
  document.addEventListener('click', e => {
    const tb = e.target.closest('[data-tab],[data-go]'); if (tb) return show(tb.dataset.tab || tb.dataset.go);
    if (!who) return;
    const ch = e.target.closest('[data-chips] button'); if (ch) { A[ch.parentElement.dataset.chips] = ch.dataset.v; return changed(); }
    const st = e.target.closest('[data-stars] button'); if (st) { A[st.parentElement.dataset.stars] = st.dataset.v; return changed(); }
    const ex = e.target.closest('[data-exb]'); if (ex) { const p = ex.nextElementSibling; p.hidden = !p.hidden; return paintEx(); }
    const ck = e.target.closest('[data-check]'); if (ck) {
      const blk = model.blocks.find(v => v.b.id === ck.dataset.check); if (!blk) return;
      blk.t.check(blk.b, A); changed();
      const s = blk.t.score(blk.b, A);
      toast(blk.b.type === 'order' ? (s.got ? '순서를 모두 맞혔어요!' : '다시 한번 생각해 봐요.') : `${s.max}개 중 ${s.got}개 맞았어요!`);
      return;
    }
    const mv = e.target.closest('[data-mv]'); if (mv) {
      const blk = model.blocks.find(v => v.b.id === mv.dataset.ord); if (!blk) return;
      blk.t.move(blk.b, A, +mv.dataset.i, +mv.dataset.mv); return changed();
    }
    if (e.target.closest('#doSubmit')) return doSubmit();
    if (e.target.closest('#doSave')) return doSave();
  });
  const onField = e => {
    const k = e.target.dataset && e.target.dataset.k; if (!k || !who) return;
    A[k] = e.target.value;
    if (e.target.dataset.clear) A['_c_' + e.target.dataset.clear] = '';
    changed();
  };
  document.addEventListener('input', onField);
  document.addEventListener('change', onField);
}
function changed() { persist(); paintAll(); }

/* ---------- 제출 ---------- */
function submitHTML() {
  return `<h2>정리하고 제출하기</h2><p class="lead">빠진 곳이 없는지 확인하고 제출해요. 제출한 뒤에도 고쳐서 다시 낼 수 있어요.</p>
  <div class="box" id="subBox"></div>`;
}
function paintSubmit() {
  const box = $('#subBox'); if (!box || !who) return;
  if (paintSubmit.done) return paintDone();
  const sc = model.scores(A), miss = model.req.filter(c => !model.filled(c, A));
  const online = !!fb;
  box.innerHTML = `<div class="sum"><div><b>${model.doneRate(A)}%</b>완성도</div>${sc.map(s => `<div><b>${s.got}/${s.max}</b>${esc(s.label)}</div>`).join('')}</div>
    <ul class="todo">${miss.length ? sheet.tabs.map(t => { const m = miss.filter(c => c.tab === t.id); return m.length ? `<li><button class="btn alt" type="button" data-go="${t.id}" style="font-size:16px;min-height:40px;padding:6px 12px">${esc(t.name)}</button> ${m.length}개 남음</li>` : ''; }).join('') : '<li class="y">✔ 모든 문항을 다 했어요!</li>'}</ul>
    ${online && closed ? '<p class="banner">지금은 제출이 닫혀 있어요. 선생님이 열어 주면 낼 수 있어요.</p>' : ''}
    <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center">
      <button class="btn hot" type="button" id="doSubmit" ${online && closed ? 'disabled' : ''}>${online ? (remote ? '고쳐서 다시 제출하기' : '제출하기') : '엑셀로 저장해서 내기'}</button>
      ${online ? '<button class="btn alt" type="button" id="doSave">내 기기에 저장만 하기</button>' : ''}
    </div>
    <p class="hint">${online ? '제출하면 선생님 화면에 바로 보여요.' : '저장된 파일을 선생님께 내요.'}${remote ? ` · 지금까지 ${remote.count}번 제출 (마지막 ${esc(timeStr(remote.lastAt))})` : ''}</p>`;
}
function paintDone() {
  $('#subBox').innerHTML = `<div class="done-card"><h3>제출했어요!</h3>
    <p>${remote ? `${remote.count}번째 제출 · ${esc(timeStr(remote.lastAt))}` : ''}</p>
    <p><button class="btn hot" type="button" id="doSave">📥 내 아이패드에 저장하기</button></p>
    <p class="hint">저장한 파일은 '파일' 앱의 다운로드 폴더에 들어가요.<br>고치고 싶으면 앞 탭에서 고친 뒤 다시 제출하면 돼요.</p>
    <button class="btn alt" type="button" id="again">다시 제출 화면 보기</button></div>`;
  $('#again').onclick = () => { paintSubmit.done = false; paintSubmit(); };
}

async function doSubmit() {
  if (!fb) { if (doSave()) { submittedAt = Date.now(); persist(); } return; }
  if (closed) return toast('지금은 제출이 닫혀 있어요.');
  const miss = model.req.filter(c => !model.filled(c, A)).length;
  if (miss && !(await ask(`아직 ${miss}개가 비어 있어요.\n그래도 제출할까요?`, '제출할래요', '더 쓸래요'))) return;
  const btn = $('#doSubmit'); btn.disabled = true; btn.textContent = '보내는 중…';
  try {
    const u = await anonUser(fb), D = fb.D;
    const r = D.ref(fb.db, `subs/${sheet.id}/${who.cls}-${who.num}`);
    const prev = (await D.get(r)).val();
    const answers = { _sheet: sheet.id }; model.cols.forEach(c => { const v = c.val(A); if (v) answers[c.id] = String(v).slice(0, 3000); });
    const scores = {}; model.scores(A).forEach(s => scores[s.key] = `${s.got}/${s.max}`);
    await D.set(r, {
      uid: u.uid, cls: who.cls, num: who.num, name: who.name, v: sheet.version || 1,
      answers, scores, done: model.doneRate(A) + '%',
      count: ((prev && prev.count) || 0) + 1,
      firstAt: (prev && prev.firstAt) || D.serverTimestamp(), lastAt: D.serverTimestamp()
    });
    remote = { count: ((prev && prev.count) || 0) + 1, lastAt: Date.now() };
    submittedAt = Date.now(); persist();
    paintSubmit.done = true; paintDone(); paintStatus();
    toast('제출했어요!');
  } catch (e) {
    console.warn(e);
    const denied = /permission/i.test(String(e && (e.code || e.message)));
    toast(denied ? (closed ? '지금은 제출이 닫혀 있어요.' : '이 번호는 다른 기기에서 이미 제출했어요. 번호를 확인하거나 선생님께 말해 주세요.') : '보내지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.');
    btn.disabled = false; btn.textContent = '다시 제출하기';
  }
}
function doSave() {
  const wb = studentWorkbook(sheet, model, who, A);
  const ok = saveWB(wb, studentFileName(sheet, who));
  if (ok) toast('엑셀 파일로 저장했어요.');
  return ok;
}

/* ---------- 상태 띠 ---------- */
async function checkRemote() {
  if (!fb || !who) return;
  try {
    const s = (await fb.D.get(fb.D.ref(fb.db, `subs/${sheet.id}/${who.cls}-${who.num}`))).val();
    remote = s ? { count: s.count || 1, lastAt: s.lastAt } : null; checkRemote.other = false;
  } catch (e) { checkRemote.other = /permission/i.test(String(e && (e.code || e.message))); }
  paintStatus(); paintSubmit();
}
function banner(msg, ok) { $('#status').innerHTML = `<p class="banner${ok ? ' ok' : ''}">${esc(msg)}</p>`; }
function paintStatus() {
  if (!who) return;
  if (checkRemote.other) return banner('이 반·번호는 다른 기기에서 제출된 기록이 있어요. 번호가 맞는지 확인해 주세요.');
  if (fb && closed) return banner('지금은 이 학습지 제출이 닫혀 있어요. 쓰는 건 계속할 수 있어요.');
  if (remote) return banner(`제출 완료 · ${remote.count}번 제출 (마지막 ${timeStr(remote.lastAt)}) · 고쳐서 다시 낼 수 있어요.`, true);
  $('#status').innerHTML = '';
}
