// 선생님 현황판
// 상태 흐름: 로그인 확인 → [제출 현황] 학습지 고르기 → 실시간 번호판(열기/닫기) → 학생 답·도장 → 엑셀/삭제
//                       → [학생 열쇠] 명단 입력 → 열쇠 발급/재발급 → QR 카드 인쇄
import { $, $$, esc, toast, ask, CONFIG, hasFirebase, firebase, isTeacher, loadCatalog, loadSheet, applyTheme, readLS, writeLS, timeStr } from './common.js';
import { buildModel, sheetVideos } from './blocks.js';
import { SUBJECTS, subjectOf } from './subjects.js';
import { classWorkbook, readStudentFiles, saveWB, studentWorkbookFromSub, imageWorkbookBytes, saveBytes, zipFiles, studentFileName } from './export.js';
import { snapSheet } from './snap.js';
import { snapApp } from './appsnap.js';
import { openBundle } from './bundle.js';
import { newKey, showKey, shelfUrl } from './keys.js';
import { renderDrawing, hasDrawing } from './draw.js';
import { playSrc, stopPlay } from './audio.js';
import { setShare, wipeRecordings } from './rec.js';
import { showDoor, closeDoor } from './door.js';

const STAMPS = ['참 잘했어요', '최고예요', '정성 가득', '멋진 생각'];
let fb = null, user = null, catalog = [], sheet = null, model = null, subj = null;
let groupsAll = {}, gDraft = null, gOn = false, unGroups = null;
let subs = {}, closed = false, unsub = [], sel = null, roster = {}, stampAll = {}, unRoster = null, unStamps = null, cur = 'subs';
let liveAll = {}, pseudo = false, unCfg = null, idleT = null;
let draftSel = null, draftRec = null;   // 📝 임시저장 보기: 고른 학생 { cls, num, key } · 읽어 온 { A, at, v }

init();

async function init() {
  catalog = await loadCatalog();
  const last = readLS('ws:t:sheet');
  const lastC = catalog.find(c => c.id === last) || catalog[catalog.length - 1];
  subj = lastC ? subjectOf(lastC.subject).name : SUBJECTS[0].name;
  fillPicker(lastC && lastC.id);
  $('#pick').onchange = () => { writeLS('ws:t:sheet', $('#pick').value); openSheet(); };
  $('#subPick').onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; subj = b.dataset.s; fillPicker(); writeLS('ws:t:sheet', $('#pick').value); openSheet(); };
  $('#kCls').value = readLS('ws:t:cls') || 1;
  bind();
  showTab(readLS('ws:t:tab') || 'subs');
  await openSheet();

  if (!hasFirebase) {
    showTab('subs'); $('#mergeBox').hidden = false; $('#toList').hidden = false;
    $('#acctText').textContent = '서버 연결 전';
    offNote('아직 Firebase가 연결되지 않았어요. 지금은 "학생 엑셀 파일로 모으기"만 쓸 수 있어요.');
    return;
  }
  fb = await firebase();
  if (!fb) { $('#loginCard').hidden = true; $('#acctText').textContent = '서버 연결 실패'; offNote('Firebase에 연결하지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.'); return; }
  fb.A.onAuthStateChanged(fb.auth, u => { user = u; paintAcct(); startLive(); watchRoster(); watchStamps(); watchGroups(); watchConfig(); armIdle(); });
}

function fillPicker(keep) {
  const n = name => catalog.filter(c => subjectOf(c.subject).name === name).length;
  $('#subPick').innerHTML = SUBJECTS.map(x => `<button type="button" data-s="${x.name}" class="${x.name === subj ? 'sel' : ''}" style="--c:${x.main}">${x.name} ${n(x.name)}</button>`).join('');
  const list = catalog.filter(c => subjectOf(c.subject).name === subj).slice().reverse();
  $('#pick').innerHTML = list.length ? list.map(c => `<option value="${esc(c.id)}">${esc(`${c.grade}-${c.semester} ${c.unit} · ${c.lesson} · ${c.title}`)}</option>`).join('') : '<option value="">이 과목은 아직 학습지가 없어요</option>';
  if (keep && list.some(c => c.id === keep)) $('#pick').value = keep;
}

function offNote(msg) { const n = $('#offNote'); n.hidden = false; n.textContent = msg; }

// 로그인 전에는 로그인 카드만. 선생님 계정이거나 서버 없는 파일 모드일 때만 나머지가 보임
const allowed = () => !hasFirebase || isTeacher(user);
let doorMsg = '';
async function googleLogin() {
  const p = new fb.A.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' });
  try {
    const c = await fb.A.signInWithPopup(fb.auth, p);
    if (!isTeacher(c.user)) { doorMsg = `${c.user.email}은(는) 선생님 계정이 아니에요.`; await fb.A.signOut(fb.auth); }
    return null;
  } catch (e) {
    if (/popup-blocked/i.test(e.code || '')) { try { await fb.A.signInWithRedirect(fb.auth, p); return null; } catch (x) { } }
    return /cancelled|closed/i.test(e.code || '') ? '' : '로그인하지 못했어요: ' + (e.code || e.message);
  }
}
function paintAcct() {
  const t = isTeacher(user);
  $('#loginCard').hidden = true;
  if (fb && !t) { showDoor({ mode: 'teacher', title: '선생님 현황판', sub: '제출 현황은 선생님만 볼 수 있어요', msg: doorMsg, onGoogle: googleLogin }); doorMsg = ''; }
  else closeDoor(); $('#logout').hidden = !(user && !user.isAnonymous);
  $('#acctText').textContent = t ? user.email : (user && !user.isAnonymous ? `${user.email} (선생님 계정 아님)` : '로그인 전');
  $('#tabs').hidden = !t;
  $('#live').hidden = !t || !sheet;
  $('#keysPane').hidden = !t || cur !== 'keys';
  $('#setupPane').hidden = !t || cur !== 'setup';
  $('#subsPane').hidden = !allowed() || cur !== 'subs';
  $('#mergeBox').hidden = !allowed();
  $('#toList').hidden = !allowed();
  if (t) checkRules();
  if (t) $('#offNote').hidden = true;
}

