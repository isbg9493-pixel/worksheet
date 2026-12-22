// 🎤 녹음 보관 방식·지우기 (선생님, 2026-12-22) — 학습지 json "recMode": true 인 것만
//   state/{학습지}/rec = { share: true 면 모둠이 서버로 함께 들음(없으면 녹음한 아이패드에만), wipe: 지운 시각 }
//   wipe 를 받으면 학생 기기도 그 시각 이전 녹음을 지운다(sheet.js) → 닫혀 있던 기기는 다음에 그 학습지를 열 때.
export async function setShare(fb, id, on) { await fb.D.set(fb.D.ref(fb.db, `state/${id}/rec/share`), on ? true : null); }
export async function wipeRecordings(fb, id, devices) {
  const D = fb.D, R = p => D.ref(fb.db, p), denied = e => /permission/i.test(String(e && (e.code || e.message)));
  await D.remove(R(`audio/${id}`));
  let rules = true; try { await D.remove(R(`gaudio/${id}`)); } catch (e) { if (!denied(e)) throw e; rules = false; }   // 옛 규칙이면 모둠 소리는 애초에 올라간 적이 없음
  if (devices) {
    const g = (await D.get(R(`gdocs/${id}`))).val() || {}, up = {};
    Object.entries(g).forEach(([c, gs]) => Object.entries(gs || {}).forEach(([gid, v]) => Object.keys((v && v.f) || {}).forEach(k => { if (k === 'pl' || k.startsWith('C_')) up[`gdocs/${id}/${c}/${gid}/f/${k}`] = null; })));
    if (Object.keys(up).length) await D.update(R(''), up);
    await D.set(R(`state/${id}/rec/wipe`), D.serverTimestamp());
  }
  const left = [(await D.get(R(`audio/${id}`))).val(), rules ? (await D.get(R(`gaudio/${id}`))).val() : null].some(Boolean);   // 정말 없어졌는지 다시 읽어 봄
  if (left) throw new Error('아직 남은 녹음이 있어요. 한 번 더 눌러 주세요.');
}
