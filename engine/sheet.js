// 학생용 학습지 화면
// 상태 흐름: 불러오기 → 입장(서버 모드: 책장 열쇠 / 파일 모드: 반·번호·이름) → 작성(탭) → 제출(subs + 내 책장 shelves) → 완료(내 기기에 저장)
import { $, $$, esc, toast, ask, loadSheet, applyTheme, draftKey, readLS, writeLS, removeLS, cleanupDrafts, firebase, anonUser, authReady, isTeacher, hasFirebase, timeStr } from './common.js';
import { getMe, setMe, clearMe, lookupKey, normKey, validKey, showKey, isShared } from './keys.js';
import { buildModel, boxHTML, sheetVideos, answerKey } from './blocks.js';
import { hasDrawing } from './draw.js';
import { setAudioScope, collectAudio, stopRecording, stopPlay, isRecording, hasAudio, MAX_CHARS, wipeClips } from './audio.js';
import { showDoor, closeDoor } from './door.js';
import { studentWorkbook, studentFileName, saveWB, imageWorkbookBytes, saveBytes } from './export.js';
import { snapSheet } from './snap.js';
import { snapApp } from './appsnap.js';
import { startGroup } from './group.js';
import { goPage, pageOf } from './follow.js';

const params = new URLSearchParams(location.search);
const sheetId = params.get('id');
// 정답 채운 화면(answers=1)은 수업 모드(선생님 로그인해야 열림) 액자 안에서만. 주소를 그냥 열면 정답 없는 미리보기 (2026-12-23 '애들한테 정답이 보였어요')
const ansMode = params.get('answers') === '1' && (() => { try { return parent !== window && /\/class\.html$/.test(parent.location.pathname); } catch (e) { return false; } })();
const TEACHER = { cls: 0, num: 0, name: '선생님', preview: true };
let sheet, model, who = null, A = {}, dKey = null, submittedAt = null, stamp = null;
let pendingMe = null;
let G = null;   // 👥 모둠 학습지 연결 (engine/group.js)
let recS = null;   // 🎤 녹음 보관 방식 { share, wipe } (engine/rec.js, json recMode)
let GA = {}, gLast = null;   // 웹앱 모둠: 함께 쓰는 칸 값 · 앱에 마지막으로 보낸 모둠 상태
let follow = null, followAt = 0, attnV = null;   // 📢 선생님 따라오기 (수업 모드 → state/{학습지}/follow = {on, p, at})
let fb = null, closed = false, remote = null, cur = null, exOpen = false;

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
  sheet.tabs = sheet.tabs || [];
  applyTheme(sheet.theme, sheet.subject);
  document.title = `${sheet.title} · 웹학습지`;
  $('#unit').textContent = `${sheet.subject} ${sheet.grade}-${sheet.semester} · ${sheet.unit} · ${sheet.lesson}${sheet.pages ? ` (${sheet.pages})` : ''}`;
  $('#title').textContent = sheet.title;
  $('#sub').textContent = sheet.goal || '';
  model = buildModel(sheet);
  bindOnce();
  // 선생님 미리보기: ?preview=1 이거나, 이 기기에 선생님이 로그인돼 있으면 (아래 firebase 확인 후)
  const me = hasFirebase ? getMe() : null;
  if (params.get('preview') === '1') enterAs(TEACHER);
  else if (me) {   // 서버 임시저장(다른 기기에서 쓰던 답)을 먼저 확인하고 들어감. 서버가 늦으면 6초 뒤 이 기기 것으로
    pendingMe = me; $('#main').innerHTML = '<p class="banner ok" style="text-align:center">학습지를 여는 중…</p>';
    setTimeout(() => { if (pendingMe && !who) { const m = pendingMe; pendingMe = null; enterAs(m); } }, 6000);
  }
  else if (hasFirebase) $('#main').innerHTML = '<p class="banner ok" style="text-align:center">학습지를 여는 중…</p>';  // 로그인 확인이 끝날 때까지 기다림 (로그인 창 깜빡임 방지)
  else showGate();
  firebase().then(async f => {
    if (!f) { if (pendingMe && !who) { const m = pendingMe; pendingMe = null; enterAs(m); } if (hasFirebase) { if (!who) showGate(); banner('제출 서버에 연결하지 못했어요. 다 쓰면 파일로 저장해서 내요.'); } return; }
    fb = f;
    try {
      const pre = await authReady(fb);
      if (pendingMe && !who) { const m = pendingMe; pendingMe = null; await enterAs(m); }
      if (!who && isTeacher(pre)) return enterAs(TEACHER);
      if (!who) showGate();
      await anonUser(fb);
      fb.D.onValue(fb.D.ref(fb.db, `state/${sheet.id}/closed`), s => { closed = s.val() === true; paintSubmit(); paintStatus(); }, () => { });
      fb.D.onValue(fb.D.ref(fb.db, `state/${sheet.id}/follow`), s => { follow = s.val(); applyFollow(); }, () => { });
      fb.D.onValue(fb.D.ref(fb.db, `state/${sheet.id}/attn`), s => { attnV = s.val(); applyAttn(); }, () => { });
      if (sheet.recMode) fb.D.onValue(fb.D.ref(fb.db, `state/${sheet.id}/rec`), s => { recS = s.val() || {}; applyRec(); }, () => { });
      if (who) { checkRemote(); pushLive(true); joinGroup(); }
    } catch (e) { console.warn(e); if (!who) showGate(); banner('제출 서버 로그인에 실패했어요. 인터넷 연결을 확인해 주세요.'); }
  });
}

