// 쿵짝 박자 연습기 (beat 블록): 인터넷 없이 아이패드에서 바로 소리 냄 (WebAudio)
// 쿵(1·3박) = 낮은 북, 짝(2·4박) = 손뼉 소리, 8분 하이햇. 박마다 칸에 불이 켜짐
import { esc } from './common.js';

let ac = null, timer = null, cur = null;   // cur = { root, bpm, next, beat }

function ctx() {
  if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
  if (ac.state === 'suspended') ac.resume();
  return ac;
}
function kick(t) {
  const o = ac.createOscillator(), g = ac.createGain();
  o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.18);
  g.gain.setValueAtTime(1, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.32);
}
function noise(t, dur, vol, hp) {
  const n = Math.floor(ac.sampleRate * dur), buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = buf; f.type = 'highpass'; f.frequency.value = hp;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f).connect(g).connect(ac.destination); s.start(t);
}
const snare = t => { noise(t, 0.18, 0.7, 1200); const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = 190; g.gain.setValueAtTime(0.4, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.1); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.12); };
const hat = (t, v) => noise(t, 0.04, v, 7000);

function light(root, beat) { root.querySelectorAll('.bt-cell').forEach((c, i) => c.classList.toggle('on', i === beat)); }

function schedule() {
  if (!cur) return;
  const spb = 60 / cur.bpm;
  while (cur.next < ac.currentTime + 0.12) {
    const t = cur.next, b = cur.beat;
    (b % 2 === 0 ? kick : snare)(t); hat(t, 0.25); hat(t + spb / 2, 0.15);
    const root = cur.root, delay = Math.max(0, (t - ac.currentTime) * 1000);
    setTimeout(() => { if (cur && cur.root === root) light(root, b); }, delay);
    cur.next += spb; cur.beat = (b + 1) % 4;
  }
}
export function stopBeat() {
  clearInterval(timer); timer = null;
  if (cur) { light(cur.root, -1); cur.root.querySelector('[data-bt="play"]').textContent = '▶ 비트 켜기'; cur.root.classList.remove('playing'); }
  cur = null;
}
function start(root) {
  stopBeat(); ctx();
  cur = { root, bpm: +root.querySelector('[data-bt="bpm"]').value, next: ac.currentTime + 0.08, beat: 0 };
  root.querySelector('[data-bt="play"]').textContent = '■ 멈추기'; root.classList.add('playing');
  timer = setInterval(schedule, 25); schedule();
}

export function beatHTML(b) {
  const bpm = Math.min(110, Math.max(60, +b.bpm || 80));
  const cells = ['쿵', '짝', '쿵', '짝'];
  return `<div class="q beat" data-beat="1">
    ${b.q ? `<span class="lab">${esc(b.q)}${b.hint ? ` <span class="hint">${esc(b.hint)}</span>` : ''}</span>` : ''}
    <div class="bt-row">${cells.map((c, i) => `<span class="bt-cell${i % 2 ? '' : ' strong'}"><b>${i + 1}</b>${c}</span>`).join('')}</div>
    <div class="bt-ctl">
      <button type="button" class="btn" data-bt="play">▶ 비트 켜기</button>
      <label>느리게 <input type="range" data-bt="bpm" min="60" max="110" step="5" value="${bpm}" aria-label="빠르기"> 빠르게</label>
      <span class="bt-bpm">${bpm} BPM</span>
    </div>
  </div>`;
}
export function mountBeat(root) {
  if (root.dataset.bound) return; root.dataset.bound = '1';
  root.addEventListener('click', e => {
    if (!e.target.closest('[data-bt="play"]')) return;
    if (cur && cur.root === root) stopBeat(); else start(root);
  });
  root.querySelector('[data-bt="bpm"]').addEventListener('input', e => {
    root.querySelector('.bt-bpm').textContent = e.target.value + ' BPM';
    if (cur && cur.root === root) cur.bpm = +e.target.value;
  });
}
document.addEventListener('visibilitychange', () => { if (document.hidden) stopBeat(); });
