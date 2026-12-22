// ▶ 이어 듣기 (2026-12-22) — 여러 사람이 나눠 녹음한 소리를 순서대로 이어서 들려줌 (극본 낭독·뉴스·시 돌려 읽기·이어 부르기 …)
//   const r = createRelay({ label:'우리 극본 듣기', items:()=>[{ c:소리id, w:'로즈', t:'글', ok:녹음 있음, sec }], load:async item=>dataURL|null, onLine:(i)=>{}, onEnd:()=>{} })
//   r.attach(상자) 화면을 다시 그린 뒤 단추 줄을 붙임 · r.refresh() 녹음 수 고침 · r.playing() · r.stop() · r.toggle()
//   · 녹음이 없는 줄은 건너뛰고 어느 줄이 없는지 알려 준다.
//   · 아이패드 사파리는 누른 순간에만 소리를 틀 수 있어서, 누르자마자 짧은 무음을 틀어 재생기 하나를 열어 두고 그것으로 끝까지 이어 튼다.
import { esc } from './common.js';
import { stopPlay, isRecording } from './audio.js';
const CSS = `.rly{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px}
.rly button{border:0;border-radius:14px;padding:10px 18px;min-height:46px;font:inherit;font-size:17px;font-weight:700;color:#fff;background:light-dark(#0071ec,#0974df);box-shadow:0 3px 0 light-dark(#0055b3,#064f99);cursor:pointer}
.rly button:active{transform:translateY(2px);box-shadow:0 1px 0 light-dark(#0055b3,#064f99)}.rly button:disabled{opacity:.5}
.rly span{font-size:15px;color:light-dark(#5b5b62,#ababb3)}`;
let SIL = '';
function silence() {   // 0.1초 무음 wav
  if (SIL) return SIL;
  const n = 800, b = new Uint8Array(44 + n).fill(128), v = new DataView(b.buffer), s = (o, t) => [...t].forEach((c, i) => b[o + i] = c.charCodeAt(0));
  s(0, 'RIFF'); v.setUint32(4, 36 + n, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); s(36, 'data'); v.setUint32(40, n, true);
  return SIL = 'data:audio/wav;base64,' + btoa(String.fromCharCode(...b));
}
export function createRelay(o) {
  if (!document.getElementById('rly-css')) { const st = document.createElement('style'); st.id = 'rly-css'; st.textContent = CSS; document.head.append(st); }
  let box = null, run = null, msg = '';
  const wait = ms => new Promise(r => setTimeout(r, ms));
  function paint() {
    if (!box) return;
    const L = o.items(), has = L.filter(x => x.ok).length, no = [...new Set(L.filter(x => !x.ok).map(x => x.w))];
    const btn = box.querySelector('button'), sp = box.querySelector('span');
    btn.textContent = run ? '■ 멈추기' : '▶ ' + (o.label || '이어 듣기'); btn.disabled = !run && !has;
    sp.textContent = msg || (has === L.length ? `녹음이 모두 모였어요 (${has}줄)` : `녹음 ${has}/${L.length}줄` + (has ? ` · 아직: ${no.join(', ')}` : ''));
  }
  function stop() { if (!run) return; const r = run; run = null; r.el.pause(); if (r.done) r.done(); msg = ''; if (o.onLine) o.onLine(-1); paint(); if (o.onEnd) o.onEnd(); }
  async function play() {
    if (isRecording()) { msg = '녹음을 먼저 마쳐 주세요.'; paint(); return; }
    stopPlay(); if (run) stop();
    const el = new Audio(silence()); el.play().catch(() => { });
    const me = run = { el, done: null }; msg = '소리를 모으는 중…'; paint();
    const L = o.items(), src = L.map(x => x.ok ? Promise.resolve(o.load(x)).catch(e => { console.warn('clip', e); return null; }) : null), lost = [];
    for (let i = 0; i < L.length; i++) {
      if (run !== me) return;
      if (!L[i].ok) continue;
      const s = await src[i]; if (run !== me) return;
      if (!s) { lost.push(L[i].w); continue; }
      msg = `${L[i].w} (${i + 1}/${L.length})`; paint(); if (o.onLine) o.onLine(i);
      const good = await new Promise(ok => {
        const t = setTimeout(() => ok(true), ((+L[i].sec || 30) + 5) * 1000), fin = v => { clearTimeout(t); el.onended = el.onerror = null; me.done = null; ok(v); };
        me.done = () => fin(true); el.onended = () => fin(true); el.onerror = () => fin(false);
        el.src = s; el.play().catch(e => { if (run === me) { console.warn('play', e); fin(false); } });
      });
      if (!good) lost.push(L[i].w);
      if (run === me) await wait(250);
    }
    if (run !== me) return;
    run = null; msg = lost.length ? `${[...new Set(lost)].join(', ')} 소리를 틀지 못했어요. 다시 눌러 봐요.` : ''; if (o.onLine) o.onLine(-1); paint(); if (o.onEnd) o.onEnd();
  }
  const toggle = () => run ? stop() : play();
  return {
    attach(el) { box = el; if (!el) return; el.className = 'rly'; el.innerHTML = `<button type="button"></button><span role="status" aria-live="polite"></span>`; el.querySelector('button').onclick = toggle; paint(); },
    refresh: () => { if (!run) msg = ''; paint(); }, playing: () => !!run, stop, toggle
  };
}
export const relayText = x => `<b>${esc(x.w)}</b> ${esc(x.t)}`;
