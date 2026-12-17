// 학습지 → 이미지 (엑셀에 넣을 '학습지 사진')
// 화면을 찍는 대신 학습지 json + 답(ans)으로 캔버스에 직접 그림
//   → 학생 기기(쓴 답)든 선생님 현황판(제출 답)이든 같은 그림, 글꼴·입력칸이 깨지지 않음
// ans  = { 칸id: 문자열 }  (model.cols의 val(A) 결과와 같은 모양. 현황판의 subs.answers 그대로)
// draws = { 칸id: 선 좌표 }
// 결과: [{ name:'탭 이름', blob: JPEG, w, h }]  (탭마다 1장, 너무 길면 나눠서 여러 장)
import { T, ytInfo, imgSrc } from './blocks.js';
import { paintDrawing, bgClass } from './draw.js';
import { subjectOf } from './subjects.js';
import { todayStr } from './common.js';

const PW = 1100, PAD = 44, IN = 26;           // 그림 폭, 바깥 여백, 상자 안 여백
const MAX_H = 7000;                           // 한 장 최대 높이 (아이패드 캔버스 한도 안쪽)
const SCALE = 1.5;                            // 선명하게 (실제 픽셀 = 1650 폭)
const F = { body: '"Gowun Dodum", "Apple SD Gothic Neo", sans-serif', head: 'Jua, "Apple SD Gothic Neo", sans-serif' };
const C = { bg: '#fbf3e4', card: '#fffdf8', ink: '#3b2f22', mute: '#8a7660', line: '#ecdcc2', tint: '#f6ead3', ansBg: '#fffaf0', ok: '#2a8a4a', no: '#d62828' };

// 구글 한글 글꼴은 글자 묶음별로 나눠 받음 → 실제로 쓸 글자를 알려 줘야 그 묶음까지 받아 둠
const loaded = new Set();
async function loadFonts(text) {
  if (!document.fonts) return;
  const chars = [...new Set(String(text))].filter(c => !loaded.has(c)).join('');
  if (!chars) return;
  try { await Promise.race([Promise.all(['26px Jua', '20px "Gowun Dodum"', '700 20px "Gowun Dodum"'].map(f => document.fonts.load(f, chars))), new Promise(r => setTimeout(r, 4000))]); } catch (e) { }
  [...chars].forEach(c => loaded.add(c));
}

/* ---------- 글자 줄바꿈 (한국어는 글자 단위, 띄어쓰기에서 우선 끊기) ---------- */
function wrap(ctx, text, maxW) {
  const out = [];
  String(text ?? '').split('\n').forEach(par => {
    if (!par) { out.push(''); return; }
    let line = '';
    for (const ch of par) {
      const t = line + ch;
      if (ctx.measureText(t).width > maxW && line) {
        const sp = line.lastIndexOf(' ');
        if (sp > line.length * 0.6) { out.push(line.slice(0, sp)); line = line.slice(sp + 1) + ch; }
        else { out.push(line); line = ch; }
      } else line = t;
    }
    out.push(line);
  });
  return out;
}
const font = (ctx, size, head, bold) => { ctx.font = `${bold ? '700 ' : ''}${size}px ${head ? F.head : F.body}`; };
function rr(ctx, x, y, w, h, r, fill, stroke, lw = 2) {
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}

/* ---------- 조각(piece): 높이를 먼저 재고, 나중에 y에 그림 ---------- */
// piece = { h, paint(ctx, y) }
function textPiece(m, text, { size = 20, head = false, bold = false, color = C.ink, x = 0, w, lh = 1.55, gap = 0 }) {
  font(m, size, head, bold); const lines = wrap(m, text, w); const L = Math.round(size * lh);
  return { h: lines.length * L + gap, paint(ctx, y) { font(ctx, size, head, bold); ctx.fillStyle = color; ctx.textBaseline = 'top'; lines.forEach((t, i) => ctx.fillText(t, x, y + i * L + (L - size) / 2)); } };
}
function stack(pieces, gap = 0) {
  const h = pieces.reduce((s, p) => s + p.h, 0) + gap * Math.max(0, pieces.length - 1);
  return { h, paint(ctx, y) { pieces.forEach(p => { p.paint(ctx, y); y += p.h + gap; }); } };
}
const spacer = h => ({ h, paint() { } });