/* ---------- 입장 ---------- */
function showGate() {
  $('#nav').hidden = true; $('#me').hidden = true; $('#status').innerHTML = '';
  if (hasFirebase) {
    $('#main').innerHTML = '';
    showDoor({
      mode: 'both', title: sheet.title, sub: `${sheet.subject} ${sheet.grade}-${sheet.semester} · ${sheet.lesson}`,
      onKey: async raw => {
        const k = normKey(raw);
        if (!validKey(k)) return '열쇠 8글자를 확인해 주세요.';
        try {
          const f = await firebase(); if (!f) return '서버에 연결하지 못했어요.';
          await anonUser(f);
          const me = await lookupKey(f, k);
          if (!me) return '없는 열쇠예요. 선생님께 확인해 주세요.';
          setMe(me); closeDoor(); enterAs(me); return null;
        } catch (x) { return '인터넷 연결을 확인하고 다시 해 주세요.'; }
      },
      onGoogle: async () => {
        const f = await firebase(); if (!f) return '서버에 연결하지 못했어요.';
        const p = new f.A.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' });
        try {
          const c = await f.A.signInWithPopup(f.auth, p);
          if (isTeacher(c.user)) { closeDoor(); enterAs(TEACHER); return null; }
          await f.A.signOut(f.auth); return `${c.user.email}은(는) 선생님 계정이 아니에요.`;
        } catch (x) { return /cancelled|closed/i.test(x.code || '') ? '' : '로그인하지 못했어요: ' + (x.code || x.message); }
      }
    });
    return;
  }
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
  $('#gate').onsubmit = e => {
    e.preventDefault();
    const cls = parseInt($('#gCls').value, 10), num = parseInt($('#gNum').value, 10), name = $('#gName').value.trim().replace(/\s+/g, ' ');
    const err = m => { $('#gErr').textContent = m; };
    if (!(cls >= 1 && cls <= 20)) return err('반을 숫자로 써 주세요.');
    if (!(num >= 1 && num <= 40)) return err('번호를 숫자로 써 주세요.');
    if (!name) return err('이름을 써 주세요.');
    writeLS('ws:lastcls', String(cls));
    enterAs({ cls, num, name });
  };
  (lastCls ? $('#gNum') : $('#gCls')).focus();
}

async function enterAs({ cls, num, name, key, preview }) {
  closeDoor();
  draftLast = '';
  dKey = preview ? `ws:${sheet.id}:preview${ansMode ? 'Ans' : ''}` : draftKey(sheet.id, cls, num);
  stopRecording(); stopPlay(); setAudioScope(dKey);
  let d = readLS(dKey);
  // 다른 기기에서 쓰던 답: 서버 임시저장(drafts)이 이 기기 것보다 새로우면 그걸로 이어 씀
  if (fb && key && !preview) {
    const sv = await fetchDraft(key);
    if (sv && (!d || !d.savedAt || sv.at > d.savedAt + 2000)) {
      try { d = { name, v: sv.v, A: JSON.parse(sv.A), savedAt: sv.at, submittedAt: d ? d.submittedAt : null }; toast('다른 기기에서 쓰던 답을 불러왔어요.'); } catch (e) { }
    }
  }
  if (d && d.name && d.name !== name) {
    const keep = await ask(`이 기기에 ${cls}반 ${num}번 답이 '${d.name}' 이름으로 저장돼 있어요.\n이어서 쓸까요, 새로 시작할까요?`, '이어서 쓰기', '새로 시작');
    if (!keep) d = null;
  }
  A = d && d.A ? d.A : {};
  if (preview && ansMode) A = answerKey(sheet);   // 선생님: 정답 채운 학생 화면 (수업 모드·교사용 사진)
  submittedAt = d ? d.submittedAt || null : null;
  who = { cls, num, name, key: key || null, preview: !!preview };
  model.blocks.forEach(({ b, t }) => t.init && t.init(b, A));
  persist();
  renderWork();
  remote = null; stamp = null; paintSubmit.done = false;
  if (fb) { checkRemote(); pushLive(true); joinGroup(); followAt = 0; workAt = 0; composing = false; setTimeout(() => { applyFollow(true); applyAttn(); }, 300); } else paintStatus();
  armIdle();
}

/* ---------- 📢 선생님 따라오기 (2026-12-21): 수업 모드에서 선생님이 쪽을 넘기면 학생 화면도 그 쪽으로 ---------- */
// ✍️ 쓰는 중이면 기다린다 (2026-12-22 '따라오기 때 글자가 분절돼요'): 글자 조합·펜 획·녹음 중이거나 마지막으로 쓴 지 FOLLOW_IDLE 이 안 됐으면
//   쪽을 넘기지 않고 알림만 → 손을 멈추면 저절로, 또는 알림을 누르면 바로. 이미 그 쪽이면 아무것도 누르지 않는다(누르면 웹앱이 입력칸을 새로 그림).
const FOLLOW_IDLE = 5000;
let workAt = 0, composing = false, penDown = false, followP = -1, followT = 0;
const isField = el => !!el && (/^(TEXTAREA|SELECT)$/.test(el.tagName) || (el.tagName === 'INPUT' && !/^(button|submit|checkbox|radio|range|file|color)$/i.test(el.type)) || el.isContentEditable);
function watchWriting(d) {   // 학습지 문서와 웹앱 액자 문서에 한 번씩
  if (!d || d.__wsWatch) return; d.__wsWatch = true;
  const on = (t, f) => d.addEventListener(t, e => { if (e.isTrusted) f(e); }, { capture: true, passive: true });
  const mark = e => { if (isField(e.target)) workAt = Date.now(); };
  ['focusin', 'beforeinput', 'input', 'keydown'].forEach(t => on(t, mark));
  on('compositionstart', () => { composing = true; workAt = Date.now(); }); on('compositionend', () => { composing = false; workAt = Date.now(); });
  on('focusout', () => { composing = false; });
  on('pointerdown', e => { if (e.target.tagName === 'CANVAS' || isField(e.target)) { penDown = true; workAt = Date.now(); } });
  on('pointermove', () => { if (penDown) workAt = Date.now(); });
  ['pointerup', 'pointercancel'].forEach(t => on(t, () => { if (penDown) { penDown = false; workAt = Date.now(); } }));
}
const appDoc = () => { try { const f = document.getElementById('appFrame'); return f ? f.contentDocument : null; } catch (e) { return null; } };
function writingNow() {
  const d = appDoc(); watchWriting(document); watchWriting(d);
  if (isRecording() || (d && d.documentElement && d.documentElement.dataset.rec)) return true;
  const since = Date.now() - workAt;
  return since < FOLLOW_IDLE || ((composing || penDown) && since < 20000);   // 끝 신호를 놓쳐도 20초 뒤엔 풀림
}
watchWriting(document);
setInterval(() => watchWriting(appDoc()), 1000);   // 웹앱 액자는 늦게 열리거나 새로 열릴 수 있음

