// 그리기 칸: 펜슬(또는 손가락)로 그리고, 그림을 '선 좌표' 문자열로 저장
// 저장 형식(문자열): 선마다 "색번호,굵기번호,지우개0/1:x,y,x,y,..." 를 ';'로 이음
//   좌표는 가로 1000 기준 정수 (세로는 칸 비율에 맞춤) → 화면 크기가 달라도 같은 그림
// 학생 화면은 mountDraw(), 현황판·내 책장은 renderDrawing()으로 그림만 다시 그림
export const COLORS = ['#222222', '#1f4fa3', '#d62828', '#2a9d50'];
export const SIZES = [4, 9];
export const W = 1000;
export const MAX_LEN = 120000;

export const parse = s => String(s || '').split(';').filter(Boolean).map(t => {
  const [h, pts] = t.split(':'); const [c, w, e] = h.split(',').map(Number);
  return { c, w, e: e === 1, p: (pts || '').split(',').map(Number) };
});
export const encode = strokes => strokes.map(s => `${s.c},${s.w},${s.e ? 1 : 0}:${s.p.join(',')}`).join(';');
export const hasDrawing = s => parse(s).some(x => !x.e && x.p.length >= 2);

function stroke(ctx, s, k) {
  const p = s.p; if (p.length < 2) return;
  ctx.save();
  ctx.globalCompositeOperation = s.e ? 'destination-out' : 'source-over';
  ctx.strokeStyle = COLORS[s.c] || COLORS[0];
  ctx.fillStyle = ctx.strokeStyle;
  ctx.lineWidth = (s.e ? SIZES[s.w] * 3.5 : SIZES[s.w] || SIZES[0]) * k;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (p.length === 2) { ctx.beginPath(); ctx.arc(p[0] * k, p[1] * k, ctx.lineWidth / 2, 0, 7); ctx.fill(); ctx.restore(); return; }
  ctx.beginPath(); ctx.moveTo(p[0] * k, p[1] * k);
  for (let i = 2; i < p.length - 2; i += 2) {
    const mx = (p[i] + p[i + 2]) / 2, my = (p[i + 1] + p[i + 3]) / 2;
    ctx.quadraticCurveTo(p[i] * k, p[i + 1] * k, mx * k, my * k);
  }
  ctx.lineTo(p[p.length - 2] * k, p[p.length - 1] * k);
  ctx.stroke(); ctx.restore();
}
function paintAll(canvas, strokes) {
  const ctx = canvas.getContext('2d'), k = canvas.width / W;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  strokes.forEach(s => stroke(ctx, s, k));
}

// 다른 캔버스에 그림만 그리기 (학습지 이미지 만들기용, engine/snap.js)
export function paintDrawing(canvas, data) { paintAll(canvas, parse(data)); }

// 배경(무지·줄·모눈·원고지)은 CSS로 그림 → 지우개가 배경을 지우지 않음
export const bgClass = bg => 'dbg-' + (['lines', 'grid', 'manu'].includes(bg) ? bg : 'plain');

/* ---------- 보기 전용 (현황판·내 책장) ---------- */
export function renderDrawing(host, data, ratio = 0.5, bg = 'plain') {
  host.classList.add('dview', bgClass(bg));
  host.style.aspectRatio = `${W} / ${Math.round(W * ratio)}`;
  const c = document.createElement('canvas'); host.innerHTML = ''; host.append(c);
  const draw = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2), w = host.clientWidth || 400;
    c.width = Math.round(w * dpr); c.height = Math.round(w * ratio * dpr);
    paintAll(c, parse(data));
  };
  draw();
  new ResizeObserver(draw).observe(host);
}

