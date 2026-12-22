// 가짜 Realtime Database: 내용은 localStorage '__fakedb'(같은 브라우저의 모든 탭이 함께 봄), 보안 규칙의 핵심만 흉내 낸다.
// 규칙을 바꾸면 여기 canRead/canWrite 도 함께 고친다 (database.rules.json 이 진짜)
const K = '__fakedb', UK = '__fakeuser';
// 웹앱 액자 안에서는 autobridge 가 localStorage 를 학생 상태로 바꿔치기하므로, 맨 위 창의 저장소를 쓴다(같은 주소)
const LS = (() => { try { return window.top !== window && window.top.localStorage ? window.top.localStorage : localStorage; } catch (e) { return localStorage; } })();
const load = () => { try { return JSON.parse(LS.getItem(K) || '{}'); } catch (e) { return {}; } };
const save = (d) => LS.setItem(K, JSON.stringify(d));
const user = () => { try { return JSON.parse(sessionStorage.getItem(UK) || 'null'); } catch (e) { return null; } };
const parts = (p) => String(p || '').split('/').filter(Boolean);
const at = (d, p) => parts(p).reduce((o, k) => (o == null ? undefined : o[k]), d);
const TEACHER = () => (window.__TEACHER_EMAIL || 'isbg9493@gmail.com');
const RV = () => window.__RV || '';   // 시험이 '게시된 규칙 버전'을 정한다(비우면 무엇이든 최신)
const isT = (u) => !!(u && u.email === TEACHER() && u.emailVerified);
const SHEET = /^[a-z0-9-]{3,60}$/;
const deny = (p) => { const e = new Error('PERMISSION_DENIED: Permission denied (' + p + ')'); e.code = 'PERMISSION_DENIED'; return e; };