function followOn() { return !!(follow && follow.on && who && !who.preview && Date.now() - (+follow.at || 0) < 3 * 3600e3); }   // 3시간 지난 따라오기는 끝난 수업으로 봄
function paintPill(wait) {
  let pill = document.getElementById('followPill');
  if (!followOn()) { if (pill) pill.remove(); return; }
  if (!pill) { pill = document.createElement('button'); pill.type = 'button'; pill.id = 'followPill'; pill.setAttribute('aria-live', 'polite'); pill.onclick = () => followGo(true); document.body.append(pill); }
  pill.style.cssText = 'position:fixed;left:50%;bottom:10px;transform:translateX(-50%);z-index:50;border:0;font-family:inherit;color:#fff;font-weight:700;border-radius:999px;white-space:nowrap;max-width:96vw;' + (wait ? 'background:#8a4b00;font-size:15px;padding:0 16px;min-height:44px;cursor:pointer;box-shadow:0 3px 10px rgba(0,0,0,.35)' : 'background:rgba(0,98,206,.92);font-size:14px;padding:6px 14px;pointer-events:none;box-shadow:0 2px 8px rgba(0,0,0,.2)');
  const tx = wait ? '✍️ 다 쓰면 선생님 쪽으로 가요 · 👆 지금 가기' : '📢 선생님 화면을 따라가요';
  if (pill.textContent !== tx) pill.textContent = tx;
}
function applyFollow(force) {
  if (!followOn()) { clearTimeout(followT); followP = -1; paintPill(false); return; }
  if (!force && follow.at === followAt) return;
  followAt = follow.at;
  if (!force && !follow.pull && +follow.p === followP) return;   // 같은 쪽 신호가 또 온 것 — 이미 그 쪽으로 보냈음
  followP = +follow.p; followGo(false);
}
function followGo(now) {   // now = 알림을 눌러서 바로
  clearTimeout(followT);
  let n = 0; const p = followP;
  const step = () => {
    if (!followOn() || p !== followP || p < 0) return;
    if (pageOf(document) === p) { paintPill(false); return; }
    if (!now && writingNow()) { paintPill(true); followT = setTimeout(step, 400); return; }
    for (const d of [appDoc(), document]) { const el = d && d.activeElement; if (isField(el)) el.blur(); }   // 쓰던 글자를 먼저 마무리(저장)하고
    paintPill(false);
    followT = setTimeout(() => { if (p === followP && pageOf(document) !== p && !goPage(document, p) && ++n < 12) followT = setTimeout(step, 400); }, 60);   // 웹앱은 액자가 늦게 열릴 수 있어서 몇 번 더
  };
  followT = setTimeout(step, now ? 0 : 250);   // 선생님이 빠르게 여러 쪽을 넘기면 마지막 쪽으로만
}

/* ---------- 👀 주목 (2026-12-21): 수업 모드에서 선생님이 켜면 화면을 가리고 '선생님을 봐 주세요' (쓰던 답은 그대로) ---------- */
function applyAttn() {
  const on = !!(attnV && attnV.on && who && !who.preview && Date.now() - (+attnV.at || 0) < 3600e3);
  let ov = document.getElementById('attnOv');
  if (!on) { if (ov) ov.remove(); return; }
  if (ov) return;
  ov = document.createElement('div'); ov.id = 'attnOv'; ov.setAttribute('role', 'alertdialog'); ov.setAttribute('aria-label', '선생님을 봐 주세요');
  ov.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(242,242,247,.97);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;text-align:center;padding:24px;font-family:-apple-system,"Apple SD Gothic Neo","Noto Sans KR",sans-serif;word-break:keep-all';
  ov.innerHTML = '<div style="font-size:clamp(64px,14vw,120px);line-height:1">👀</div><div style="font-size:clamp(26px,5vw,44px);font-weight:800;color:#000">선생님을 봐 주세요</div><div style="font-size:17px;color:#5b5b62">쓰던 답은 그대로 있어요. 선생님이 풀어 주면 다시 쓸 수 있어요.</div>';
  ['click', 'touchstart', 'keydown', 'pointerdown'].forEach(t => ov.addEventListener(t, e => { e.stopPropagation(); }, true));
  document.body.append(ov);
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
}
setInterval(() => { if (attnV && attnV.on) applyAttn(); }, 30000);   // 1시간 지나면 저절로 풀림

