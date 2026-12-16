// 가짜 로그인: 탭마다(sessionStorage '__fakeuser') 한 사람. 시험이 미리 넣어 두면 그 사람(선생님), 없으면 익명 로그인 때 만든다
const KEY = '__fakeuser';
const read = () => { try { return JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (e) { return null; } };
const subs = new Set();
const auth = { get currentUser() { return read(); }, authStateReady: async () => {} };
const fire = () => subs.forEach((cb) => setTimeout(() => cb(read()), 0));
const put = (u) => { if (u) sessionStorage.setItem(KEY, JSON.stringify(u)); else sessionStorage.removeItem(KEY); fire(); return u; };
export const getAuth = () => auth;
export const onAuthStateChanged = (a, cb) => { subs.add(cb); setTimeout(() => cb(read()), 0); return () => subs.delete(cb); };
export const signInAnonymously = async () => ({ user: read() || put({ uid: 'anon' + Math.random().toString(36).slice(2, 8), isAnonymous: true }) });
export class GoogleAuthProvider { setCustomParameters() {} }
// 구글 로그인 = 시험이 window.__GOOGLE 에 넣어 둔 계정으로
export const signInWithPopup = async () => ({ user: put(Object.assign({ uid: 'g1', emailVerified: true }, window.__GOOGLE || { email: 'nobody@example.com' })) });
export const signInWithRedirect = signInWithPopup;
export const getRedirectResult = async () => null;
export const signOut = async () => { put(null); };