function showTab(t) {
  cur = t; writeLS('ws:t:tab', t);
  $$('#tabs button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === t)));
  $('#subsPane').hidden = t !== 'subs' || !allowed();
  $('#keysPane').hidden = t !== 'keys' || !isTeacher(user);
  $('#setupPane').hidden = t !== 'setup' || !isTeacher(user);
  if (t === 'keys') paintRoster();
  if (t === 'setup') loadRules();
}

async function openSheet() {
  const id = $('#pick').value; sel = null; draftSel = draftRec = null; $('#detail').hidden = true;
  unsub.forEach(f => f()); unsub = []; subs = {};
  if (!id) { sheet = null; $('#live').hidden = true; $('#pickInfo').textContent = ''; applyTheme(null, subj); return; }
  try { sheet = await loadSheet(id); } catch (e) { toast(e.message); return; }
  model = buildModel(sheet); applyTheme(sheet.theme, sheet.subject);
  $('#pickInfo').textContent = `${sheet.unit} · ${sheet.goal || ''} · 문항 ${model.cols.length}개`;
  const url = new URL('sheet.html', location.href); url.search = '?id=' + sheet.id; url.hash = '';
  $('#url').textContent = url.href;
  const pv = new URL(url.href); pv.searchParams.set('preview', '1'); $('#preview').href = pv.href;
  { const tc = $('#tclass'); if (tc) { tc.href = `class.html?id=${encodeURIComponent(sheet.id)}`; tc.onclick = () => { tc.href = `class.html?id=${encodeURIComponent(sheet.id)}&cls=${encodeURIComponent($('#cls').value || 1)}`; }; } }   // 🧑‍🏫 수업 모드(2026-12-21)
  { const tg = $('#tguide'), tu = guideUrl(sheet); if (tg) { tg.hidden = !tu; if (tu) tg.href = tu; } }
  { const tl = $('#tlisten'); if (tl) { tl.hidden = !sheet.relay; if (sheet.relay) { tl.textContent = `🎧 ${sheet.relay} ↗ (새 창)`; tl.onclick = () => { tl.href = `listen.html?id=${encodeURIComponent(sheet.id)}&cls=${encodeURIComponent($('#cls').value || 1)}`; }; tl.href = `listen.html?id=${encodeURIComponent(sheet.id)}`; } } }   // 모둠 이어 듣기
  { const tb = $('#tboard'), bs = (sheet.boards || []); if (tb) { tb.hidden = !bs.length; tb.onclick = () => { tb.href = `board.html?id=${encodeURIComponent(sheet.id)}&b=${encodeURIComponent((bs[0] || {}).id || '')}&cls=${encodeURIComponent($('#cls').value || 1)}`; }; tb.href = `board.html?id=${encodeURIComponent(sheet.id)}`; } }   // 🧷 반 게시판(선생님 TV 화면, board.html) 2026-12-20
  // 📘 교사용(슬라이드·정답): 선생님만 열리는 Claude 비공개 페이지 (2026-12-20)
  fillClassSelect(readLS('ws:t:cls') || sheet.defaultClass || 1);
  $('#size').value = readLS('ws:t:size') || 18;
  $('#live').hidden = !isTeacher(user);
  $('#gallery').hidden = !model.cols.some(c => c.draw);
  $('#audios').hidden = $('#wipeAudio').hidden = !model.cols.some(c => c.audio);
  $('#imgMany').hidden = false;   // 웹앱 학습지도 화면을 찍어 사진 엑셀로(2026-12-18, appsnap.js)
  startLive();
}

/* ---------- 실시간 ---------- */
function startLive() {
  unsub.forEach(f => f()); unsub = []; subs = {}; paintBoard();
  if (!fb || !isTeacher(user) || !sheet) return;
  const D = fb.D;
  unsub.push(D.onValue(D.ref(fb.db, `subs/${sheet.id}`), s => { subs = s.val() || {}; fillClassSelect($('#cls').value); paintBoard(); if (sel) paintDetail(); }, e => toast('제출 목록을 읽지 못했어요: ' + e.message)));
  unsub.push(D.onValue(D.ref(fb.db, `state/${sheet.id}/closed`), s => { closed = s.val() === true; paintToggle(); }, () => { }));
  recShare = false; paintRec(); if (sheet.recMode) unsub.push(D.onValue(D.ref(fb.db, `state/${sheet.id}/rec/share`), s => { recShare = s.val() === true; paintRec(); }, () => { }));
  unsub.push(D.onValue(D.ref(fb.db, `state/${sheet.id}/group`), s => { gOn = s.val() === true || sheet.group === true; paintGroupToggle(); paintBoard(); }, () => { }));
  unsub.push(D.onValue(D.ref(fb.db, `live/${sheet.id}`), s => { liveAll = s.val() || {}; paintBoard(); }, () => { }));
}
// 1분마다 번호판 다시 그림 ('작성 중'이 오래되면 사라지게)
setInterval(() => { if (sheet && isTeacher(user)) paintBoard(); }, 60000);
function watchConfig() {
  if (unCfg) unCfg(); unCfg = null;
  if (!fb || !isTeacher(user)) return;
  unCfg = fb.D.onValue(fb.D.ref(fb.db, 'config/pseudo'), s => { pseudo = s.val() === true; $('#pseudo').checked = pseudo; paintBoard(); if (cur === 'keys') paintRoster(); }, () => { });
}

/* ---------- 이름: 가명 모드면 이 기기에만 있는 명단에서 ---------- */
const localNames = () => readLS('ws:t:names') || {};
const saveLocalNames = (cls, map) => { const all = localNames(); all[cls] = { ...(all[cls] || {}), ...map }; writeLS('ws:t:names', all); };
const nameOf = (cls, num, fb2) => (localNames()[cls] || {})[num] || ((roster[cls] || {})[num] || {}).name || (fb2 !== undefined ? fb2 : `${num}번`);
function watchRoster() {
  if (unRoster) unRoster(); unRoster = null;
  if (!fb || !isTeacher(user)) return;
  unRoster = fb.D.onValue(fb.D.ref(fb.db, 'roster'), s => { roster = s.val() || {}; paintBoard(); if (cur === 'keys') paintRoster(); }, () => { });
}
function watchGroups() {   // 👥 모둠(2026-12-21) groups/{반}/{g1…} = { name, m:{'반-번호':true} }
  if (unGroups) unGroups(); unGroups = null;
  if (!fb || !isTeacher(user)) return;
  unGroups = fb.D.onValue(fb.D.ref(fb.db, 'groups'), s => { groupsAll = s.val() || {}; if (cur === 'keys' && !gDraft) paintGroups(); paintBoard(); }, () => { });
}
function watchStamps() {
  if (unStamps) unStamps(); unStamps = null;
  if (!fb || !isTeacher(user)) return;
  unStamps = fb.D.onValue(fb.D.ref(fb.db, 'stamps'), s => { stampAll = s.val() || {}; paintBoard(); if (sel) paintDetail(); }, () => { });
}
let recShare = false;
function paintRec() { const b = $('#trec'); if (!b || !sheet) return; b.hidden = !sheet.recMode; b.textContent = recShare ? '🎤 녹음: 모둠이 함께 듣기 · 서버 (눌러서 끄기)' : '🎤 녹음: 그 아이패드에만'; b.classList.toggle('hot', recShare); }
function paintGroupToggle() {
  const b = $('#tgroup'); if (!b || !sheet) return;
  b.hidden = !!model.app && !sheet.groupApp;   // 웹앱은 모둠 쓰기를 갖춘 앱(json groupApp)만
  b.textContent = gOn ? '👥 모둠으로 쓰는 중 (눌러서 끄기)' : '👥 모둠으로 쓰기: 끔';
  b.classList.toggle('hot', gOn);
}
function paintToggle() { const b = $('#toggle'); b.className = 'pill ' + (closed ? 'shut' : 'open'); b.textContent = closed ? '제출 닫힘 (눌러서 열기)' : '제출 받는 중 (눌러서 닫기)'; }

function fillClassSelect(keep) {
  const set = new Set([...Object.values(subs).map(r => +r.cls), ...Object.keys(roster).map(Number)].filter(Boolean));
  set.add(+keep || +(sheet && sheet.defaultClass) || 1);
  $('#cls').innerHTML = [...set].sort((a, b) => a - b).map(c => `<option value="${c}">${c}반</option>`).join('');
  $('#cls').value = String(+keep || [...set][0]);
}

// slot = '반-번호', key = 학생 책장 열쇠
const recs = () => Object.entries(subs).map(([slot, r]) => ({ ...r, slot }));
const stampOf = r => r && r.key && stampAll[r.key] ? stampAll[r.key][sheet.id] : null;
function paintBoard() {
  if (!sheet) return;
  const cls = +$('#cls').value, ros = roster[cls] || {};
  const rosN = Object.keys(ros).map(Number);
  const size = Math.max(1, Math.min(40, +$('#size').value || 18));
  const mine = recs().filter(r => +r.cls === cls), byNum = {};
  mine.forEach(r => byNum[r.num] = r);
  const nums = [...new Set([...Array.from({ length: Math.max(size, rosN.length ? Math.max(...rosN) : 0) }, (_, i) => i + 1), ...mine.map(r => +r.num)])].sort((a, b) => a - b);
  $('#board').innerHTML = nums.map(n => {
    const r = byNum[n], nm = nameOf(cls, n, r ? r.name : '');
    if (!r) {
      const lv = liveAll[`${cls}-${n}`], fresh = lv && lv.at && Date.now() - lv.at < 15 * 60000;
      const hasKey = ros[n] && ros[n].key, seen = lv && lv.at;
      const qr = hasKey ? (seen ? ` data-draft="${n}"` : ` data-qr="${n}"`) : '';
      // ⏸ 하다 멈춤(2026-12-17): 쓰다가 제출 안 하고 나간 학생 — 마지막 '작성 중' 신호(진행률·시각)를 15분 뒤에도 흐리게 남긴다. 아예 안 연 학생(신호 없음)만 '미제출'
      const paused = !fresh && lv && lv.at;
      return `<div class="tile${fresh ? ' live' : paused ? ' paused' : ''}${qr ? ' miss' : ''}${draftSel && draftSel.cls === cls && draftSel.num === n ? ' sel' : ''}"${qr} role="${qr ? 'button' : 'presentation'}"${qr ? ' tabindex="0"' : ''}><b>${n}</b>${esc(nm)}<small>${fresh ? `작성 중 · ${esc(lv.done)}` : paused ? `⏸ 하다 멈춤 ${esc(lv.done || '')} · ${esc(timeStr(lv.at))}` : '미제출'}</small></div>`;
    }
    const st = stampOf(r);
    return `<button type="button" class="tile on${sel === r.slot ? ' sel' : ''}" data-slot="${esc(r.slot)}"><b>${n}</b>${esc(nm)}<small>${esc(r.done || '')} · ${r.count || 1}회 · ${esc(timeStr(r.lastAt))}</small>${st ? `<span class="tstamp">${esc(st.stamp)}</span>` : ''}</button>`;
  }).join('');
  const writing = nums.filter(n => !byNum[n] && liveAll[`${cls}-${n}`] && Date.now() - liveAll[`${cls}-${n}`].at < 15 * 60000).length;
  const pausedN = nums.filter(n => !byNum[n] && liveAll[`${cls}-${n}`] && liveAll[`${cls}-${n}`].at && Date.now() - liveAll[`${cls}-${n}`].at >= 15 * 60000).length;
  $('#count').textContent = mine.length; $('#countOf').textContent = `/ ${nums.length}명 제출${writing ? ` · 작성 중 ${writing}명` : ''}${pausedN ? ` · 하다 멈춤 ${pausedN}명` : ''}`;
  paintStuck(cls, byNum);
  paintRates(mine);
  paintGroupLine(cls, byNum);
}
/* 👥 모둠 학습지면 번호판 위에 모둠별 한 줄 — 모둠 안에서 가장 많이 한 사람의 진행률(같이 쓰니 모두 같아짐)·낸 사람 */
function paintGroupLine(cls, byNum) {
  let el = $('#grpLine');
  if (!el) { el = document.createElement('div'); el.id = 'grpLine'; el.className = 'hint'; el.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;margin:6px 0'; $('#board').before(el); }
  const gs = groupsAll[cls] || {};
  if (!gOn || !Object.keys(gs).length) { el.innerHTML = gOn ? '👥 모둠 학습지예요. 이 반은 아직 모둠이 없어요 — 학생 책장 열쇠 탭의 \'모둠 짜기\'에서 짜 주세요.' : ''; return; }
  el.innerHTML = Object.keys(gs).sort((a, b) => +a.slice(1) - +b.slice(1)).map(g => {
    const nums = Object.keys(gs[g].m || {}).map(x => +x.split('-')[1]).sort((a, b) => a - b);
    const got = nums.filter(n => byNum[n]).length, done = model.app ? got > 0 && got === nums.length : got > 0;   // 웹앱은 각자 제출
    const pr = Math.max(0, ...nums.map(n => parseInt((byNum[n] && byNum[n].done) || (liveAll[`${cls}-${n}`] || {}).done || 0) || 0));
    return `<span class="pill ${done ? 'open' : ''}" style="font-size:14px">👥 ${esc(gs[g].name)} · ${done ? '✅ 냄' : model.app && got ? `냄 ${got}/${nums.length}명` : pr + '%'} · ${nums.map(n => esc(nameOf(cls, n, n + '번'))).join(', ')}</span>`;
  }).join('');
}

/* ---------- 👥 모둠 짜기 (학생 책장 열쇠 탭) ---------- */
function gLoad(cls) {
  const gs = groupsAll[cls] || {}, d = {};
  Object.keys(gs).forEach(g => Object.keys(gs[g].m || {}).forEach(sl => d[+sl.split('-')[1]] = g));
  const names = {}; Object.keys(gs).forEach(g => names[g] = gs[g].name);
  return { cls, of: d, names };
}
function paintGroups() {
  const cls = +$('#kCls').value || 1;
  if (!gDraft || gDraft.cls !== cls) gDraft = null;
  const D = gDraft || gLoad(cls), ros = roster[cls] || {};
  const nums = Object.keys(ros).map(Number).sort((a, b) => a - b);
  const used = Object.values(D.of).map(g => +String(g).slice(1));
  const cnt = Math.max(+$('#gCount').value || 6, ...used, 2); $('#gCount').value = cnt;
  if (!nums.length) { $('#gGrid').innerHTML = '<p class="hint">이 반은 아직 명단(열쇠)이 없어요. 위에서 열쇠를 먼저 만들어 주세요.</p>'; return; }
  const gName = i => D.names['g' + i] || `${i}모둠`;
  const cards = Array.from({ length: cnt }, (_, i) => i + 1).map(i => {
    const ms = nums.filter(n => D.of[n] === 'g' + i);
    return `<div class="box" style="margin:0;padding:10px"><b>${esc(gName(i))}</b> <span class="hint">${ms.length}명</span><div class="hint">${ms.map(n => esc(`${n} ${nameOf(cls, n, '')}`)).join(' · ') || '—'}</div></div>`;
  }).join('');
  $('#gGrid').innerHTML = `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:8px;margin:8px 0">${cards}</div>
    <table class="ans"><thead><tr><th>번호</th><th>이름</th><th>모둠</th></tr></thead><tbody>${nums.map(n => `<tr><td>${n}</td><td>${esc(nameOf(cls, n, ''))}</td><td><select data-gnum="${n}"><option value="">없음</option>${Array.from({ length: cnt }, (_, i) => `<option value="g${i + 1}"${D.of[n] === 'g' + (i + 1) ? ' selected' : ''}>${esc(gName(i + 1))}</option>`).join('')}</select></td></tr>`).join('')}</tbody></table>`;
}
async function saveGroups() {
  const cls = +$('#kCls').value; if (!(cls >= 1 && cls <= 20)) return toast('반을 먼저 써 주세요.');
  const D = gDraft || gLoad(cls), out = {};
  Object.entries(D.of).forEach(([n, g]) => { if (!g) return; (out[g] = out[g] || { name: String(D.names[g] || `${g.slice(1)}모둠`).slice(0, 20), m: {} }).m[`${cls}-${n}`] = true; });
  try { await fb.D.set(fb.D.ref(fb.db, `groups/${cls}`), Object.keys(out).length ? out : null); gDraft = null; toast(`${cls}반 모둠 ${Object.keys(out).length}개를 저장했어요.`); $('#gMsg').textContent = ''; paintGroups(); }
  catch (e) { toast(/permission/i.test(String(e.code || e.message)) ? '저장이 거절됐어요. 설정 탭에서 새 보안 규칙을 게시했는지 확인해 주세요.' : '저장하지 못했어요: ' + e.message); }
}
function bindGroups() {
  $('#gGrid').addEventListener('change', e => {
    const s = e.target.closest('[data-gnum]'); if (!s) return;
    const cls = +$('#kCls').value || 1; gDraft = gDraft && gDraft.cls === cls ? gDraft : gLoad(cls);
    gDraft.of[s.dataset.gnum] = s.value; $('#gMsg').textContent = '✏️ 고친 것이 있어요. [💾 모둠 저장]을 눌러야 학생 화면에 들어가요.'; paintGroups();
  });
  $('#gCount').oninput = () => paintGroups();
  $('#kCls').addEventListener('input', () => { gDraft = null; $('#gMsg').textContent = ''; paintGroups(); });
  $('#gSave').onclick = saveGroups;
  $('#gClear').onclick = async () => {
    const cls = +$('#kCls').value || 1;
    if (!(await ask(`${cls}반 모둠을 모두 비울까요? (모둠 학습지에 같이 쓴 답은 그대로 남아요)`, '비우기'))) return;
    gDraft = { cls, of: {}, names: {} }; $('#gMsg').textContent = '✏️ 비웠어요. [💾 모둠 저장]을 눌러야 반영돼요.'; paintGroups();
  };
  $('#gHub').onclick = async () => {
    if (!window.HubRoster || !window.HubRoster.groups) return toast('체크보드 연결 도구를 불러오지 못했어요. 새로 고쳐 주세요.');
    const b = $('#gHub'); b.disabled = true;
    try {
      const r = await window.HubRoster.groups({ key: 'ws:t:hub', mine: true });
      if (!r.groups.length) toast('체크보드에 최근 석 달 모둠이 없어요. 여기서 직접 짜 주세요.');
      else {
        const cls = +$('#kCls').value || 1, ros = roster[cls] || {}, d = { cls, of: {}, names: {} }, miss = [];
        r.groups.forEach((g, i) => { const gid = 'g' + (i + 1); d.names[gid] = g.name; g.nos.forEach((n, j) => { if (ros[n]) d.of[n] = gid; else miss.push(`${n} ${g.names[j] || ''}`.trim()); }); });
        gDraft = d; $('#gCount').value = Math.max(2, r.groups.length);
        $('#gMsg').textContent = `📋 체크보드 ${r.month} 모둠 ${r.groups.length}개를 가져왔어요. 확인하고 [💾 모둠 저장]을 눌러 주세요.` + (miss.length ? ` (열쇠가 없어 빠진 학생: ${miss.join(', ')})` : '');
        paintGroups();
      }
    } catch (e) { const m = window.HubRoster.why(e); if (m) toast(m); }
    b.disabled = false;
  };
  $('#trec').onclick = async () => {
    if (!sheet || !sheet.recMode) return;
    const on = !recShare;
    if (on && !(await ask("모둠이 각자 아이패드에서 녹음하고 함께 듣게 할까요?\n학생 목소리가 인터넷 서버(해외)에 저장돼요. 쓰고 나면 [녹음만 지우기]를 눌러 주세요.", '함께 듣기 켜기'))) return;
    try { await setShare(fb, sheet.id, on); toast(on ? '이제 모둠이 서로의 녹음을 들어요.' : '이제 녹음은 그 아이패드에만 남아요. 이미 올라간 녹음은 [녹음만 지우기]로 지워 주세요.'); } catch (e) { toast('바꾸지 못했어요: ' + e.message); }
  };
  $('#tgroup').onclick = async () => {
    if (!sheet) return;
    if (sheet.group === true) return toast('이 학습지는 처음부터 모둠 학습지로 만들어졌어요.');
    const on = !gOn;   // 누르기 전에 정해 둠 — 저장하는 사이 gOn 이 이미 바뀌어 알림이 거꾸로 나왔음
    try { await fb.D.set(fb.D.ref(fb.db, `state/${sheet.id}/group`), on ? true : null); toast(on ? '이제 모둠이 같이 써요. 학생은 학습지를 새로 열면 모둠 화면이 돼요.' : '모둠 쓰기를 껐어요. 이제 각자 써요.'); }
    catch (e) { toast(/permission/i.test(String(e.code || e.message)) ? '거절됐어요. 설정 탭에서 새 보안 규칙을 게시했는지 확인해 주세요.' : e.message); }
  };
}
/* 🧭 지금 머무는 문항(2026-12-16): 아직 안 낸 학생들의 '작성 중' 신호에 담긴 문항 id(q)·머문 초(qs)를 모아,
   여러 명이 있거나 오래 머무는 문항을 번호판 위에 보여 준다. 머문 시간 = 신호 때까지 머문 시간 + 신호 뒤 지난 시간
   (막힌 학생은 아무것도 안 쓰니 신호가 안 온다 → 그 침묵도 머문 시간으로 센다). 10분 넘게 조용하면 자리를 뜬 것으로 보고 뺀다. */
function stuckList(cls, byNum) {
  const now = Date.now(), by = {};
  Object.keys(liveAll).forEach(slot => {
    const lv = liveAll[slot], [c, n] = slot.split('-').map(Number);
    if (c !== cls || byNum[n] || !lv || !lv.q || !lv.at || now - lv.at > 10 * 60000) return;
    const sec = (Number(lv.qs) || 0) + Math.max(0, (now - lv.at) / 1000);
    (by[lv.q] = by[lv.q] || []).push({ n, sec });
  });
  const col = id => model && model.cols.find(c => c.id === id);
  return Object.keys(by).map(q => {
    const a = by[q], avg = a.reduce((x, y) => x + y.sec, 0) / a.length, c = col(q);
    return { q, label: c ? String(c.label || q) : q, sec: c ? c.sec : '', who: a.map(x => x.n).sort((x, y) => x - y), n: a.length, avg };
  }).filter(x => x.n >= 2 || x.avg >= 120).sort((x, y) => (y.n - x.n) || (y.avg - x.avg)).slice(0, 3);   // 2명 이상이거나 혼자라도 2분 넘게
}
function paintStuck(cls, byNum) {
  const el = $('#stuck'); if (!el) return;
  const list = stuckList(cls, byNum);
  el.hidden = !list.length;
  const mins = s => s < 60 ? '1분 안쪽' : Math.round(s / 60) + '분';
  el.innerHTML = list.length ? '🧭 <b>지금 머무는 문항</b> ' + list.map(x =>
    `<span class="stk${x.n >= 3 || x.avg >= 180 ? ' hot' : ''}" title="${esc(x.sec || '')} · ${x.who.join('·')}번"><b>${esc(x.label.length > 22 ? x.label.slice(0, 22) + '…' : x.label)}</b> ${x.n}명 · 평균 ${mins(x.avg)}</span>`).join('') : '';
}
setInterval(() => { if (sheet && !$('#live').hidden && $('#board')) { const cls = +$('#cls').value, byNum = {}; recs().filter(r => +r.cls === cls).forEach(r => byNum[r.num] = r); paintStuck(cls, byNum); } }, 20000);   // 조용히 머무는 시간도 늘어나게

/* ---------- 문항별 정답률 (자동 채점 문항) ---------- */
function paintRates(mine) {
  const cols = model.cols.filter(c => c.mark && !c.filled);
  if (!cols.length) { $('#ratesBox').hidden = true; return; }
  $('#ratesBox').hidden = false;
  let sec = '', low = 0;
  const rows = cols.map(c => {
    let o = 0, n = 0;
    mine.forEach(r => { const m = c.mark(r.answers || {}); if (m) { n++; if (m === 'O') o++; } });
    const pct = n ? Math.round(o / n * 100) : 0; if (n && pct < 60) low++;
    const head = c.sec !== sec ? `<div class="rsec">${esc(sec = c.sec)}</div>` : '';
    return `${head}<div class="rate${n && pct < 60 ? ' low' : ''}"><span>${esc(c.label.length > 34 ? c.label.slice(0, 34) + '…' : c.label)}</span><i><b style="width:${pct}%"></b></i><span class="n">${n ? `${pct}% · ${o}/${n}명` : '응답 없음'}</span></div>`;
  }).join('');
  $('#rates').innerHTML = rows;
  $('#ratesSum').textContent = mine.length ? (low ? `· 60% 아래 ${low}문항` : '· 모두 60% 이상') : '';
}

/* 📝 임시저장 보기(2026-12-17): 아직 안 낸 학생이 쓰던 답(drafts/{열쇠}/{학습지}, 3초마다 올라옴)을 누를 때 한 번 읽어 제출 답과 같은 표로 보여 준다.
   실시간으로 따라가지 않는다(다시 읽기 단추). 도장·삭제 없음. 녹음은 길이만, 웹앱 학습지는 앱이 모아 둔 입력칸 값(A._app 의 f)만. 규칙 변경 없음(선생님은 drafts 전체 읽기). */
async function openDraft(cls, num) {
  const ro = (roster[cls] || {})[num];
  if (!ro || !ro.key) return;
  sel = null; draftSel = { cls, num, key: ro.key }; draftRec = null;
  paintBoard(); paintDraft(); $('#detail').scrollIntoView({ behavior: 'smooth' });
  const mine = draftSel;
  try {
    const v = (await fb.D.get(fb.D.ref(fb.db, `drafts/${ro.key}/${sheet.id}`))).val();
    if (draftSel !== mine) return;
    let A = null; try { A = v && typeof v.A === 'string' ? JSON.parse(v.A) : null; } catch (e) { }
    draftRec = A && typeof A === 'object' ? { A, at: v.at, v: v.v } : { none: true };
  } catch (e) { if (draftSel !== mine) return; draftRec = { err: e.message }; }
  paintDraft();
}
function draftAnswers(A) {
  const ans = {}, draws = {};
  if (model.app) {
    let f = {}; try { const st = typeof A._app === 'string' ? JSON.parse(A._app) : A._app; f = (st && st.f) || {}; } catch (e) { }
    model.cols.forEach(c => { const v = f[c.id] && f[c.id].v != null ? f[c.id].v : A[c.id]; if (v != null && v !== '') ans[c.id] = String(v).slice(0, 3000); });
  } else {
    model.cols.forEach(c => { let v = ''; try { v = c.val(A); } catch (e) { } if (v) ans[c.id] = String(v).slice(0, 3000); if (c.draw && hasDrawing(A[c.id])) draws[c.id] = A[c.id]; });
  }
  return { ans, draws };
}
function paintDraft() {
  const d = $('#detail'), s = draftSel;
  if (!s) { d.hidden = true; return; }
  d.hidden = false;
  const head = `<div class="row" style="justify-content:space-between"><h3 style="margin:0">${s.cls}반 ${s.num}번 ${esc(nameOf(s.cls, s.num, ''))} <small style="font-weight:400">· 📝 임시저장</small></h3><span class="row"><button class="btn alt" type="button" id="draftReload">다시 읽기</button><button class="btn alt" type="button" id="draftQr">열쇠 QR</button><button class="btn alt" type="button" id="closeDetail">닫기</button></span></div>`;
  const r = draftRec;
  if (!r) { d.innerHTML = head + '<p class="hint">쓰던 답을 읽는 중…</p>'; return; }
  if (r.err) { d.innerHTML = head + `<p class="hint">읽지 못했어요: ${esc(r.err)}</p>`; return; }
  if (r.none) { d.innerHTML = head + '<p class="hint">서버에 임시저장이 아직 없어요. 열어만 보고 아무것도 안 썼거나, 방금 쓰기 시작한 학생이에요(3초 뒤 올라와요).</p>'; return; }
  const { ans, draws } = draftAnswers(r.A);
  let done = ''; try { done = (model.app ? (+r.A._done || 0) : model.doneRate(r.A)) + '%'; } catch (e) { }
  const old = r.v && sheet.version && r.v !== sheet.version ? ' · 예전 판 학습지로 쓰던 답' : '';
  d.innerHTML = head + `<p class="hint"><b>아직 제출하지 않았어요.</b> 완성도 ${esc(done)} · 마지막 저장 ${esc(timeStr(r.at))}${old}<br>누른 순간의 모습이에요. 학생이 더 쓰면 [다시 읽기]를 눌러요.${model.app ? ' 웹앱 학습지라 입력칸 값만 보여요.' : ''}</p>
    <div style="overflow-x:auto"><table class="ans"><thead><tr><th>영역</th><th>문항</th><th>쓰던 답</th><th></th></tr></thead><tbody>
    ${model.cols.map(c => { const v = ans[c.id] ?? ''; let m = ''; try { m = c.mark && !c.filled && v ? c.mark(ans) : ''; } catch (e) { } return `<tr><td>${esc(c.sec)}</td><td>${esc(c.label)}</td><td>${c.draw ? (draws[c.id] ? `<div data-dimg="${esc(c.id)}" style="max-width:420px"></div>` : '') : c.audio && v ? `${esc(v)} <small>(소리는 제출해야 들을 수 있어요)</small>` : esc(v)}</td><td class="${m === 'O' ? 'o' : m === 'X' ? 'x' : ''}">${m}</td></tr>`; }).join('')}
    </tbody></table></div>`;
  $$('[data-dimg]', d).forEach(el => { const c = model.cols.find(x => x.id === el.dataset.dimg); renderDrawing(el, draws[c.id], c.ratio, c.bg); });
}
function paintDetail() {
  const r = subs[sel], d = $('#detail');
  if (!r && draftSel) {   // 임시저장을 보던 학생이 제출하면 제출 답으로 넘어감
    const slot = `${draftSel.cls}-${draftSel.num}`;
    if (subs[slot]) { draftSel = draftRec = null; sel = slot; return paintDetail(); }
    return paintDraft();
  }
  if (!r) { d.hidden = true; sel = null; return; }
  d.hidden = false;
  const ans = r.answers || {}, st = stampOf({ ...r });
  const sc = model.scores({}).map(s => `${esc(s.label)} ${esc((r.scores || {})[s.key] || '-')}`).join(' · ');
  d.innerHTML = `<div class="row" style="justify-content:space-between"><h3 style="margin:0">${r.cls}반 ${r.num}번 ${esc(nameOf(r.cls, r.num, r.name))}</h3><button class="btn alt" type="button" id="closeDetail">닫기</button></div>
    <p class="hint">완성도 ${esc(r.done || '')} · ${r.count || 1}번 제출 · 처음 ${esc(timeStr(r.firstAt))} · 마지막 ${esc(timeStr(r.lastAt))}<br>${sc}</p>
    ${r.key ? `<div class="stampEd">
      <div class="row"><span class="jua" style="font-size:18px">도장</span>${STAMPS.map(s => `<button type="button" class="stp${st && st.stamp === s ? ' on' : ''}" data-stamp="${esc(s)}">${esc(s)}</button>`).join('')}</div>
      <div class="row" style="margin-top:8px"><input class="t" id="cmt" maxlength="100" placeholder="한 줄 코멘트 (학생 책장에 보여요)" value="${esc(st ? st.comment || '' : '')}" style="flex:1 1 260px"><button class="btn" type="button" id="saveStamp">도장 찍기</button>${st ? '<button class="btn alt" type="button" id="delStamp">도장 지우기</button>' : ''}</div>
    </div>` : '<p class="hint">열쇠 없이 낸 제출이라 도장을 찍을 수 없어요.</p>'}
    <div style="overflow-x:auto"><table class="ans"><thead><tr><th>영역</th><th>문항</th><th>답</th><th></th></tr></thead><tbody>
    ${model.cols.map(c => { const v = ans[c.id] ?? ''; const m = c.mark && !c.filled && v ? c.mark(ans) : ''; return `<tr><td>${esc(c.sec)}</td><td>${esc(c.label)}</td><td>${c.draw ? ((r.draws || {})[c.id] ? `<div data-dimg="${esc(c.id)}" style="max-width:420px"></div>` : '') : c.audio && v ? `<button type="button" class="aplayT" data-tplay="${esc(sel)}|${esc(c.id)}">▶ 듣기</button> ${esc(v)}` : esc(v)}</td><td class="${m === 'O' ? 'o' : m === 'X' ? 'x' : ''}">${m}</td></tr>`; }).join('')}
    </tbody></table></div>
    <p><button class="btn" type="button" id="imgOne">📥 이 학생 사진 엑셀</button> <button class="btn alt" type="button" id="delSub">이 학생 제출 지우기</button></p>`;
  $$('[data-dimg]', d).forEach(el => { const c = model.cols.find(x => x.id === el.dataset.dimg); renderDrawing(el, (r.draws || {})[c.id], c.ratio, c.bg); });
  d.dataset.pick = st ? st.stamp : STAMPS[0];
  $$('.stp', d).forEach(b => b.classList.toggle('on', b.dataset.stamp === d.dataset.pick));
}

/* ---------- 학생 열쇠 ---------- */
function paintRoster() {
  const cls = +$('#kCls').value || 1, ros = roster[cls] || {};
  const nums = Object.keys(ros).map(Number).sort((a, b) => a - b);
  if (!$('#kNames').dataset.touched) $('#kNames').value = nums.map(n => `${n} ${nameOf(cls, n, '')}`.trim()).join('\n');
  $('#kTable').innerHTML = nums.length ? `<table class="ans"><thead><tr><th>번호</th><th>이름</th><th>책장 열쇠</th><th></th></tr></thead><tbody>${nums.map(n => `<tr><td>${n}</td><td>${esc(nameOf(cls, n, ''))}${pseudo ? ' <span class="hint">(이 기기에만)</span>' : ''}</td><td><code>${esc(showKey(ros[n].key))}</code></td><td style="white-space:nowrap"><button class="btn alt sm" type="button" data-kqr="${n}">QR</button> <button class="btn alt sm" type="button" data-reissue="${n}">재발급</button></td></tr>`).join('')}</tbody></table>`
    : '<p class="hint">아직 열쇠가 없어요. 위에 명단을 쓰고 "열쇠 만들기"를 눌러 주세요.</p>';
  $('#kPrint').disabled = !nums.length;
  paintGroups();
}

function parseNames(text) {
  const out = []; let i = 0;
  text.split('\n').map(l => l.trim()).filter(Boolean).forEach(l => {
    const m = l.match(/^(\d{1,2})[\s.,)번]*(.*)$/);
    if (m) { i = +m[1]; out.push({ num: i, name: m[2].trim() }); } else { i++; out.push({ num: i, name: l }); }
  });
  return out.filter(x => x.num >= 1 && x.num <= 40);
}

async function makeKeys() {
  const cls = +$('#kCls').value;
  if (!(cls >= 1 && cls <= 20)) return toast('반을 숫자로 써 주세요.');
  const list = parseNames($('#kNames').value);
  if (!list.length) return toast('명단을 한 줄에 한 명씩 써 주세요.');
  const ros = roster[cls] || {}, up = {};
  let fresh = 0;
  const local = {};
  list.forEach(({ num, name }) => {
    const key = (ros[num] && ros[num].key) || (fresh++, newKey());
    name = name.slice(0, 20); local[num] = name;
    // 가명 모드: 서버에는 반·번호·열쇠만, 이름은 이 기기에만
    up[`roster/${cls}/${num}`] = pseudo ? { key } : { name, key };
    up[`keys/${key}`] = { slot: `${cls}-${num}`, cls, num, name: pseudo ? '' : name };
  });
  saveLocalNames(cls, local);
  try { await fb.D.update(fb.D.ref(fb.db), up); $('#kNames').dataset.touched = ''; toast(`${list.length}명 저장 (새 열쇠 ${fresh}개)`); }
  catch (e) { toast('저장하지 못했어요: ' + e.message); }
}

async function reissue(num) {
  const cls = +$('#kCls').value, r = (roster[cls] || {})[num]; if (!r) return;
  const nm = nameOf(cls, num, '');
  if (!(await ask(`${cls}반 ${num}번 ${nm}의 열쇠를 새로 만들까요?\n예전 카드는 더 이상 못 써요. 책장에 꽂힌 책과 도장은 새 열쇠로 옮겨져요.`, '새로 만들기'))) return;
  const D = fb.D, old = r.key, nk = newKey();
  try {
    const [sh, stp, all, dr] = await Promise.all([D.get(D.ref(fb.db, `shelves/${old}`)), D.get(D.ref(fb.db, `stamps/${old}`)), D.get(D.ref(fb.db, 'subs')), D.get(D.ref(fb.db, `drafts/${old}`))]);
    const up = {
      [`keys/${old}`]: null, [`keys/${nk}`]: { slot: `${cls}-${num}`, cls, num, name: pseudo ? '' : nm },
      [`roster/${cls}/${num}`]: pseudo ? { key: nk } : { name: nm, key: nk },
      [`shelves/${old}`]: null, [`stamps/${old}`]: null, [`drafts/${old}`]: null
    };
    if (dr.val()) up[`drafts/${nk}`] = dr.val();
    if (sh.val()) up[`shelves/${nk}`] = sh.val();
    if (stp.val()) up[`stamps/${nk}`] = stp.val();
    Object.entries(all.val() || {}).forEach(([sid, slots]) => { const s = slots[`${cls}-${num}`]; if (s && s.key === old) up[`subs/${sid}/${cls}-${num}/key`] = nk; });
    await D.update(D.ref(fb.db), up);
    toast('새 열쇠를 만들었어요. 카드를 다시 뽑아 주세요.');
  } catch (e) { toast('바꾸지 못했어요: ' + e.message); }
}

function qrSvg(text) {
  if (typeof qrcode === 'undefined') return `<p>${esc(text)}</p>`;
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  return q.createSvgTag({ cellSize: 6, margin: 1, scalable: true });
}
function bigQR(title, text, note) {
  const w = document.createElement('div'); w.className = 'qrwrap';
  w.innerHTML = `<div><h2>${esc(title)}</h2><div id="qrBox">${qrSvg(text)}</div><p style="font-size:20px">${esc(note)}</p></div>`;
  w.onclick = () => w.remove();
  document.body.append(w);
}
function printCards() {
  const cls = +$('#kCls').value, ros = roster[cls] || {};
  const nums = Object.keys(ros).map(Number).sort((a, b) => a - b);
  $('#printArea').innerHTML = nums.map(n => `<div class="kcard"><div class="kq">${qrSvg(shelfUrl(ros[n].key))}</div><div class="kt"><small>학습지 저장소</small><b>${esc(nameOf(cls, n, n + '번'))}</b><span>${cls}반 ${n}번</span><span class="kk">${esc(showKey(ros[n].key))}</span><small>아이패드 카메라로 QR을 찍으면<br>내 책장이 열려요</small></div></div>`).join('');
  document.body.classList.add('pk');
  window.print();
}

/* ---------- 설정: 보안 규칙 ---------- */
let rulesText = '';
const hashStr = t => { let h = 5381; for (let i = 0; i < t.length; i++) h = (h * 33 ^ t.charCodeAt(i)) >>> 0; return h.toString(36); };
async function loadRules() {
  try { rulesText = await (await fetch('database.rules.json', { cache: 'no-cache' })).text(); } catch (e) { rulesText = ''; }
  $('#rText').value = rulesText;
  $('#rInfo').textContent = rulesText ? `규칙 ${rulesText.split('\n').length}줄 준비됨` : '규칙 파일을 못 불러왔어요';
  return rulesText;
}
/* 규칙이 게시됐는지 서버에 직접 물어본다(2026-12-16). 예전엔 [④ 게시했어요]를 누른 기기에만 기억해서
   다른 기기·다른 브라우저에서는 게시했는데도 알림이 다시 떴다. database.rules.json 의 _rv/{RULES_VER} 는
   그 판 규칙이 게시돼 있을 때만 읽힌다 → 읽히면 최신, 거절되면 옛 규칙. 규칙을 바꾸면 둘을 같이 올린다. */
const RULES_VER = 'r20261222a';
async function rulesLive() {
  if (!fb || !fb.D) return null;
  try { await fb.D.get(fb.D.ref(fb.db, '_rv/' + RULES_VER)); return true; } catch (e) { return /permission/i.test(String(e && (e.code || e.message))) ? false : null; }
}
async function checkRules() {
  const t = rulesText || await loadRules();
  const live = await rulesLive();
  // 서버에 못 물어볼 때(연결 안 됨)만 예전처럼 이 기기 기억으로
  $('#rulesBanner').hidden = !t || (live === null ? readLS('ws:t:rules') === hashStr(t) : live);
  const st = $('#rState'); if (st) st.textContent = live === true ? '✅ 최신 규칙이 게시돼 있어요.' : live === false ? '⚠️ 아직 옛 규칙이에요. 아래 순서대로 게시해 주세요.' : '';
}
/* ---------- 자동 잠금: 정해진 시간 동안 손대지 않으면 로그아웃 ---------- */
function armIdle() {
  clearTimeout(idleT);
  const min = +(readLS('ws:t:idle') ?? 30);
  if (!fb || !isTeacher(user) || !min) return;
  idleT = setTimeout(async () => { doorMsg = `${min}분 동안 쓰지 않아서 잠갔어요.`; await fb.A.signOut(fb.auth); }, min * 60000);
}

/* ---------- 가명 모드 켜기/끄기 ---------- */
async function togglePseudo(on) {
  const D = fb.D;
  const msg = on ? '가명 모드를 켤까요?\n서버에 있는 학생 이름을 모두 지우고 반·번호만 남겨요. 이름은 이 기기에만 저장돼요.\n(이미 낸 제출의 이름도 \'3번\'처럼 바뀌어요)'
    : '가명 모드를 끌까요?\n이 기기에 있는 이름을 서버에 다시 저장해요.';
  if (!(await ask(msg, on ? '켜기' : '끄기'))) { $('#pseudo').checked = pseudo; return; }
  try {
    const up = { 'config/pseudo': on };
    Object.entries(roster).forEach(([cls, nums]) => {
      const local = {};
      Object.entries(nums || {}).forEach(([num, r]) => {
        const nm = nameOf(cls, num, ''); if (nm) local[num] = nm;
        if (!r.key) return;
        up[`roster/${cls}/${num}/name`] = on ? null : (nm || null);
        up[`keys/${r.key}/name`] = on ? '' : (nm || '');
      });
      saveLocalNames(cls, local);
    });
    if (on) {
      const all = (await D.get(D.ref(fb.db, 'subs'))).val() || {};
      Object.entries(all).forEach(([sid, slots]) => Object.entries(slots || {}).forEach(([slot, r]) => { up[`subs/${sid}/${slot}/name`] = `${r.num}번`; }));
    }
    await D.update(D.ref(fb.db), up);
    toast(on ? '가명 모드를 켰어요. 서버에서 이름을 지웠어요.' : '가명 모드를 껐어요.');
  } catch (e) { $('#pseudo').checked = pseudo; toast('바꾸지 못했어요: ' + e.message); }
}

function consoleLinks() {
  const pid = CONFIG.firebase.projectId, inst = (CONFIG.firebase.databaseURL || '').replace(/^https:\/\//, '').split('.')[0];
  const base = `https://console.firebase.google.com/project/${pid}`;
  $('#rOpen').href = `${base}/database/${inst}/rules`;
  $('#aData').href = `${base}/database/${inst}/data`;
  $('#aMethods').href = `${base}/authentication/providers`;
  $('#aDomains').href = `${base}/authentication/settings`;
  $('#aKeys').href = `https://console.cloud.google.com/apis/credentials?project=${pid}`;
  $('#aAppCheck').href = `${base}/appcheck`;
  $('#tEmail').textContent = CONFIG.teacherEmail || '선생님 계정';
  const site = new URL('./', location.href).origin;
  $('#refs').textContent = [`${site}/*`, `https://${CONFIG.firebase.authDomain}/*`].join('\n');
}

/* ---------- 이벤트 ---------- */
function bind() {
  $('#tabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) showTab(b.dataset.tab); };
  $('#rulesBanner').onclick = e => { if (e.target.closest('[data-tab-go]')) showTab('setup'); };
  consoleLinks();
  $('#idleMin').value = String(readLS('ws:t:idle') ?? 30);
  $('#idleMin').onchange = () => { writeLS('ws:t:idle', +$('#idleMin').value); armIdle(); toast(+$('#idleMin').value ? `${$('#idleMin').value}분 동안 손대지 않으면 잠가요.` : '자동 잠금을 껐어요.'); };
  ['pointerdown', 'keydown'].forEach(ev => document.addEventListener(ev, armIdle, { passive: true }));
  $('#pseudo').onchange = () => togglePseudo($('#pseudo').checked);
  $('#refCopy').onclick = () => navigator.clipboard.writeText($('#refs').textContent).then(() => toast('주소를 복사했어요. 한 줄씩 붙여 넣어요.')).catch(() => toast('주소를 길게 눌러 복사해 주세요.'));
  // 복사는 누르는 순간 바로 해야 아이패드 사파리가 허락함 → 규칙은 미리 불러 둠
  $('#rCopy').onclick = () => {
    if (!rulesText) { loadRules(); return toast('규칙을 불러오는 중이에요. 한 번 더 눌러 주세요.'); }
    navigator.clipboard.writeText(rulesText).then(() => toast('규칙을 복사했어요. ②번으로 가서 붙여 넣어요.'))
      .catch(() => { const d = $('#rText').closest('details'); d.open = true; $('#rText').focus(); $('#rText').select(); toast('자동 복사가 안 돼요. 아래 칸을 길게 눌러 복사해 주세요.'); });
  };
  $('#rDone').onclick = async () => {
    if (!rulesText) return;
    const live = await rulesLive();
    if (live === false) { toast('아직 옛 규칙으로 보여요. 붙여 넣은 뒤 [게시]를 눌렀는지 확인해 주세요. (게시 뒤 몇 초 걸릴 수 있어요)'); return checkRules(); }
    writeLS('ws:t:rules', hashStr(rulesText)); $('#rulesBanner').hidden = true;
    toast(live ? '확인했어요! 최신 규칙이 게시돼 있어요. 다른 기기에서도 알림이 안 떠요.' : '좋아요! 규칙 알림을 껐어요.'); checkRules();
  };
  $('#login').onclick = () => { if (fb) googleLogin(); };

  $('#logout').onclick = async () => { if (!fb) return; if (!(await ask('로그아웃할까요?', '로그아웃'))) return; await fb.A.signOut(fb.auth); toast('로그아웃했어요.'); };
  $('#cls').onchange = () => { writeLS('ws:t:cls', $('#cls').value); sel = null; draftSel = draftRec = null; $('#detail').hidden = true; paintBoard(); };
  $('#size').oninput = () => { writeLS('ws:t:size', $('#size').value); paintBoard(); };
  $('#toggle').onclick = async () => {
    const shut = !closed;   // 누르기 전에 정해 둠 (저장 사이 closed 가 먼저 바뀜)
    try { await fb.D.set(fb.D.ref(fb.db, `state/${sheet.id}/closed`), shut); toast(shut ? '제출을 닫았어요.' : '제출을 열었어요.'); }
    catch (e) { toast('바꾸지 못했어요: ' + e.message); }
  };
  $('#copy').onclick = async () => { try { await navigator.clipboard.writeText($('#url').textContent); toast('주소를 복사했어요.'); } catch (e) { toast('복사하지 못했어요. 주소를 길게 눌러 복사해 주세요.'); } };
  $('#qr').onclick = () => bigQR(sheet.title, $('#url').textContent, '아이패드 카메라로 찍어서 들어와요 · 화면을 누르면 닫혀요');
  $('#board').onclick = e => {
    const m = e.target.closest('[data-qr]');
    if (m) { const cls = +$('#cls').value, r = (roster[cls] || {})[m.dataset.qr]; if (r && r.key) bigQR(`${nameOf(cls, m.dataset.qr, '')}의 책장 열쇠`, shelfUrl(r.key), `${showKey(r.key)} · 카메라로 찍으면 바로 들어가요 · 화면을 누르면 닫혀요`); return; }
    const dr = e.target.closest('[data-draft]');
    if (dr) { openDraft(+$('#cls').value, +dr.dataset.draft); return; }
    const t = e.target.closest('[data-slot]'); if (!t) return; draftSel = draftRec = null; sel = t.dataset.slot; paintBoard(); paintDetail(); $('#detail').scrollIntoView({ behavior: 'smooth' }); };
  $('#detail').onclick = async e => {
    const d = $('#detail'), r = subs[sel];
    if (e.target.closest('#closeDetail')) { sel = null; draftSel = draftRec = null; d.hidden = true; paintBoard(); return; }
    if (e.target.closest('#draftReload') && draftSel) { openDraft(draftSel.cls, draftSel.num); return; }
    if (e.target.closest('#draftQr') && draftSel) { bigQR(`${nameOf(draftSel.cls, draftSel.num, '')}의 책장 열쇠`, shelfUrl(draftSel.key), `${showKey(draftSel.key)} · 카메라로 찍으면 바로 들어가요 · 화면을 누르면 닫혀요`); return; }
    const sp = e.target.closest('[data-stamp]');
    if (sp) { d.dataset.pick = sp.dataset.stamp; $$('.stp', d).forEach(b => b.classList.toggle('on', b === sp)); return; }
    if (e.target.closest('#saveStamp') && r && r.key) {
      try { await fb.D.set(fb.D.ref(fb.db, `stamps/${r.key}/${sheet.id}`), { stamp: d.dataset.pick || STAMPS[0], comment: $('#cmt').value.trim().slice(0, 100), at: fb.D.serverTimestamp() }); toast('도장을 찍었어요. 학생 책장에 바로 보여요.'); }
      catch (x) { toast('도장을 찍지 못했어요: ' + x.message); }
      return;
    }
    if (e.target.closest('#delStamp') && r && r.key) { try { await fb.D.remove(fb.D.ref(fb.db, `stamps/${r.key}/${sheet.id}`)); toast('도장을 지웠어요.'); } catch (x) { toast(x.message); } return; }
    if (e.target.closest('#imgOne') && r) {
      const b = e.target.closest('#imgOne'); b.disabled = true; b.textContent = '사진 만드는 중…';
      try { const { name, bytes } = await imageFile({ ...r, slot: sel }, t => { b.textContent = t; }); if (saveBytes(bytes, name)) toast('사진 엑셀을 받았어요.'); }
      catch (x) { console.warn(x); toast('만들지 못했어요: ' + (x.message || x)); }
      b.disabled = false; b.textContent = '📥 이 학생 사진 엑셀'; return;
    }
    if (e.target.closest('#delSub') && r) {
      if (!(await ask(`${r.cls}반 ${r.num}번 ${r.name}의 제출을 지울까요?\n학생 '내 책장'에서도 이 책이 빠져요. 학생 기기에 쓴 답은 남아 있어서 다시 낼 수 있어요.`, '지우기'))) return;
      const up = { [`subs/${sheet.id}/${sel}`]: null, [`live/${sheet.id}/${sel}`]: null, [`audio/${sheet.id}/${sel}`]: null };
      if (r.key) { up[`shelves/${r.key}/${sheet.id}`] = null; up[`stamps/${r.key}/${sheet.id}`] = null; }
      try { await fb.D.update(fb.D.ref(fb.db), up); sel = null; toast('지웠어요.'); } catch (x) { toast('지우지 못했어요: ' + x.message); }
    }
  };
  $('#xlsxCls').onclick = () => exportRecs(recs().filter(r => +r.cls === +$('#cls').value), `${$('#cls').value}반`);
  $('#xlsxAll').onclick = () => exportRecs(recs(), '전체');
  $('#gallery').onclick = showGallery;
  $('#audios').onclick = showAudios;
  $('#imgMany').onclick = showImgPicker;
  $('#kBundle').onclick = teacherBundle;
  $('#blankBundle').onclick = blankBundle;
  $('#wipeAudio').onclick = async () => {
    if (!(await ask(`「${sheet.title}」 녹음을 모든 반 모두 지울까요?\n글로 쓴 답과 제출 기록은 그대로 남아요. 되돌릴 수 없어요.${sheet.recMode ? '\n학생 아이패드에 남은 원본도 지워져요 (닫혀 있는 기기는 다음에 이 학습지를 열 때).' : ''}`, '녹음 지우기'))) return;
    stopPlay(); audioCache.clear();
    try { await wipeRecordings(fb, sheet.id, !!sheet.recMode); toast('서버의 녹음을 모두 지웠어요. 남은 것이 없는지도 확인했어요.'); } catch (x) { toast('지우지 못했어요: ' + x.message); }
  };
  // 녹음 ▶ 듣기 (상세 보기·녹음 모아 듣기 공용). 누를 때 그 녹음 하나만 내려받음
  document.addEventListener('click', e => { const b = e.target.closest('[data-tplay]'); if (b) playStudent(b); });
  $('#wipe').onclick = async () => {
    const list = recs(); if (!list.length) return toast('지울 제출이 없어요.');
    if (!(await ask(`「${sheet.title}」 제출 ${list.length}개를 현황판에서 모두 지울까요?\n먼저 엑셀로 받아 두는 걸 권해요.`, '다음'))) return;
    const alsoShelf = await ask("학생들 '내 책장'에 꽂힌 이 학습지도 같이 지울까요?\n남겨 두면 학생은 계속 자기 책장에서 볼 수 있어요.", '책장도 지우기', '책장은 남기기');
    if (!(await ask('정말 지울까요? 되돌릴 수 없어요.', '모두 지우기'))) return;
    const up = { [`subs/${sheet.id}`]: null, [`live/${sheet.id}`]: null, [`audio/${sheet.id}`]: null };
    if (alsoShelf) list.filter(r => r.key).forEach(r => { up[`shelves/${r.key}/${sheet.id}`] = null; up[`stamps/${r.key}/${sheet.id}`] = null; });
    try { const dr = await fb.D.get(fb.D.ref(fb.db, 'drafts')); Object.entries(dr.val() || {}).forEach(([k, v]) => { if (v && v[sheet.id]) up[`drafts/${k}/${sheet.id}`] = null; }); } catch (x) { }
    try { await fb.D.update(fb.D.ref(fb.db), up); fb.D.remove(fb.D.ref(fb.db, `gaudio/${sheet.id}`)).catch(() => { }); toast('지웠어요.'); } catch (x) { toast('지우지 못했어요: ' + x.message); }
  };
  let merged = [];
  $('#files').onchange = async e => {
    if (!sheet) return;
    const { recs: r, bad } = await readStudentFiles(e.target.files, sheet.id);
    merged = r;
    $('#mergeMsg').textContent = `${r.length}명 파일을 읽었어요.` + (bad.length ? ` 빠진 파일: ${bad.join(', ')}` : '');
    $('#merge').disabled = !r.length;
  };
  $('#merge').onclick = () => exportRecs(merged, `파일${merged.length}명`);
  // 열쇠
  $('#kCls').oninput = () => { $('#kNames').dataset.touched = ''; paintRoster(); };
  $('#kNames').oninput = () => { $('#kNames').dataset.touched = '1'; };
  $('#kMake').onclick = makeKeys; bindGroups();
  // 📋 체크보드 명단 가져오기(engine/hub-roster.js): 명단 칸에 채우기만 — 확인하고 [열쇠 만들기]를 눌러야 저장된다
  $('#kHub').onclick = async () => {
    if (!window.HubRoster) return toast('명단 가져오기 도구를 불러오지 못했어요. 새로 고쳐 주세요.');
    const b = $('#kHub'); b.disabled = true;
    try {
      const r = await window.HubRoster.fetch({ key: 'ws:t:hub', mine: true });
      if (!r.list.length) toast('체크보드에 명단이 아직 없어요.');
      else { $('#kNames').value = r.list.map(x => `${x.no} ${x.name}`).join('\n'); $('#kNames').dataset.touched = '1'; toast(`체크보드${r.className ? ` "${r.className}"` : ''} 명단 ${r.list.length}명을 채웠어요. 반을 확인하고 [열쇠 만들기]를 눌러 주세요.`); }
    } catch (e) { const m = window.HubRoster.why(e); if (m) toast(m); }
    b.disabled = false;
  };
  $('#kPrint').onclick = printCards;
  $('#kTable').onclick = e => {
    const q = e.target.closest('[data-kqr]'), re = e.target.closest('[data-reissue]');
    const cls = +$('#kCls').value;
    if (q) { const r = roster[cls][q.dataset.kqr]; bigQR(`${nameOf(cls, q.dataset.kqr, '')}의 책장 열쇠`, shelfUrl(r.key), `${showKey(r.key)} · 카메라로 찍으면 내 책장이 열려요 · 화면을 누르면 닫혀요`); }
    if (re) reissue(+re.dataset.reissue);
  };
}

/* ---------- 학생별 사진 엑셀 ---------- */
// 제출된 답으로 학습지를 다시 그려 사진으로 넣은 학생 파일 (서버에 새로 저장하는 것 없음)
async function imageFile(r, onStep) {
  const who = { cls: r.cls, num: r.num, name: nameOf(r.cls, r.num, r.name) };
  const wb = studentWorkbookFromSub(sheet, model, { ...r, ...who });
  const sc = model.scores({}).map(d => { const [g, m] = String((r.scores || {})[d.key] || '0/0').split('/').map(Number); return { ...d, got: g || 0, max: m || 0 }; });
  let imgs;
  if (model.app) {
    // 🖼️ 웹앱 학습지(2026-12-18): 학생 화면 그대로 찍는다 — 앱 상태는 서버 임시저장(drafts)에 있는 것(제출 뒤에도 남아 있음)
    let st = null;
    if (r.key) { try { const v = (await fb.D.get(fb.D.ref(fb.db, `drafts/${r.key}/${sheet.id}`))).val(); const A = v && v.A ? (typeof v.A === 'string' ? JSON.parse(v.A) : v.A) : null; st = A && A._app || null; } catch (e) { console.warn('draft', e); } }
    if (!st) throw new Error('이 학생의 앱 상태(임시저장)가 없어서 화면을 다시 그릴 수 없어요');
    imgs = await snapApp(sheet, st, who, onStep);
  } else imgs = await snapSheet(sheet, model, { ans: r.answers || {}, draws: r.draws || {}, who, done: r.done, scores: sc });
  return { name: studentFileName(sheet, who), bytes: await imageWorkbookBytes(wb, `${sheet.title} · ${who.cls}반 ${who.num}번 ${who.name}`, imgs, sheetVideos(sheet)) };
}
function showImgPicker() {
  const cls = +$('#cls').value, list = recs().filter(r => +r.cls === cls).sort((a, b) => a.num - b.num);
  if (!list.length) return toast('이 반에는 아직 제출이 없어요.');
  const g = document.createElement('div'); g.className = 'gal';
  g.innerHTML = `<div class="galbar"><b>${esc(sheet.title)} · ${cls}반 학생별 사진 엑셀</b><span><button class="btn alt" type="button" data-g="close">닫기</button></span></div>
    <p class="hint">고른 학생마다 엑셀 파일을 하나씩 만들어 zip 하나로 받아요. 파일 앱에서 zip을 누르면 풀려요. (한 명 1~2MB)</p>
    <p><label style="font-weight:700"><input type="checkbox" id="pkAll" checked> 전체 선택</label></p>
    <div class="row" style="flex-wrap:wrap;gap:8px">${list.map(r => `<label class="pill open" style="background:var(--tint);color:var(--ink);font-family:inherit;font-size:16px"><input type="checkbox" data-pk="${esc(r.slot)}" checked> ${r.num}번 ${esc(nameOf(r.cls, r.num, r.name))}</label>`).join('')}</div>
    <p style="margin-top:14px"><button class="btn hot" type="button" id="pkGo">📦 고른 학생 받기</button> <span class="hint" id="pkMsg"></span></p>`;
  document.body.append(g);
  const boxes = () => $$('[data-pk]', g);
  $('#pkAll', g).onchange = e => boxes().forEach(b => b.checked = e.target.checked);
  let busy = false;
  g.onclick = async e => {
    const b = e.target.closest('[data-g]'); if (b && b.dataset.g === 'close' && !busy) { g.remove(); return; }
    if (!e.target.closest('#pkGo') || busy) return;
    const pick = boxes().filter(x => x.checked).map(x => subs[x.dataset.pk] && { ...subs[x.dataset.pk], slot: x.dataset.pk }).filter(Boolean);
    if (!pick.length) return toast('학생을 골라 주세요.');
    busy = true; const go = $('#pkGo', g); go.disabled = true;
    const out = [], bad = [];
    for (let i = 0; i < pick.length; i++) {
      $('#pkMsg', g).textContent = `${i + 1}/${pick.length}명 만드는 중…`;
      try { const f = await imageFile(pick[i], t => { $('#pkMsg', g).textContent = `${i + 1}/${pick.length}명 · ${t}`; }); out.push([f.name, f.bytes]); } catch (x) { console.warn(x); bad.push(`${pick[i].num}번`); }
    }
    try {
      if (out.length === 1) saveBytes(out[0][1], out[0][0]);
      else if (out.length) saveBytes(zipFiles(out), `${sheet.lesson}_${sheet.title}_${cls}반_학생별_${out.length}명.zip`.replace(/[\\/:*?"<>|]/g, ''), 'application/zip');
      $('#pkMsg', g).textContent = `${out.length}명 받았어요.` + (bad.length ? ` 못 만든 학생: ${bad.join(', ')}` : '');
    } catch (x) { $('#pkMsg', g).textContent = '받지 못했어요: ' + (x.message || x); }
    busy = false; go.disabled = false;
  };
}

/* ---------- 녹음 듣기 ---------- */
const audioCache = new Map();
let playingBtn = null;
function resetBtn() { if (playingBtn) { playingBtn.textContent = '▶ 듣기'; playingBtn.classList.remove('on'); playingBtn = null; } }
async function playStudent(btn) {
  if (playingBtn === btn) { stopPlay(); return; }
  stopPlay();
  const [slot, id] = btn.dataset.tplay.split('|'), r = subs[slot];
  const ck = `${sheet.id}|${slot}|${id}|${r && r.lastAt}`;
  btn.textContent = '불러오는 중…';
  try {
    let src = audioCache.get(ck);
    if (!src) { src = (await fb.D.get(fb.D.ref(fb.db, `audio/${sheet.id}/${slot}/items/${id}`))).val(); if (src) audioCache.set(ck, src); }
    if (!src) { btn.textContent = '▶ 듣기'; return toast('녹음 파일이 없어요. (지웠거나 학생 기기에서 보내지 못한 녹음)'); }
    playingBtn = btn; btn.classList.add('on');
    await playSrc(src, resetBtn);
    btn.textContent = '■ 멈추기';
  } catch (e) { resetBtn(); btn.textContent = '▶ 듣기'; toast('재생하지 못했어요: ' + (e.message || e)); }
}
function showAudios() {
  const acols = model.cols.filter(c => c.audio);
  const cls = +$('#cls').value, list = recs().filter(r => +r.cls === cls).sort((a, b) => a.num - b.num);
  const g = document.createElement('div'); g.className = 'gal';
  g.innerHTML = `<div class="galbar"><b>${esc(sheet.title)} · ${cls}반 녹음 모아 듣기</b><span><button class="btn alt" type="button" data-g="close">닫기</button></span></div>
    <p class="hint">▶를 누른 녹음만 내려받아요.</p>
    ${acols.map(c => `<h3 class="galq">${esc(c.label)}</h3><table class="ans"><tbody>${list.filter(r => (r.answers || {})[c.id]).map(r => `<tr><td>${r.num}번 ${esc(nameOf(r.cls, r.num, r.name))}</td><td><button type="button" class="aplayT" data-tplay="${esc(r.slot)}|${esc(c.id)}">▶ 듣기</button> ${esc(r.answers[c.id])}</td></tr>`).join('') || '<tr><td class="hint">아직 녹음을 낸 학생이 없어요.</td></tr>'}</tbody></table>`).join('')}`;
  document.body.append(g);
  g.onclick = e => { const b = e.target.closest('[data-g]'); if (b && b.dataset.g === 'close') { stopPlay(); g.remove(); } };
}

/* ---------- 그림 모아 보기 ---------- */
function showGallery() {
  const dcols = model.cols.filter(c => c.draw);
  const cls = +$('#cls').value, list = recs().filter(r => +r.cls === cls).sort((a, b) => a.num - b.num);
  const g = document.createElement('div'); g.className = 'gal';
  g.innerHTML = `<div class="galbar"><b>${esc(sheet.title)} · ${cls}반 그림 모아 보기</b><span><button class="btn" type="button" data-g="print">인쇄 · PDF로 저장</button> <button class="btn alt" type="button" data-g="close">닫기</button></span></div>
    ${dcols.map(c => `<h3 class="galq">${esc(c.label)}</h3><div class="galgrid">${list.filter(r => (r.draws || {})[c.id]).map(r => `<figure><div data-g-img="${esc(r.slot)}|${esc(c.id)}"></div><figcaption>${r.num}번 ${esc(nameOf(r.cls, r.num, r.name))}</figcaption></figure>`).join('') || '<p class="hint">아직 그림을 낸 학생이 없어요.</p>'}</div>`).join('')}`;
  document.body.append(g);
  $$('[data-g-img]', g).forEach(el => { const [slot, id] = el.dataset.gImg.split('|'), c = dcols.find(x => x.id === id); renderDrawing(el, (subs[slot].draws || {})[id], c.ratio, c.bg); });
  g.onclick = e => {
    const b = e.target.closest('[data-g]'); if (!b) return;
    if (b.dataset.g === 'close') g.remove();
    if (b.dataset.g === 'print') { document.body.classList.add('pg'); window.print(); }
  };
}
addEventListener('afterprint', () => document.body.classList.remove('pg', 'pk'));

function exportRecs(list, tag) {
  if (!list.length) return toast('받을 제출이 없어요.');
  const defs = model.scores({}).map(s => ({ key: s.key, label: s.label }));
  const wb = classWorkbook(sheet, model, list.map(r => ({ ...r, name: nameOf(r.cls, r.num, r.name) })), defs);
  if (saveWB(wb, `${sheet.lesson}_${sheet.title}_${tag}.xlsx`.replace(/[\\/:*?"<>|]/g, ''))) toast('엑셀 파일을 받았어요.');
}

/* ---------- 📚 학생별 학습지 묶어 받기 (2026-12-19, bundle.js) ----------
   고른 학생의 차시마다: 서버 임시저장(drafts/{열쇠}/{id}) → 없으면 제출 기록(subs/{id}/{반-번호}) → 없으면 빈 학습지 */
// 📄 빈 학습지·정답지를 넘버스(엑셀)로 (2026-12-21) — 그림으로 넣고, 시트 나누기·놓는 방향·답 쓰는 칸·빈/정답을 골라서
function blankBundle() {
  openBundle({ title: '빈 학습지·정답지를 넘버스(엑셀)로 · 학생이 넘버스에서 바로 쓸 수 있게', blank: true, who: { cls: 0, num: 0, name: '' }, pick: sheet ? [sheet.id] : [], load: async () => null });
}
function teacherBundle() {
  const students = [];
  Object.keys(roster).map(Number).sort((a, b) => a - b).forEach(cls => Object.keys(roster[cls] || {}).map(Number).sort((a, b) => a - b).forEach(num => {
    const r = roster[cls][num] || {}; students.push({ cls, num, name: nameOf(cls, num, r.name || `${num}번`), key: r.key || '' });
  }));
  if (!students.length) return toast('먼저 열쇠를 만들어 명단을 올려 주세요.');
  const D = fb.D, one = async p => { try { return (await D.get(D.ref(fb.db, p))).val(); } catch (e) { return null; } };
  const parseA = v => { try { return v && v.A ? (typeof v.A === 'string' ? JSON.parse(v.A) : v.A) : null; } catch (e) { return null; } };
  openBundle({
    title: '학생을 고르고 과목·단원·차시를 골라 엑셀 하나로',
    students,
    status: async (w, list) => {
      const st = {}, dr = w.key ? (await one(`drafts/${w.key}`)) || {} : {};
      Object.keys(dr).forEach(id => { st[id] = 'wip'; });
      await Promise.all(list.map(async s => { if (await one(`subs/${s.id}/${w.cls}-${w.num}`)) st[s.id] = 'done'; }));
      return st;
    },
    load: async (w, id) => {
      const A = w.key ? parseA(await one(`drafts/${w.key}/${id}`)) : null;
      if (A) return { A };
      const sub = await one(`subs/${id}/${w.cls}-${w.num}`);
      return sub ? { sub } : null;
    }
  });
}

// 📘 교사용 링크: 학습지 json 의 teacherUrl. 수업 PPT 슬라이드가 든 교사용은 공개 저장소에 못 올리므로(절대 규칙 3) 선생님 계정에만 열리는 claude.ai 비공개 페이지로 둔다. claude.ai 주소만 받음
function guideUrl(sh) { const u = String((sh && sh.teacherUrl) || ''); return /^https:\/\/claude\.ai\/[\w\/-]+$/.test(u) ? u : ''; }