/* ---------- 👥 모둠 학습지 (2026-12-21): 같은 모둠이 칸을 함께 씀. 칸마다 저장 + 쓰는 중 잠금이라 서로 덮어쓰지 않음 ---------- */
async function joinGroup() {
  if (G) { G.stop(); G = null; }
  const gb = document.getElementById('gbarSlot'); if (gb) gb.innerHTML = '';
  if (!fb || !who || who.preview || !who.key || (model.app && !sheet.groupApp)) return;
  const me = who; GA = {}; gLast = null;
  let u; try { u = await anonUser(fb); } catch (e) { return; }
  const g = await startGroup({
    fb, uid: u && u.uid, sheet, who, model,
    getA: () => model.app ? GA : A,
    paintApp: d => { gLast = d; postApp('group', d); },
    applied: () => {   // 모둠원이 쓴 답이 들어옴 → 화면 칸 고치기(지금 쓰는 칸은 group.js 가 건드리지 않음)
      if (model.app) return;   // 바로 뒤에 paintApp 으로 앱에 보냄
      $$('[data-k]').forEach(el => { const v = A[el.dataset.k]; if (typeof v === 'string' && el !== document.activeElement && el.value !== v) el.value = v; });
      persist(); paintAll(); pushLive();
    },
    bar: () => { let el = document.getElementById('gbarSlot'); if (!el) { el = document.createElement('div'); el.id = 'gbarSlot'; $('#main').before(el); } return el; },
    onSub: model.app ? null : async (sub) => {   // 다른 모둠원이 냈어요 → 이 기기도 같은 답으로 제출(아직 그 뒤에 안 냈으면)
      if (who !== me || (submittedAt && submittedAt >= sub.at) || G.subbing) return;
      G.subbing = true;
      const r = await submitCore();
      G.subbing = false;
      if (r.ok) { toast(`👥 ${sub.n || '모둠원'}이(가) 모둠 학습지를 냈어요. 내 책장에도 꽂혔어요.`); paintSubmit.done = true; if (cur === SUBMIT.id) paintDone(); paintStatus(); }
    }
  }).catch(e => { console.warn('group', e); return null; });
  if (who !== me) { if (g && g.stop) g.stop(); return; }
  if (g && g.none && model.app) { gLast = { none: true }; postApp('group', gLast); return; }
  if (g && g.none) { const el = document.createElement('div'); el.id = 'gbarSlot'; el.innerHTML = '<div class="gbar" style="background:#fff3e0;border:1.5px solid #f3c98b;border-radius:14px;padding:8px 12px;margin:0 0 10px">👥 모둠 학습지인데 아직 내 모둠이 없어요. 선생님께 말씀드리고, 우선 혼자 써도 돼요.</div>'; const old = document.getElementById('gbarSlot'); if (old) old.replaceWith(el); else $('#main').before(el); return; }
  G = g; if (G) { G.push(); G.paint(); }
}

function persist() {
  if (!dKey || !who) return;
  const ok = writeLS(dKey, { name: who.name, v: sheet.version || 1, A, savedAt: Date.now(), submittedAt });
  if (!ok && !persist.warned) { persist.warned = true; toast('이 기기에 임시 저장이 안 돼요. 다 쓰면 꼭 제출해 주세요.'); }
  pushDraft();
}

/* ---------- 서버 임시저장 (drafts/{열쇠}/{학습지}) — 다른 기기에서 열쇠로 들어와도 이어 쓰기 ---------- */
let draftTimer = null, draftLast = '';
function pushDraft(now) {
  if (!fb || !who || !who.key || who.preview) return;
  clearTimeout(draftTimer);
  const send = () => {
    if (!fb || !who || !who.key || who.preview) return;
    const body = JSON.stringify(A);
    if (body === draftLast || body.length > 1000000) return;
    draftLast = body;
    fb.D.set(fb.D.ref(fb.db, `drafts/${who.key}/${sheet.id}`), { A: body, v: sheet.version || 1, at: Date.now() }).catch(e => { draftLast = ''; console.warn('draft', e.message); });
  };
  if (now) send(); else draftTimer = setTimeout(send, 3000);
}
async function fetchDraft(key) {
  try {
    await anonUser(fb);
    const snap = await Promise.race([fb.D.get(fb.D.ref(fb.db, `drafts/${key}/${sheet.id}`)), new Promise(r => setTimeout(() => r(null), 4000))]);
    const v = snap && snap.val();
    return v && typeof v.A === 'string' && typeof v.at === 'number' ? v : null;
  } catch (e) { console.warn('draft', e.message); return null; }
}
addEventListener('pagehide', () => pushDraft(true));
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') pushDraft(true); });