function canRead(p, d) {
  const u = user(), k = parts(p); if (k[0] === '_rv') return !RV() || k[1] === RV();
  if (!u) return false; if (isT(u)) return true;
  if (k[0] === 'state' && k[1]) return true;
  if (k[0] === 'config') return true;
  if (k[0] === 'keys' && k[1]) return true;
  if (['shelves', 'drafts'].includes(k[0]) && k[1]) return !!at(d, 'keys/' + k[1]);
  if (k[0] === 'stamps' && k[1]) return true;
  if (k[0] === 'members' && k[1]) return k[1] === u.uid;
  if (k[0] === 'groups') return true;
  if (k[0] === 'gdocs' && k.length >= 4) { const ms = at(d, 'members/' + u.uid + '/slot'); return typeof ms === 'string' && at(d, `groups/${k[2]}/${k[3]}/m/${ms}`) === true; }
  if (k[0] === 'gaudio' && k.length >= 4) { const ms = at(d, 'members/' + u.uid + '/slot'); return typeof ms === 'string' && at(d, `groups/${k[2]}/${k[3]}/m/${ms}`) === true; }
  if (k[0] === 'boards' && k.length >= 4) { const ms = at(d, 'members/' + u.uid + '/slot'); return typeof ms === 'string' && ms.startsWith(k[3] + '-'); }
  return false;
}
function canWrite(p, v, d) {
  const u = user(), k = parts(p); if (!u) return false;
  if (isT(u)) return k[0] !== '_rv';
  const closed = (s) => at(d, 'state/' + s + '/closed') === true;
  const slotOf = (key) => at(d, 'keys/' + key + '/slot');
  if (k[0] === 'shelves' && k.length === 3) return !!at(d, 'keys/' + k[1]) && !closed(k[2]) && v != null && SHEET.test(k[2]) && v.title != null && v.answers != null && typeof v.count === 'number' && v.lastAt != null;
  if (k[0] === 'subs' && k.length === 3) { const old = at(d, p); return !closed(k[1]) && v != null && typeof v.key === 'string' && slotOf(v.key) === k[2] && (!old || old.key === v.key) && SHEET.test(k[1]) && typeof v.name === 'string' && v.name.length <= 20 && v.answers != null && typeof v.count === 'number'; }
  if (k[0] === 'live' && k.length === 3) { const old = at(d, p); return v != null && typeof v.key === 'string' && slotOf(v.key) === k[2] && (!old || old.key === v.key); }
  if (k[0] === 'audio' && k.length === 3) return !closed(k[1]) && v != null && typeof v.key === 'string' && slotOf(v.key) === k[2];
  if (k[0] === 'members' && k.length === 2) return k[1] === u.uid && v != null && typeof v.key === 'string' && slotOf(v.key) === v.slot;
  if (k[0] === 'boards' && k.length >= 6) {
    const ms = at(d, 'members/' + u.uid + '/slot'), open = at(d, 'state/' + k[1] + '/boardClosed') !== true, inCls = typeof ms === 'string' && ms.startsWith(k[3] + '-');
    if (k[5] === 'c' && k.length === 6) return ms === k[4] && k[4].startsWith(k[3] + '-') && open && (v == null || (typeof v.text === 'string' && v.text.length <= 300 && typeof v.card === 'string' && typeof v.at === 'number'));
    if (k[5] === 'hearts' && k.length === 7) return ms === k[6] && inCls && (v == null || v === true);
    if (k[5] === 'cm' && k.length === 7) { const old = at(d, p); return open && ((!old && v != null && v.slot === ms && inCls && typeof v.text === 'string' && v.text.length <= 150) || (old && v == null && old.slot === ms)); }
    return false;
  }
  if (k[0] === 'gdocs' && k.length >= 5) {
    const ms = at(d, 'members/' + u.uid + '/slot'), mem = typeof ms === 'string' && at(d, `groups/${k[2]}/${k[3]}/m/${ms}`) === true;
    if (!mem) return false;
    if (k[4] === 'f' && k.length === 6) return !closed(k[1]) && v != null && typeof v.v === 'string' && v.v.length <= 4000 && v.s === ms;
    if (k[4] === 'lk' && k.length === 6) return v == null || v.s === ms;
    if (k[4] === 'on' && k.length === 6) return k[5] === ms && v != null && typeof v.t === 'number';
    if (k[4] === 'sub' && k.length === 5) return v != null && v.s === ms;
    return false;
  }
  if (k[0] === 'gaudio' && k.length === 6) { const ms = at(d, 'members/' + u.uid + '/slot'); return typeof ms === 'string' && at(d, `groups/${k[2]}/${k[3]}/m/${ms}`) === true && k[4] === ms && !closed(k[1]) && (v == null || (/^data:audio\//.test(v.d || '') && v.d.length <= 800000 && typeof v.sec === 'number' && typeof v.at === 'number')); }
  if (k[0] === 'drafts' && k.length === 3) return !!at(d, 'keys/' + k[1]) && (v == null || (typeof v.A === 'string' && typeof v.at === 'number'));
  return false;
}
const stamp = (v) => (v && typeof v === 'object' ? (v['.sv'] === 'timestamp' ? Date.now() : Object.fromEntries(Object.entries(v).map(([a, b]) => [a, stamp(b)]).filter(([, b]) => b !== null && b !== undefined))) : v);
function put(d, p, v) {
  const k = parts(p); let o = d;
  k.slice(0, -1).forEach((x) => { if (o[x] == null || typeof o[x] !== 'object') o[x] = {}; o = o[x]; });
  if (v === null || v === undefined) delete o[k[k.length - 1]]; else o[k[k.length - 1]] = v;
}
const snap = (v, p) => ({ val: () => (v === undefined ? null : JSON.parse(JSON.stringify(v))), exists: () => v !== undefined && v !== null, key: parts(p).pop() || null });
const subs = new Set();
function fire() { const d = load(); subs.forEach((s) => { if (!canRead(s.p, d)) { subs.delete(s); if (s.err) s.err(deny(s.p)); return; } const j = JSON.stringify(at(d, s.p)); if (j !== s.last) { s.last = j; s.cb(snap(at(d, s.p), s.p)); } }); }
window.addEventListener('storage', (e) => { if (e.key === K) fire(); });
setInterval(fire, 300);   // 같은 탭·다른 탭의 바뀜을 놓치지 않게

export const getDatabase = () => ({});
export const ref = (db, p) => ({ path: parts(p).join('/') });
export const serverTimestamp = () => ({ '.sv': 'timestamp' });
export async function get(r) { const d = load(); if (!canRead(r.path, d)) throw deny(r.path); return snap(at(d, r.path), r.path); }
export function onValue(r, cb, err) {
  const s = { p: r.path, cb, err, last: undefined }; subs.add(s);
  setTimeout(() => { const d = load(); if (!canRead(s.p, d)) { subs.delete(s); if (err) err(deny(s.p)); return; } s.last = JSON.stringify(at(d, s.p)); cb(snap(at(d, s.p), s.p)); }, 0);
  return () => subs.delete(s);
}
function writeAll(pairs) {
  const d = load();
  for (const [p, v] of pairs) { if (JSON.stringify(v) === undefined && v !== undefined) throw new Error('bad value'); if (!canWrite(p, v, d)) { (window.__DENIED = window.__DENIED || []).push(p); throw deny(p); } }
  pairs.forEach(([p, v]) => put(d, p, v)); save(d); setTimeout(fire, 0);
}
export async function set(r, v) { writeAll([[r.path, stamp(v)]]); }
export async function remove(r) { writeAll([[r.path, null]]); }
export async function update(r, obj) { writeAll(Object.entries(obj).map(([k, v]) => [(r.path ? r.path + '/' : '') + k, stamp(v)])); }
export const push = (r) => ({ path: r.path + '/k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) });
