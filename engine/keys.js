// 학생 '책장 열쇠'
// - 열쇠: 헷갈리는 글자(0,O,1,I) 뺀 32글자 중 8글자 (약 1조 가지)
// - 서버: keys/{열쇠} = { slot:'반-번호', cls, num, name }  (열쇠를 아는 사람만 한 건씩 읽기 가능, 목록 불가)
// - 기기: localStorage 'ws:me' = { key, cls, num, name }  (카드를 한 번 찍으면 저장, 다음부터 자동 입장)
import { readLS, writeLS, removeLS } from './common.js';

const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function newKey() {
  const r = new Uint32Array(8); crypto.getRandomValues(r);
  return [...r].map(n => ABC[n % 32]).join('');
}
export const normKey = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const validKey = k => /^[A-HJ-NP-Z2-9]{8}$/.test(k);
export const showKey = k => k ? `${k.slice(0, 4)}-${k.slice(4)}` : '';

export const getMe = () => { const m = readLS('ws:me'); return m && validKey(m.key) ? m : null; };
export const setMe = m => writeLS('ws:me', m);
export const clearMe = () => removeLS('ws:me');

// 열쇠 확인 → { key, cls, num, name } 또는 null
export async function lookupKey(fb, key) {
  key = normKey(key);
  if (!validKey(key)) return null;
  const v = (await fb.D.get(fb.D.ref(fb.db, `keys/${key}`))).val();
  return v ? { key, cls: +v.cls, num: +v.num, name: v.name || `${v.num}번` } : null;
}

export const shelfUrl = key => { const u = new URL('me.html', location.href); u.search = '?k=' + key; u.hash = ''; return u.href; };