// 답 칸: 회색 테두리 상자 안에 답 (비었으면 '(비어 있음)')
function answerPiece(m, val, x, w, theme, mark) {
  const empty = !String(val ?? '').trim();
  const t = textPiece(m, empty ? '(비어 있음)' : val, { size: 21, x: x + 16, w: w - 32 - (mark ? 50 : 0), color: empty ? C.mute : C.ink });
  const h = Math.max(54, t.h + 24);
  return { h, paint(ctx, y) {
    rr(ctx, x, y, w, h, 12, empty ? C.card : C.ansBg, empty ? C.line : theme.main, empty ? 2 : 2.5);
    t.paint(ctx, y + (h - t.h) / 2);
    if (mark) { font(ctx, 30, true); ctx.fillStyle = mark === 'O' ? C.ok : C.no; ctx.textBaseline = 'middle'; ctx.fillText(mark === 'O' ? '○' : '✕', x + w - 44, y + h / 2); }
  } };
}
function labelPiece(m, text, x, w) { return textPiece(m, text, { size: 20, bold: true, x, w, gap: 6 }); }

function chipsPiece(m, options, sel, x, w, theme, answer) {
  font(m, 20, true); const H = 46, G = 10; const rows = [[]]; let cx = 0;
  options.forEach(o => { const ow = m.measureText(o).width + 36; if (cx + ow > w && rows[rows.length - 1].length) { rows.push([]); cx = 0; } rows[rows.length - 1].push({ o, ow, x: cx }); cx += ow + G; });
  return { h: rows.length * (H + G), paint(ctx, y) {
    rows.forEach((r, i) => r.forEach(c => {
      const on = c.o === sel, yy = y + i * (H + G);
      rr(ctx, x + c.x, yy, c.ow, H, 23, on ? theme.main : C.card, on ? theme.main : C.line, 2);
      font(ctx, 20, true); ctx.fillStyle = on ? '#fffdf6' : C.ink; ctx.textBaseline = 'middle'; ctx.fillText(c.o, x + c.x + 18, yy + H / 2 + 1);
      if (on && answer != null) { font(ctx, 26, true); ctx.fillStyle = c.o === answer ? C.ok : C.no; ctx.fillText(c.o === answer ? '○' : '✕', x + c.x + c.ow + 8, yy + H / 2); }
    }));
  } };
}
function drawPiece(data, x, w, ratio, bg) {
  const h = Math.round(w * ratio);
  return { h: h + 4, paint(ctx, y) {
    rr(ctx, x, y, w, h, 12, '#fff', C.line, 2);
    // 배경 무늬
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.strokeStyle = '#e6dcc8'; ctx.lineWidth = 1;
    const cls = bgClass(bg);
    if (cls === 'dbg-lines') for (let yy = y + 40; yy < y + h; yy += 40) { ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x + w, yy); ctx.stroke(); }
    if (cls === 'dbg-grid' || cls === 'dbg-manu') { const s = cls === 'dbg-grid' ? 30 : 40; for (let xx = x + s; xx < x + w; xx += s) { ctx.beginPath(); ctx.moveTo(xx, y); ctx.lineTo(xx, y + h); ctx.stroke(); } for (let yy = y + s; yy < y + h; yy += s) { ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x + w, yy); ctx.stroke(); } }
    ctx.restore();
    if (data) { const c = document.createElement('canvas'); c.width = Math.round(w * SCALE); c.height = Math.round(h * SCALE); paintDrawing(c, data); ctx.drawImage(c, x, y, w, h); }
    else { font(ctx, 20); ctx.fillStyle = C.mute; ctx.textBaseline = 'middle'; ctx.fillText('(그림 없음)', x + 16, y + h / 2); }
  } };
}

/* 학습지 사진 미리 불러오기 (같은 주소라 캔버스에 그려도 안전, 실패하면 그 사진만 빠짐) */
const IMGS = new Map();
function loadImgs(sheet) {
  const srcs = [...new Set((sheet.tabs || []).flatMap(t => (t.boxes || []).flatMap(bx => (bx.items || []).filter(b => b.type === 'img').map(imgSrc).filter(Boolean))))];
  return Promise.all(srcs.filter(s => !IMGS.has(s)).map(s => new Promise(ok => {
    const im = new Image(); im.onload = () => { IMGS.set(s, im); ok(); }; im.onerror = () => ok(); im.src = s;
    setTimeout(ok, 8000);
  })));
}

