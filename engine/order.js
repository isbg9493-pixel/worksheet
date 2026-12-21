// ↕️ 학습지 순서 (2026-12-21): 책꽂이에서 선생님이 단원 안 순서를 바꾼다 → config/order = { 학습지id: 순번 }
//   catalog.json 은 공개 파일이라 화면에서 못 고치므로 순서만 서버에 둔다(config 는 로그인하면 읽기·선생님만 쓰기 — 규칙 변경 없음).
const num = s => parseInt(String(s || '').replace(/[^0-9]/g, ''), 10) || 0;
export async function loadOrder(fb) {
  if (!fb) return {};
  try { return (await fb.D.get(fb.D.ref(fb.db, 'config/order'))).val() || {}; } catch (e) { return {}; }
}
// 정한 순번이 없으면: 'n차시'면 n, 아니면(‘8·15 광복의 과정’처럼 숫자가 섞인 이름) 목록(catalog)에 꽂은 차례 — 이름 속 숫자로 줄 세우면 뒤죽박죽이었음
export const orderOf = (ORD, c, idx) => { if (ORD && Number.isFinite(+ORD[c.id])) return +ORD[c.id]; const m = String(c.lesson || '').match(/(\d+)\s*차시/); return 1000 + (m ? +m[1] : (idx >= 0 ? idx : 999)); };
/** 한 묶음(단원)의 새 순서 저장: ids 차례대로 10, 20, 30… */
export async function saveOrder(fb, ids) {
  const up = {}; ids.forEach((id, i) => { up[id] = (i + 1) * 10; });
  await fb.D.update(fb.D.ref(fb.db, 'config/order'), up);
  return up;
}
export async function clearOrder(fb, ids) {
  const up = {}; ids.forEach(id => { up[id] = null; });
  await fb.D.update(fb.D.ref(fb.db, 'config/order'), up);
}
