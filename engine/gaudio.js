// 🎧 모둠 소리 (2026-12-22) — 같은 모둠끼리만 듣는 짧은 녹음 보관소
//   gaudio/{학습지}/{반}/{모둠}/{쓴 사람 slot}/{소리 id} = { d: 'data:audio/…', sec, at }
//   · 자기 자리(slot)에만 쓸 수 있어 남의 녹음을 덮거나 지울 수 없다. 읽기는 같은 모둠원과 선생님만(규칙).
//   · 무거우니 실시간으로 구독하지 않는다. 누가 무엇을 녹음했는지(가벼운 표시)는 gdocs 의 함께 쓰는 칸으로 알리고, 소리는 들을 때 하나씩 받는다.
export const CLIP_ID = /^[A-Za-z0-9_-]{1,30}$/;
export const CLIP_CHARS = 800000;   // 규칙과 같게 (30초 안팎)
export function groupClips({ fb, sheetId, cls, gid, slot }) {
  const D = fb.D, R = (s, id) => D.ref(fb.db, `gaudio/${sheetId}/${cls}/${gid}/${s}/${id}`);
  const okSlot = s => /^\d{1,2}-\d{1,3}$/.test(s || '');
  return {
    async put(id, d, sec) {
      if (!CLIP_ID.test(id) || !/^data:audio\//.test(d || '') || d.length > CLIP_CHARS) throw new Error('bad clip');
      await D.set(R(slot, id), { d, sec: Math.max(1, Math.min(60, Math.round(+sec || 1))), at: D.serverTimestamp() });
    },
    async get(s, id) { if (!CLIP_ID.test(id) || !okSlot(s)) return null; const v = (await D.get(R(s, id))).val(); return v && /^data:audio\//.test(v.d || '') ? v.d : null; },
    async del(id) { if (CLIP_ID.test(id)) await D.set(R(slot, id), null); }
  };
}
