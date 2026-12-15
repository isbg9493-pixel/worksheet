// 공용 도구: 화면 유틸, 학습지 불러오기, Firebase 연결, 기기 임시저장
import CONFIG from './firebase-config.js';
import { subjectOf } from './subjects.js';

export { CONFIG };
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function toast(msg) {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.textContent = msg; t.classList.add('on');
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 2800);
}

export const pad2 = n => String(n).padStart(2, '0');
export function todayStr(d = new Date()) { return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`; }
export function timeStr(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  return `${d.getMonth() + 1}/${d.getDate()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/* ---------- 학습지 데이터 ---------- */
export const validId = id => /^[a-z0-9-]{3,60}$/.test(id || '');
export async function loadSheet(id) {
  if (!validId(id)) throw new Error('학습지 주소가 올바르지 않아요.');
  const r = await fetch(`sheets/${id}.json`, { cache: 'no-cache' });
  if (!r.ok) throw new Error('학습지를 찾을 수 없어요.');
  return r.json();
}
export async function loadCatalog() {
  const r = await fetch('sheets/catalog.json', { cache: 'no-cache' });
  if (!r.ok) return [];
  return r.json();
}
export function applyTheme(t, subject) {
  const sub = subjectOf(subject);
  t = { main: sub.main, accent: sub.accent, soft: sub.soft, ...(t || {}) };
  const s = document.documentElement.style;
  if (t.main) s.setProperty('--main', t.main);
  if (t.accent) s.setProperty('--accent', t.accent);
  if (t.soft) s.setProperty('--soft', t.soft);
}

/* ---------- 기기 임시저장 ----------
   이름표: ws:{학습지id}:{반}-{번호}  → { name, v, A, savedAt, submittedAt } */
export const draftKey = (id, cls, num) => `ws:${id}:${+cls}-${+num}`;
export function readLS(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
export function writeLS(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
export function removeLS(k) { try { localStorage.removeItem(k); } catch (e) { } }

// 제출하고 30일 지난 답, 또는 90일 넘게 손대지 않은 답은 지움 (공용 아이패드 대비)
export function cleanupDrafts() {
  try {
    const now = Date.now(), DAY = 864e5;
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith('ws:') || k.split(':').length !== 3) continue;
      const d = readLS(k);
      if (!d) continue;
      if ((d.submittedAt && now - d.submittedAt > 30 * DAY) || (d.savedAt && now - d.savedAt > 90 * DAY)) localStorage.removeItem(k);
    }
  } catch (e) { }
}

/* ---------- Firebase ---------- */
const V = '11.0.2';
export const hasFirebase = !!(CONFIG.firebase && CONFIG.firebase.apiKey && CONFIG.firebase.databaseURL);
let fbPromise = null;
export function firebase() {
  if (!hasFirebase) return Promise.resolve(null);
  if (!fbPromise) fbPromise = (async () => {
    try {
      const base = `https://www.gstatic.com/firebasejs/${V}/`;
      const [appM, authM, dbM] = await Promise.all([
        import(base + 'firebase-app.js'), import(base + 'firebase-auth.js'), import(base + 'firebase-database.js')
      ]);
      const app = appM.initializeApp(CONFIG.firebase);
      if (CONFIG.appCheckKey) {
        try {
          const ac = await import(base + 'firebase-app-check.js');
          ac.initializeAppCheck(app, { provider: new ac.ReCaptchaEnterpriseProvider(CONFIG.appCheckKey), isTokenAutoRefreshEnabled: true });
        } catch (e) { console.warn('App Check 시작 실패', e); }
      }
      return { app, auth: authM.getAuth(app), db: dbM.getDatabase(app), A: authM, D: dbM };
    } catch (e) { console.warn('Firebase 연결 실패', e); return null; }
  })();
  return fbPromise;
}
// 저장된 로그인(선생님 구글 계정 포함)을 다 불러온 뒤에 판단해야 덮어쓰지 않음
export async function authReady(fb) {
  if (fb.auth.authStateReady) await fb.auth.authStateReady();
  else await new Promise(r => { const u = fb.A.onAuthStateChanged(fb.auth, () => { u(); r(); }); });
  return fb.auth.currentUser;
}
export async function anonUser(fb) {
  const now = await authReady(fb);
  if (now) return now;
  const c = await fb.A.signInAnonymously(fb.auth);
  return c.user;
}
export const isTeacher = u => !!(u && u.email && CONFIG.teacherEmail && u.email.toLowerCase() === CONFIG.teacherEmail.toLowerCase() && u.emailVerified);

/* ---------- 화면 안 확인창 (alert/confirm 대신) ---------- */
export function ask(msg, okText = '확인', cancelText = '취소') {
  return new Promise(res => {
    const w = document.createElement('div');
    w.className = 'dlg';
    w.innerHTML = `<div class="dlg-box" role="dialog" aria-modal="true"><p></p><div class="dlg-btns">${cancelText ? `<button class="btn alt" type="button" data-r="0">${esc(cancelText)}</button>` : ''}<button class="btn" type="button" data-r="1">${esc(okText)}</button></div></div>`;
    w.querySelector('p').textContent = msg;
    w.addEventListener('click', e => { const b = e.target.closest('[data-r]'); if (!b && e.target !== w) return; w.remove(); res(b ? b.dataset.r === '1' : false); });
    document.body.append(w);
    w.querySelector('[data-r="1"]').focus();
  });
}