/* 블록 하나 → 조각 */
function blockPiece(m, b, ans, draws, x, w, theme) {
  const t = T[b.type]; if (!t) return null;
  if (b.type === 'note') {
    const p = textPiece(m, b.text, { size: 19, x: x + 22, w: w - 36, color: C.ink });
    return { h: p.h + 22, paint(ctx, y) { rr(ctx, x, y, w, p.h + 22, 10, C.tint); ctx.fillStyle = theme.soft; ctx.fillRect(x, y, 6, p.h + 22); p.paint(ctx, y + 11); } };
  }
  if (b.type === 'img') {
    const im = IMGS.get(imgSrc(b)); if (!im || !im.naturalWidth) return null;
    const maxW = Math.min(w, 640), r = im.naturalHeight / im.naturalWidth;
    let iw = maxW, ih = iw * r; if (ih > 420) { ih = 420; iw = ih / r; }
    const cap = b.cap ? textPiece(m, b.cap, { size: 17, x, w, color: C.mute }) : null;
    const h = ih + (cap ? cap.h + 8 : 0);
    return { h, paint(ctx, y) { const ix = x + (w - iw) / 2; ctx.drawImage(im, ix, y, iw, ih); if (cap) cap.paint(ctx, y + ih + 8); } };
  }
  if (b.type === 'video') {
    const v = ytInfo(b); if (!v) return null;
    const a = textPiece(m, `▶ ${v.title}${v.range ? `  (${v.range})` : ''}`, { size: 21, bold: true, x: x + 70, w: w - 90, color: C.ink });
    const l = textPiece(m, v.link + '  · 엑셀 맨 위 링크를 눌러 봐요', { size: 17, x: x + 70, w: w - 90, color: C.mute });
    const h = a.h + l.h + 26;
    return { h, paint(ctx, y) { rr(ctx, x, y, w, h, 14, '#fff', C.line, 2); rr(ctx, x + 14, y + h / 2 - 20, 42, 40, 10, '#e02424'); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(x + 30, y + h / 2 - 10); ctx.lineTo(x + 30, y + h / 2 + 10); ctx.lineTo(x + 46, y + h / 2); ctx.fill(); a.paint(ctx, y + 13); l.paint(ctx, y + 13 + a.h); } };
  }
  if (b.type === 'cards') {
    const cw = (w - 12) / 2, cards = b.items.map(c => stack([textPiece(m, c.title, { size: 22, head: true, color: theme.main, x: 0, w: cw - 32 }), textPiece(m, c.text, { size: 18, x: 0, w: cw - 32 })], 4));
    const rows = []; for (let i = 0; i < cards.length; i += 2) rows.push(cards.slice(i, i + 2));
    const rh = rows.map(r => Math.max(...r.map(c => c.h)) + 28);
    return { h: rh.reduce((s, v) => s + v + 12, -12), paint(ctx, y) {
      rows.forEach((r, i) => { r.forEach((c, j) => { const cx = x + j * (cw + 12); rr(ctx, cx, y, cw, rh[i], 14, C.card, C.line); ctx.save(); ctx.translate(cx + 16, 0); c.paint(ctx, y + 14); ctx.restore(); }); y += rh[i] + 12; });
    } };
  }
  const cols = t.cols(b); if (!cols.length) return null;
  if (b.type === 'choice') {
    const mark = b.answer != null && ans[b.id] ? b.answer : null;
    return stack([labelPiece(m, b.q, x, w), chipsPiece(m, b.options, ans[b.id], x, w, theme, mark)]);
  }
  const parts = cols.map(c => {
    if (c.draw) return stack([labelPiece(m, c.label, x, w), drawPiece((draws || {})[c.id], x, w, c.ratio || 0.5, c.bg)]);
    let v = ans[c.id] ?? '';
    if (c.audio) v = v ? `🎤 ${v.replace(/^\(|\)$/g, '')} · 소리는 선생님 현황판에서 들어요` : '';
    if (/^★{1,3}$/.test(v)) v = v + '☆'.repeat(3 - v.length);
    const mk = c.mark && !c.filled && v ? c.mark(ans) : '';
    return stack([labelPiece(m, c.label, x, w), answerPiece(m, v, x, w, theme, mk === 'O' || mk === 'X' ? mk : '')]);
  });
  return stack(parts, 16);
}

/* 상자 하나 */
function boxPiece(m, box, ans, draws, theme) {
  const x = PAD + (box.plain ? 0 : IN), w = PW - PAD * 2 - (box.plain ? 0 : IN * 2);
  const items = (box.items || []).map(b => blockPiece(m, b, ans, draws, x, w, theme)).filter(Boolean);
  if (!items.length && !box.title) return null;
  const head = [];
  if (box.title) {
    font(m, 18, true); const tagW = box.tag ? m.measureText(box.tag).width + 30 : 0;
    const title = textPiece(m, box.title, { size: 26, head: true, color: C.ink, x: x + tagW, w: w - tagW });
    head.push({ h: title.h, paint(ctx, y) {
      if (box.tag) { font(ctx, 18, true); const tw = ctx.measureText(box.tag).width + 20; rr(ctx, x, y + 4, tw, 30, 15, theme.soft); ctx.fillStyle = C.ink; ctx.textBaseline = 'middle'; ctx.fillText(box.tag, x + 10, y + 20); }
      title.paint(ctx, y);
    } });
    if (box.hint) head.push(textPiece(m, box.hint, { size: 17, color: C.mute, x, w }));
  }
  const body = stack([...head, ...items], 16);
  if (box.plain) return { h: body.h, paint: body.paint };
  return { h: body.h + IN * 2, paint(ctx, y) { rr(ctx, PAD, y, PW - PAD * 2, body.h + IN * 2, 20, C.card, C.line, 2.5); body.paint(ctx, y + IN); } };
}

