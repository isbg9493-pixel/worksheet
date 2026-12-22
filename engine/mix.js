// 📦 이어 듣기를 소리 파일 하나로 (2026-12-22) — 줄마다 녹음한 것을 순서대로 붙여 WAV 로. 서버를 거치지 않고 그 기기 안에서만 만든다.
//   mountMix(상자, { items:()=>[{c,w,ok}], load:async item=>dataURL|null, name:()=>'파일이름', note:'안내', before:()=>{} })
//   두 번 누르기: [📦 한 파일로 합치기] → [⬇️ 파일 받기] (만드는 동안 시간이 지나면 사파리가 공유 창을 막아서 받기는 따로 누르게 함)
const RATE = 24000, GAP = 0.35;
export async function mixWav(items, load) {
  const AC = window.OfflineAudioContext || window.webkitOfflineAudioContext, ctx = new AC(1, 1, RATE), parts = [], lost = [];
  for (const x of items) {
    if (!x.ok) continue;
    try {
      const d = await load(x); if (!d) throw new Error('no clip');
      const buf = await (await fetch(d)).arrayBuffer(), a = await new Promise((ok, no) => { const p = ctx.decodeAudioData(buf, ok, no); if (p && p.catch) p.catch(no); });
      const m = new Float32Array(a.length); for (let c = 0; c < a.numberOfChannels; c++) { const s = a.getChannelData(c); for (let i = 0; i < s.length; i++) m[i] += s[i] / a.numberOfChannels; }
      parts.push(m);
    } catch (e) { console.warn('mix', x.c, e); lost.push(x.w); }
  }
  if (!parts.length) throw new Error('empty');
  const gap = Math.round(GAP * RATE), n = parts.reduce((s, p) => s + p.length + gap, 0), v = new DataView(new ArrayBuffer(44 + n * 2)), t = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  t(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); t(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); t(36, 'data'); v.setUint32(40, n * 2, true);
  let o = 44; for (const p of parts) { for (let i = 0; i < p.length; i++, o += 2) v.setInt16(o, Math.max(-1, Math.min(1, p[i])) * 32767, true); o += gap * 2; }
  return { blob: new Blob([v.buffer], { type: 'audio/wav' }), lost, sec: Math.round(n / RATE) };
}
const clean = s => String(s || '이어 듣기').replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
export function mountMix(el, o) {
  if (!el) return;
  el.className = 'rly mix'; el.innerHTML = '<button type="button"></button><span role="status" aria-live="polite"></span>';
  const b = el.querySelector('button'), s = el.querySelector('span'); let made = null;
  const idle = t => { made = null; b.textContent = '📦 한 파일로 합치기'; b.disabled = !o.items().some(x => x.ok); s.textContent = t ?? (o.note || ''); };
  b.onclick = async () => {
    if (made) {
      const f = new File([made.blob], clean(o.name()) + '.wav', { type: 'audio/wav' });
      if (matchMedia('(pointer:coarse)').matches && navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
      const u = URL.createObjectURL(f), a = document.createElement('a'); a.href = u; a.download = f.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); return;
    }
    if (o.before) o.before(); b.disabled = true; s.textContent = '합치는 중…';
    try { made = await mixWav(o.items(), o.load); b.disabled = false; b.textContent = '⬇️ 파일 받기'; s.textContent = `${made.sec}초 · ${(made.blob.size / 1048576).toFixed(1)}MB${made.lost.length ? ' · 빠진 줄: ' + [...new Set(made.lost)].join(', ') : ''}`; }
    catch (e) { console.warn(e); idle('합치지 못했어요. 녹음이 있는지 확인해 주세요.'); }
  };
  idle();
}