/* ---------- 그리기 (학생 화면) ---------- */
export function mountDraw(root, { value, ratio = 0.5, onChange }) {
  if (root._draw) { root._draw.set(value); return; }
  const H = Math.round(W * ratio);
  const pad = root.querySelector('.dpad'), canvas = pad.querySelector('canvas'), ctx = canvas.getContext('2d');
  pad.style.aspectRatio = `${W} / ${H}`;
  let strokes = parse(value), cur = null, tool = { c: 0, w: 0, e: false }, finger = false, k = 1;

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2), w = pad.clientWidth || 600;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(w * ratio * dpr);
    k = canvas.width / W; paintAll(canvas, strokes);
  };
  new ResizeObserver(resize).observe(pad);
  resize();

  const pos = e => { const r = canvas.getBoundingClientRect(); return [Math.round((e.clientX - r.left) / r.width * W), Math.round((e.clientY - r.top) / r.height * H)]; };
  const allowed = e => e.pointerType === 'pen' || e.pointerType === 'mouse' || (finger && e.pointerType === 'touch');
  const save = () => {
    let s = encode(strokes);
    if (s.length > MAX_LEN) { strokes.pop(); paintAll(canvas, strokes); s = encode(strokes); root.dispatchEvent(new CustomEvent('ws-full', { bubbles: true })); }
    onChange(s);
  };

  // 펜슬은 스크롤 대신 그리기, 손가락은 스크롤 (손가락 모드면 손가락도 그리기)
  pad.addEventListener('touchstart', e => { const t = e.touches[0]; if (finger || (t && t.touchType === 'stylus')) e.preventDefault(); }, { passive: false });
  pad.addEventListener('touchmove', e => { const t = e.touches[0]; if (finger || (t && t.touchType === 'stylus')) e.preventDefault(); }, { passive: false });
  canvas.addEventListener('pointerdown', e => {
    if (!allowed(e)) return;
    e.preventDefault(); canvas.setPointerCapture(e.pointerId);
    const [x, y] = pos(e); cur = { ...tool, p: [x, y] }; strokes.push(cur);
    stroke(ctx, cur, k);
  });
  canvas.addEventListener('pointermove', e => {
    if (!cur || !allowed(e)) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of evs) {
      const [x, y] = pos(ev), p = cur.p, lx = p[p.length - 2], ly = p[p.length - 1];
      if (Math.abs(x - lx) + Math.abs(y - ly) < 3) continue;   // 너무 촘촘한 점은 솎아서 가볍게
      p.push(x, y);
    }
    paintAll(canvas, strokes);
  });
  const end = () => { if (!cur) return; cur = null; save(); };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  root.querySelector('.dtools').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.c != null) { tool.c = +b.dataset.c; tool.e = false; }
    if (b.dataset.w != null) tool.w = +b.dataset.w;
    if (b.dataset.act === 'eraser') tool.e = !tool.e;
    if (b.dataset.act === 'finger') { finger = !finger; pad.style.touchAction = finger ? 'none' : ''; }
    if (b.dataset.act === 'undo') { strokes.pop(); paintAll(canvas, strokes); save(); }
    if (b.dataset.act === 'clear') { root.dispatchEvent(new CustomEvent('ws-clear', { bubbles: true, detail: () => { strokes = []; paintAll(canvas, strokes); save(); } })); }
    paintTools();
  });
  const paintTools = () => root.querySelectorAll('.dtools button').forEach(b => {
    const on = (b.dataset.c != null && +b.dataset.c === tool.c && !tool.e) || (b.dataset.w != null && +b.dataset.w === tool.w) || (b.dataset.act === 'eraser' && tool.e) || (b.dataset.act === 'finger' && finger);
    b.classList.toggle('on', !!on);
  });
  paintTools();
  root._draw = { set: v => { if (v !== encode(strokes)) { strokes = parse(v); paintAll(canvas, strokes); } } };
}

export function toolbarHTML() {
  return `<div class="dtools" role="toolbar" aria-label="그리기 도구">
    ${COLORS.map((c, i) => `<button type="button" data-c="${i}" aria-label="색 ${i + 1}"><i style="background:${c}"></i></button>`).join('')}
    <span class="dsep"></span>
    <button type="button" data-w="0" aria-label="가는 선"><i class="dot s"></i></button><button type="button" data-w="1" aria-label="굵은 선"><i class="dot l"></i></button>
    <span class="dsep"></span>
    <button type="button" data-act="eraser">지우개</button><button type="button" data-act="undo">되돌리기</button><button type="button" data-act="clear">모두 지우기</button>
    <span class="dsep"></span>
    <button type="button" data-act="finger" title="펜슬이 없으면 켜요">손가락으로 그리기</button>
  </div>`;
}