/* 맨 위 머리 (장마다) */
function headPiece(m, sheet, who, tab, theme, info, part) {
  const sub = `${sheet.subject} ${sheet.grade}-${sheet.semester} · ${sheet.unit} · ${sheet.lesson}`;
  const name = `${who.cls}반 ${who.num}번 ${who.name}`;
  const ps = [
    textPiece(m, sub, { size: 17, color: C.mute, x: PAD + 22, w: PW - PAD * 2 - 280 }),
    textPiece(m, sheet.title, { size: 34, head: true, color: theme.main, x: PAD + 22, w: PW - PAD * 2 - 40 }),
    textPiece(m, info, { size: 17, color: C.mute, x: PAD + 22, w: PW - PAD * 2 - 40 })
  ];
  const top = stack(ps, 2), tabT = textPiece(m, (tab.title || tab.name) + (part > 1 ? ` (${part})` : ''), { size: 30, head: true, color: theme.main, x: PAD, w: PW - PAD * 2 });
  const lead = tab.lead && part === 1 ? textPiece(m, tab.lead, { size: 18, color: C.mute, x: PAD, w: PW - PAD * 2 }) : null;
  const boxH = top.h + 36;
  return { h: PAD + boxH + 22 + tabT.h + (lead ? lead.h + 4 : 0) + 14, paint(ctx, y) {
    y += PAD;
    rr(ctx, PAD, y, PW - PAD * 2, boxH, 20, C.card, C.line, 2.5);
    ctx.fillStyle = theme.main; ctx.fillRect(PAD, y + 8, 10, boxH - 16);
    top.paint(ctx, y + 18);
    font(ctx, 22, true); ctx.fillStyle = C.ink; ctx.textBaseline = 'top'; ctx.textAlign = 'right'; ctx.fillText(name, PW - PAD - 22, y + 16); ctx.textAlign = 'left';
    y += boxH + 22; tabT.paint(ctx, y); y += tabT.h; if (lead) lead.paint(ctx, y + 4);
  } };
}

function toBlob(canvas) { return new Promise(ok => canvas.toBlob(b => ok(b), 'image/jpeg', 0.85)); }

/* 학습지 전체 → 장(이미지) 목록 */
export async function snapSheet(sheet, model, { ans = {}, draws = {}, who, done, scores = [] }) {
  await loadImgs(sheet);
  await loadFonts(JSON.stringify(sheet) + Object.values(ans).join('') + (who.name || '') + '0123456789반번완성도○✕(비어 있음)그림 없음');
  const s = subjectOf(sheet.subject), theme = { main: (sheet.theme || {}).main || s.main, accent: (sheet.theme || {}).accent || s.accent, soft: (sheet.theme || {}).soft || s.soft };
  const m = document.createElement('canvas').getContext('2d');
  const sc = scores.map(x => `${x.label} ${x.got}/${x.max}`).join(' · ');
  const info = `완성도 ${done || '-'}${sc ? ' · ' + sc : ''} · ${todayStr()}`;
  const out = [];
  for (const tab of sheet.tabs) {
    const boxes = (tab.boxes || []).map(b => boxPiece(m, b, ans, draws, theme)).filter(Boolean);
    // 높이 한도에 맞춰 상자 단위로 나눔
    const pages = [[]]; let h = headPiece(m, sheet, who, tab, theme, info, 1).h;
    boxes.forEach(bx => {
      if (pages[pages.length - 1].length && h + bx.h + 18 > MAX_H) { pages.push([]); h = headPiece(m, sheet, who, tab, theme, info, pages.length).h; }
      pages[pages.length - 1].push(bx); h += bx.h + 18;
    });
    for (let i = 0; i < pages.length; i++) {
      const head = headPiece(m, sheet, who, tab, theme, info, i + 1);
      const H = Math.ceil(head.h + pages[i].reduce((s2, b) => s2 + b.h + 18, 0) + PAD);
      const cv = document.createElement('canvas'); cv.width = Math.round(PW * SCALE); cv.height = Math.round(H * SCALE);
      const ctx = cv.getContext('2d'); ctx.scale(SCALE, SCALE);
      ctx.fillStyle = C.bg; ctx.fillRect(0, 0, PW, H);
      head.paint(ctx, 0); let y = head.h;
      pages[i].forEach(b => { b.paint(ctx, y); y += b.h + 18; });
      out.push({ name: tab.name + (pages.length > 1 ? ` ${i + 1}` : ''), blob: await toBlob(cv), w: cv.width, h: cv.height });
      cv.width = cv.height = 0;   // 메모리 바로 돌려주기 (아이패드)
    }
  }
  return out;
}