/* ---------- 작성 화면 ---------- */
function renderWork() {
  const tabs = [...sheet.tabs, SUBMIT];
  $('#me').hidden = false; $('#meText').textContent = who.preview ? '선생님 미리보기' : `${who.cls}반 ${who.num}번 ${who.name}`;
  $('#meShelf').hidden = !who.key;
  $('#meChange').textContent = who.preview ? '답 지우기' : '바꾸기';
  $('#meBack').hidden = !who.preview;
  $('#meHome').hidden = !!who.preview;
  if (model.app) return renderApp();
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

/* ---------- 웹앱 학습지: 앱을 액자(iframe)에 띄우고 bridge.js로 주고받음 ---------- */
function renderApp() {
  $('#nav').hidden = true;
  const src = String(sheet.src || '');
  if (!/^apps\/[a-z0-9-]+\/[\w.-]+\.html$/.test(src)) { $('#main').innerHTML = '<p class="banner">앱 주소가 올바르지 않아요.</p>'; return; }
  // 앱이 불러지기 전에 학생 정보·이어쓰기 상태를 같은 탭 sessionStorage에 놓아 둠 (autobridge.js가 바로 읽음)
  try { sessionStorage.setItem('ws:boot:' + src.split('/')[1], JSON.stringify({ who: { cls: who.cls, num: who.num, name: who.name, preview: !!who.preview, key: who.key || '' }, state: A._app || null, submitted: remote, scope: dKey, sheet: sheet.id })); } catch (e) { }   // scope: 앱 안 녹음 칸이 같은 IndexedDB 열쇠를 쓰게
  $('#main').innerHTML = `<div class="appwrap" id="appWrap"><div class="appbar"><span>${esc(sheet.title)}</span>${who.preview && guideUrl(sheet) ? `<a class="tguide" href="${esc(guideUrl(sheet))}" target="_blank" rel="noopener">📘 교사용 ↗</a>` : ''}<button type="button" id="appSend" hidden>📤 제출</button><button type="button" id="appWide"></button></div><iframe id="appFrame" src="${esc(src)}" title="${esc(sheet.title)}" allow="microphone; web-share"></iframe></div>`;
  // 넓게 보기: 액자를 화면 가득 채움(기본). 줄이면 위쪽 학습지 정보·상태가 다시 보임. 고른 쪽을 기기에 기억(ws:appwide)
  const wrap = $('#appWrap'), wb = $('#appWide');
  const setWide = on => { wrap.classList.toggle('wide', on); document.documentElement.classList.toggle('appwide', on); const nar = matchMedia('(max-width:700px)').matches; wb.textContent = on ? (nar ? '👆 작게' : '👆 작게 보기') : (nar ? '👆 넓게' : '👆 넓게 보기'); wb.setAttribute('aria-pressed', on ? 'true' : 'false'); };
  let wide = true; try { wide = localStorage.getItem('ws:appwide') !== '0'; } catch (e) { }
  setWide(wide);
  wb.onclick = () => { wide = !wide; try { localStorage.setItem('ws:appwide', wide ? '1' : '0'); } catch (e) { } setWide(wide); };
  paintStatus();
}
function postApp(type, data) { const f = document.getElementById('appFrame'); if (f && f.contentWindow) f.contentWindow.postMessage({ ws: 1, type, data }, location.origin); }
function bindApp() {
  window.addEventListener('message', async e => {
    const fr = document.getElementById('appFrame');
    if (!fr || e.source !== fr.contentWindow || e.origin !== location.origin || !e.data || e.data.ws !== 1 || !who) return;
    const { type, data } = e.data, post = (t, d) => fr.contentWindow.postMessage({ ws: 1, type: t, data: d }, location.origin);
    if (type === 'ready') post('hello', { who: { cls: who.cls, num: who.num, name: who.name, preview: !!who.preview }, state: A._app || null, submitted: remote });
    if (type === 'dockable') { const b = $('#appSend'); if (b) { b.hidden = false; b.textContent = String(data || '📤 제출').replace('선생님께 ', ''); b.onclick = () => post('dock', { send: 1 }); } post('dock', { bar: 1 }); }
    if (type === 'docklabel') { const b = $('#appSend'); if (b) b.textContent = String(data || '').replace('선생님께 ', ''); }
    if (type === 'save') { A._app = String(data || '').slice(0, 200000); persist(); }
    if (type === 'progress') { A._done = +data || 0; persist(); pushLive(); }
    if (type === 'gready' && recS) applyRec();
    if (type === 'gready' && gLast) post('group', gLast);   // 👥 웹앱 모둠 (bridge.js WS.group)
    if (type === 'gset' && G && data && typeof data === 'object') { Object.entries(data).slice(0, 150).forEach(([k, v]) => { if (typeof v === 'string' || typeof v === 'number') GA[k] = typeof v === 'string' ? v.slice(0, 3500) : v; }); G.push(); }
    if (type === 'gclip' && data) {   // 🎧 모둠 소리
      const back = x => post('gclip', { rid: data.rid, ...x });
      if (!G || !G.clips) back({ err: 'no group' });
      else try { if (data.op === 'put') { await G.clips.put(String(data.id), String(data.d || ''), +data.sec); back({ d: 'ok' }); } else back({ d: await G.clips.get(String(data.slot), String(data.id)) }); }
      catch (x) { console.warn('gclip', x); back({ err: /permission/i.test(String(x && (x.code || x.message))) ? 'permission' : 'fail' }); }
    }
    if (type === 'gfocus' && G) G.focus(String(data || ''));
    if (type === 'gblur' && G) G.blur(String(data || ''));
    if (type === 'submit') {
      const r = data || {};
      model.cols.forEach(c => { if (r.answers && r.answers[c.id] != null) A[c.id] = String(r.answers[c.id]).slice(0, 3000); });
      if (r.scores && typeof r.scores === 'object') A._scores = r.scores;
      if (Array.isArray(r.stars)) A._stars = r.stars;
      if (r.done != null) A._done = +r.done || 0;
      persist();
      let res;
      if (who.preview) res = { ok: false, msg: '선생님 미리보기라서 제출되지 않아요.' };
      else if (!fb || !who.key) res = { ok: false, msg: '제출 서버에 연결되지 않았어요.' };
      else if (closed) res = { ok: false, msg: '지금은 제출이 닫혀 있어요.' };
      else res = await submitCore();
      post('submitted', res);   // 안내 문구는 앱이 직접 보여 줌
      paintStatus();
    }
  });
}

function show(id, scroll = true) {
  cur = id; A._tab = id; persist();
  $$('.pane').forEach(p => p.classList.toggle('on', p.id === 'p_' + id));
  $$('[data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === id)));
  const tb = document.querySelector(`[data-tab="${id}"]`); if (tb) tb.scrollIntoView({ inline: 'center', block: 'nearest', behavior: scroll ? 'smooth' : 'auto' });
  if (id === SUBMIT.id) paintSubmit();
  pushLive();
  if (scroll) window.scrollTo({ top: $('#nav').offsetTop, behavior: 'smooth' });
}

function paintAll() {
  model.blocks.forEach(({ b, t }) => t.paint && t.paint(b, A));
  paintEx(); paintProgress();
  if (cur === SUBMIT.id) paintSubmit();
}
function paintEx() {
  $$('[data-exb]').forEach(b => {
    const ok = (who && who.preview) || String(A[b.dataset.exb] || '').trim().length >= 5, p = b.nextElementSibling;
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
  bindApp();
  // 미리보기 → 왔던 곳(현황판·책꽂이)으로. 새 탭으로 열렸으면 그 주소로, 모르면 책꽂이로
  $('#meBack').onclick = () => {
    let ref = null; try { ref = document.referrer && new URL(document.referrer); } catch (e) { }
    if (ref && ref.origin === location.origin && ref.pathname !== location.pathname) {
      if (history.length > 1 && !window.opener) history.back(); else location.href = ref.href;
    } else location.href = './';
  };
  $('#meChange').onclick = async () => {
    if (who && who.preview) {
      if (!(await ask('미리보기에 쓴 답을 모두 지울까요?', '지우기'))) return;
      removeLS(dKey); A = {}; return enterAs(TEACHER);
    }
    if (who && who.key && !(await ask(`${who.name}이(가) 아닌가요?\n이 기기에서 열쇠를 지우고 다른 열쇠로 들어가요. 쓰던 답은 그대로 남아요.`, '다른 열쇠로', '취소'))) return;
    stopRecording(); stopPlay(); persist(); pushDraft(true); if (G) { G.stop(); G = null; } if (who && who.key) clearMe(); who = null; dKey = null; showGate();
  };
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
  // 그리기 칸
  document.addEventListener('ws-draw', e => { if (!who) return; A[e.detail.id] = e.detail.v; persist(); paintProgress(); if (cur === SUBMIT.id) paintSubmit(); });
  document.addEventListener('ws-clear', async e => { if (await ask('그림을 모두 지울까요?', '지우기')) e.detail(); });
  // 녹음 칸
  document.addEventListener('ws-audio', e => { if (!who) return; A[e.detail.id] = e.detail.v; persist(); paintAll(); pushLive(); });
  document.addEventListener('ws-aclear', async e => { if (await ask('녹음을 지울까요?', '지우기')) e.detail(); });
  document.addEventListener('ws-msg', e => toast(e.detail));
  document.addEventListener('ws-full', () => toast('그림이 너무 커서 마지막 선은 저장하지 못했어요.'));
}
function changed() { persist(); paintAll(); pushLive(); if (G) G.push(); }

/* ---------- 작성 중 신호: 선생님 번호판에 '작성 중 40%' (15초에 한 번까지만) ---------- */
let liveAt = 0, liveTimer = null, liveLast = '';
/* 🧭 지금 어느 문항에 있는지(2026-12-16): 마지막으로 누르거나 쓴 칸(data-k = 문항 id)과 거기 머문 시간을 신호에 같이 보낸다
   → 현황판이 '여러 명이 오래 머무는 문항'을 보여 줘서 수업 중에 바로 짚어 줄 수 있다. 답 내용은 보내지 않는다(문항 id 와 시간만). */
let curQ = '', curSince = 0, liveQ = '', liveT = '';
function noteQ(e) {
  const el = e.target && e.target.closest && e.target.closest('[data-k],[data-chips]'); if (!el) return;   // 입력칸(data-k)·고르기 단추 묶음(data-chips)
  const k = el.dataset.k || el.dataset.chips; if (!k || k === curQ) return;
  curQ = k; curSince = Date.now(); pushLive();
}
document.addEventListener('focusin', noteQ, true);
document.addEventListener('pointerdown', noteQ, true);
// 화면을 나갈 때(탭 닫기·다른 앱으로) 마지막 진행률을 한 번 더 보낸다 → 현황판 '하다 멈춤 n%'가 실제와 맞게
document.addEventListener('visibilitychange', () => { if (document.hidden) pushLive(true); });
function pushLive(force) {
  if (!fb || !who || !who.key || who.preview) return;
  const done = model.doneRate(A) + '%', now = Date.now();
  if (!force && done === liveLast && curQ === liveQ && cur === liveT && now - liveAt < 60000) return;
  const send = () => {
    liveAt = Date.now(); liveLast = model.doneRate(A) + '%'; liveQ = curQ; liveT = cur;
    const v = { key: who.key, done: liveLast, at: fb.D.serverTimestamp() };
    if (cur && /^[\w-]{1,40}$/.test(cur)) v.t = cur;   // 지금 보고 있는 탭 (수업 모드 class.html '탭별 인원')
    if (curQ) { v.q = curQ.slice(0, 60); v.qs = Math.max(0, Math.round((Date.now() - curSince) / 1000)); }   // q = 문항 id, qs = 그 문항에 머문 초
    fb.D.set(fb.D.ref(fb.db, `live/${sheet.id}/${who.cls}-${who.num}`), v).catch(() => { });
  };
  clearTimeout(liveTimer);
  if (force || now - liveAt > 15000) send(); else liveTimer = setTimeout(send, 15000 - (now - liveAt));
}

/* ---------- 공용 기기: 10분 동안 손대지 않으면 열쇠를 잊고 처음으로 ---------- */
let idleT = null;
function armIdle() {
  clearTimeout(idleT);
  if (!who || !who.key || !isShared()) return;
  idleT = setTimeout(() => { stopRecording(); stopPlay(); persist(); pushDraft(true); clearMe(); who = null; dKey = null; showGate(); toast('오래 쉬어서 열쇠를 뺐어요. 다시 들어와 주세요.'); }, 10 * 60 * 1000);
}
['pointerdown', 'keydown'].forEach(ev => document.addEventListener(ev, armIdle, { passive: true }));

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
      <button class="btn hot" type="button" id="doSubmit" ${(online && closed) || who.preview ? 'disabled' : ''}>${who.preview ? '미리보기는 제출 안 돼요' : online ? (remote ? '고쳐서 다시 제출하기' : '제출하기') : '엑셀로 저장해서 내기'}</button>
      ${online ? '<button class="btn alt" type="button" id="doSave">내 기기에 저장만 하기</button>' : ''}
    </div>
    <p class="hint">${online ? '제출하면 선생님 화면에 바로 보여요.' : '저장된 파일을 선생님께 내요.'}${remote ? ` · 지금까지 ${remote.count}번 제출 (마지막 ${esc(timeStr(remote.lastAt))})` : ''}</p>`;
}
function paintDone() {
  $('#subBox').innerHTML = `<div class="done-card"><h3>제출했어요!</h3>
    <p>${remote ? `${remote.count}번째 제출 · ${esc(timeStr(remote.lastAt))}` : ''}</p>
    <p><button class="btn hot" type="button" id="doSave">📥 내 아이패드에 저장하기</button></p>
    <p class="hint">저장한 파일은 '파일' 앱의 다운로드 폴더에 들어가요.<br>고치고 싶으면 앞 탭에서 고친 뒤 다시 제출하면 돼요.</p>
    <p>${who.key ? '<a class="btn" href="me.html">📚 내 책장 보러 가기</a> ' : ''}<button class="btn alt" type="button" id="again">다시 제출 화면 보기</button></p>
    ${who.key && isShared() ? '<p><button class="btn hot" type="button" id="bye" style="background:#3b2f22">다 했어요 · 열쇠 빼기</button></p><p class="hint">같이 쓰는 아이패드라서, 다 했으면 꼭 눌러 주세요.</p>' : ''}</div>`;
  $('#again').onclick = () => { paintSubmit.done = false; paintSubmit(); };
  const bye = $('#bye'); if (bye) bye.onclick = () => { clearMe(); location.href = './'; };
}

async function doSubmit() {
  if (who.preview) return toast('선생님 미리보기라서 제출되지 않아요.');
  if (isRecording()) return toast('녹음을 먼저 멈춰 주세요.');
  if (!fb || !who.key) { if (await doSave()) { submittedAt = Date.now(); persist(); } return; }
  if (closed) return toast('지금은 제출이 닫혀 있어요.');
  const miss = model.req.filter(c => !model.filled(c, A)).length;
  if (miss && !(await ask(`아직 ${miss}개가 비어 있어요.\n그래도 제출할까요?`, '제출할래요', '더 쓸래요'))) return;
  const btn = $('#doSubmit'); btn.disabled = true; btn.textContent = '보내는 중…';
  const r = await submitCore();
  if (r.ok) { paintSubmit.done = true; paintDone(); paintStatus(); if (G) { await G.submitted(); toast(r.msg || '모둠 학습지를 냈어요! 모둠원 모두의 책장에 꽂혀요.'); } else toast(r.msg || '제출했어요! 내 책장에 꽂혔어요.'); }
  else { toast(r.msg); btn.disabled = false; btn.textContent = '다시 제출하기'; }
}

// 녹음: audio/{sheet}/{반-번호} 에 따로 (현황판에서 ▶ 누를 때만 내려받음). 실패해도 답 제출은 된 것으로 침
// 🎤 선생님이 녹음을 지우면 이 기기에 남은 원본도 지움(그 학습지의 모든 학생 것) · 보관 방식은 앱에 알림
async function applyRec() {
  const w = +(recS && recS.wipe) || 0, k = 'ws:recwiped:' + sheet.id;
  let done = 0; try { done = +localStorage.getItem(k) || 0; } catch (e) { }
  if (w > done) { try { await wipeClips(`ws:${sheet.id}:`, w); localStorage.setItem(k, String(w)); } catch (e) { console.warn('wipe', e); } }
  postApp('rec', { share: !!(recS && recS.share), wipe: w });
}
async function submitAudio(D) {
  if (sheet.recMode && !(recS && recS.share)) return '';   // '이 아이패드에만' 이면 소리를 올리지 않음
  const ids = model.cols.filter(c => c.audio && hasAudio(A[c.id])).map(c => c.id);
  if (!ids.length) return '';
  try {
    const { out, missing } = await collectAudio(ids);
    const items = {}, secs = {};
    Object.entries(out).forEach(([id, url]) => { if (url.length <= MAX_CHARS) { items[id] = url; secs[id] = +A[id] || 0; } else missing.push(id); });
    if (Object.keys(items).length) await D.set(D.ref(fb.db, `audio/${sheet.id}/${who.cls}-${who.num}`), { key: who.key, items, secs, at: D.serverTimestamp() });
    return missing.length ? `녹음 ${missing.length}개는 이 기기에 없어서 보내지 못했어요.` : '';
  } catch (e) { console.warn(e); return '녹음은 보내지 못했어요. 다시 제출해 주세요.'; }
}

// 제출 공통: 현황판(subs) + 내 책장(shelves). 학습지·웹앱 둘 다 씀
async function submitCore() {
  try {
    const u = await anonUser(fb), D = fb.D;
    const shelfRef = D.ref(fb.db, `shelves/${who.key}/${sheet.id}`);
    const prev = (await D.get(shelfRef)).val();
    const count = ((prev && prev.count) || 0) + 1;
    const answers = { _sheet: sheet.id }; model.cols.forEach(c => { const v = c.val(A); if (v) answers[c.id] = String(v).slice(0, 3000); });
    const scores = {}; model.scores(A).forEach(s => scores[s.key] = `${s.got}/${s.max}`);
    const draws = {}; model.cols.filter(c => c.draw && hasDrawing(A[c.id])).forEach(c => draws[c.id] = A[c.id]);
    const stars = model.app
      ? (Array.isArray(A._stars) ? A._stars : []).slice(0, 20).map(x => ({ q: String(x.q || '').slice(0, 80), v: Math.max(0, Math.min(3, +x.v || 0)) }))
      : model.blocks.filter(v => v.b.type === 'stars').flatMap(({ b }) => b.items.map(it => ({ q: it.q, v: +A[it.id] || 0 })));
    const common = { answers, draws, scores, done: model.doneRate(A) + '%', count, firstAt: (prev && prev.firstAt) || D.serverTimestamp(), lastAt: D.serverTimestamp(), v: sheet.version || 1 };
    await D.set(D.ref(fb.db, `subs/${sheet.id}/${who.cls}-${who.num}`), { key: who.key, uid: u.uid, cls: who.cls, num: who.num, name: who.name, ...common });
    await D.set(shelfRef, { title: sheet.title, subject: sheet.subject, grade: sheet.grade, semester: sheet.semester, unit: sheet.unit, lesson: sheet.lesson, stars, ...(model.app ? { app: true } : {}), ...common });
    remote = { count, lastAt: Date.now() };
    submittedAt = Date.now(); persist();
    const aMsg = await submitAudio(D);
    return { ok: true, count, msg: aMsg };
  } catch (e) {
    console.warn(e);
    const denied = /permission/i.test(String(e && (e.code || e.message)));
    return { ok: false, msg: denied ? (closed ? '지금은 제출이 닫혀 있어요.' : '제출이 거절됐어요. 열쇠 카드가 맞는지 선생님께 확인해 주세요.') : '보내지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.' };
  }
}
// 엑셀 저장: 학습지 사진(탭마다 1장) + 답 정리 + data. 사진 만들기가 실패하면 예전처럼 값만 저장
let saving = false;
async function doSave() {
  if (saving) return false;
  saving = true;
  const btn = $('#doSave'), old = btn && btn.textContent;
  if (btn) { btn.disabled = true; btn.textContent = '학습지 사진 만드는 중…'; }
  try {
    const wb = studentWorkbook(sheet, model, who, A);
    try {
      let imgs;
      if (model.app) imgs = await snapApp(sheet, A._app || null, who, t => { if (btn) btn.textContent = '학습지 사진 ' + t; });   // 🖼️ 웹앱 학습지도 화면 그대로 쪽마다(2026-12-18)
      else {
        const ans = {}; model.cols.forEach(c => ans[c.id] = c.val(A));
        const draws = {}; model.cols.filter(c => c.draw).forEach(c => draws[c.id] = A[c.id] || '');
        imgs = await snapSheet(sheet, model, { ans, draws, who, done: model.doneRate(A) + '%', scores: model.scores(A) });
      }
      const bytes = await imageWorkbookBytes(wb, `${sheet.title} · ${who.cls}반 ${who.num}번 ${who.name}`, imgs, sheetVideos(sheet));
      const ok = saveBytes(bytes, studentFileName(sheet, who));
      if (ok) toast('학습지 사진이 든 엑셀 파일로 저장했어요.');
      return ok;
    } catch (e) {
      console.warn('사진 엑셀 실패, 값만 저장', e);
      const ok = saveWB(studentWorkbook(sheet, model, who, A), studentFileName(sheet, who));
      if (ok) toast('엑셀 파일로 저장했어요. (사진은 넣지 못했어요)');
      return ok;
    }
  } finally { saving = false; if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = old; } }
}

/* ---------- 상태 띠 ---------- */
async function checkRemote() {
  if (!fb || !who || !who.key || who.preview) return paintStatus();
  try {
    await anonUser(fb);
    const [a, b] = await Promise.all([
      fb.D.get(fb.D.ref(fb.db, `shelves/${who.key}/${sheet.id}`)),
      fb.D.get(fb.D.ref(fb.db, `stamps/${who.key}/${sheet.id}`))
    ]);
    const s = a.val(); remote = s ? { count: s.count || 1, lastAt: s.lastAt } : null;
    stamp = b.val();
  } catch (e) { console.warn(e); }
  paintStatus(); paintSubmit();
}
function banner(html, ok) { $('#status').innerHTML = `<p class="banner${ok ? ' ok' : ''}">${html}</p>`; }
function paintStatus() {
  if (!who) return;
  if (who.preview) {
    const tg = guideUrl(sheet) ? ` <a class="btn alt" href="${esc(guideUrl(sheet))}" target="_blank" rel="noopener" style="font-size:15px;min-height:36px;padding:4px 12px;margin-left:6px">📘 교사용 ↗ (새 창)</a>` : '';
    if (model.app) { $('#status').innerHTML = `<p class="banner ok">선생님 미리보기 · 학생 화면과 똑같아요. 해 봐도 제출되지 않아요.${tg}</p>`; return; }
    $('#status').innerHTML = `<p class="banner ok">선생님 미리보기 · 학생 화면과 똑같아요. 써 봐도 제출되지 않아요.${tg} <button class="btn alt" type="button" id="exAll" style="font-size:15px;min-height:36px;padding:4px 12px;margin-left:6px">${exOpen ? '예시 답 모두 접기' : '예시 답 모두 펼치기'}</button></p>`;
    $('#exAll').onclick = () => { exOpen = !exOpen; $$('[data-exb]').forEach(b => { b.nextElementSibling.hidden = !exOpen; }); paintEx(); paintStatus(); };
    return;
  }
  const st = stamp ? `<span class="stamp-mini">${esc(stamp.stamp)}</span>${stamp.comment ? ` 선생님: “${esc(stamp.comment)}”` : ''}` : '';
  if (fb && closed) return banner('지금은 이 학습지 제출이 닫혀 있어요. 쓰는 건 계속할 수 있어요.' + (st ? '<br>' + st : ''));
  if (remote) return banner(`제출 완료 · ${remote.count}번 제출 (마지막 ${esc(timeStr(remote.lastAt))}) · 고쳐서 다시 낼 수 있어요.${st ? '<br>' + st : ''}`, true);
  $('#status').innerHTML = '';
}

// 📘 교사용 링크(선생님 미리보기에서만 보임): 학습지 json teacherUrl, claude.ai 비공개 페이지만 (2026-12-20)
function guideUrl(sh) { const u = String((sh && sh.teacherUrl) || ''); return /^https:\/\/claude\.ai\/[\w\/-]+$/.test(u) ? u : ''; }
