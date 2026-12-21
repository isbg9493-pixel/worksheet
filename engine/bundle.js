// 📚 학습지 묶어 받기 (2026-12-19) — 과목 전체·단원·차시를 골라 엑셀 하나로
//   차시마다 시트 하나, 그 시트 안에 학습지 쪽 사진(세로로 이어서 / 가로로 나란히 — 받을 때 고름)
//   푼 차시 = 내 답이 든 사진, 안 푼 차시 = 빈 학습지 사진. 넘버스·엑셀에서 열어 보는 용도.
// 쓰는 곳: 학생 '내 책장'(me.js — 내 것) · 선생님 현황판 '학생 책장 열쇠' 탭(teacher.js — 고른 학생 것)
// 서버에 새로 쓰는 것은 없다(읽기만). 사진은 그 자리에서 다시 그린다(snap.js · 웹앱은 appsnap.js).
import { esc, toast, pad2 } from './common.js';
import { SUBJECTS, subjectOf } from './subjects.js';
import { buildModel, answerKey } from './blocks.js';
import { snapSheet } from './snap.js';
import { snapApp } from './appsnap.js';
import { bundleWorkbookBytes, saveBytes, zipFiles } from './export.js';

const STYLE = `
.bd-wrap{position:fixed;inset:0;z-index:30;background:rgba(40,30,20,.45);overflow:auto;padding:16px;-webkit-overflow-scrolling:touch}
.bd{max-width:860px;margin:0 auto;background:var(--card,#fffdf6);border:3px solid var(--line,#e3d8c4);border-radius:26px;overflow:hidden}
.bd-h{background:#2f3b52;color:#fff;padding:16px 20px;display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap}
.bd-h h2{margin:0;font-family:Jua,sans-serif;font-weight:400;font-size:clamp(24px,4.5vw,32px)}
.bd-h small{opacity:.85}
.bd-h .x{border:0;border-radius:999px;background:rgba(255,255,255,.22);color:#fff;min-width:44px;min-height:44px;font-size:22px}
.bd-b{padding:16px 20px 22px}
.bd-step{font-family:Jua,sans-serif;font-size:20px;margin:6px 0 10px}
.bd-who{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:0 0 14px}
.bd-who select{font-size:17px;min-height:44px;border-radius:12px;padding:4px 10px}
.bd-subj{border:2px solid var(--line,#e3d8c4);border-radius:18px;margin:0 0 10px;overflow:hidden;background:var(--bg,#fbf6ea)}
.bd-subj>summary{list-style:none;display:flex;align-items:center;gap:10px;padding:10px 14px;cursor:pointer;min-height:52px;background:var(--c);color:#fff;font-family:Jua,sans-serif;font-size:20px}
.bd-subj>summary::-webkit-details-marker{display:none}
.bd-subj>summary .cnt{margin-left:auto;font-size:15px;opacity:.9}
.bd-subj>summary::after{content:'▾';font-size:16px;opacity:.85}
.bd-subj[open]>summary::after{content:'▴'}
.bd-unit{padding:8px 14px 10px;border-top:1px dashed var(--line,#e3d8c4)}
.bd-unit:first-of-type{border-top:0}
.bd-unit>label{font-family:Jua,sans-serif;font-size:17px;color:var(--c)}
.bd-ls{display:grid;gap:6px;margin:6px 0 0 4px}
.bd-l{display:flex;align-items:center;gap:10px;min-height:44px;padding:4px 10px;border-radius:12px;background:var(--card,#fff)}
.bd-l b{font-weight:700}
.bd-l .t{color:var(--mute,#6b5f4f);font-size:15px;flex:1;min-width:0}
.bd-tag{font-size:13px;border-radius:999px;padding:2px 9px;white-space:nowrap}
.bd-tag.done{background:#d8f2df;color:#1e6b34}.bd-tag.wip{background:#fff1c7;color:#8a5a00}.bd-tag.no{background:#eee;color:#666}
.bd input[type=checkbox]{width:24px;height:24px;flex:none;accent-color:#2f6b3a}
.bd-lay{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:4px 0 16px}
.bd-lay label{display:flex;gap:12px;align-items:center;border:3px solid var(--line,#e3d8c4);border-radius:18px;padding:12px;cursor:pointer;background:var(--card,#fff)}
.bd-lay label:has(input:checked){border-color:#2f6b3a;background:#eef8f0}
.bd-lay input{width:22px;height:22px}
.bd-lay .pic{display:flex;gap:3px;flex:none}
.bd-lay .pic.v{flex-direction:column}
.bd-lay .pic i{width:22px;height:30px;border-radius:3px;background:#2f3b52;opacity:.8}
.bd-lay .pic.v i{width:30px;height:15px}
.bd-lay span b{display:block;font-family:Jua,sans-serif;font-weight:400;font-size:18px}
.bd-lay span small{color:var(--mute,#6b5f4f)}
.bd-go{display:flex;gap:12px;align-items:center;flex-wrap:wrap;position:sticky;bottom:-22px;background:var(--card,#fffdf6);padding:12px 0 4px;border-top:2px solid var(--line,#e3d8c4)}
.bd-go button{min-height:54px;font-size:19px}
.bd-msg{color:var(--mute,#6b5f4f);font-size:15px}
.bd-opt{grid-template-columns:repeat(auto-fit,minmax(180px,1fr))}
.bd-all{display:flex;gap:8px;margin:0 0 10px;flex-wrap:wrap}
.bd-all button{border:2px solid var(--line,#e3d8c4);background:var(--card,#fff);border-radius:999px;min-height:40px;padding:4px 14px;font-size:15px}
@media (max-width:560px){.bd-lay{grid-template-columns:1fr}.bd-wrap{padding:8px}}
`;

/* 자연스러운 순서(숫자는 숫자대로: 2차시 < 10차시) */
const nat = (a, b) => String(a || '').localeCompare(String(b || ''), 'ko', { numeric: true });
async function catalog() {
  const r = await fetch('sheets/catalog.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error('학습지 목록을 불러오지 못했어요');
  const list = await r.json();
  const so = n => { const i = SUBJECTS.findIndex(s => s.name === n); return i < 0 ? 99 : i; };
  return list.slice().sort((a, b) => so(a.subject) - so(b.subject) || (a.grade || 0) - (b.grade || 0) || (a.semester || 0) - (b.semester || 0) || nat(a.unit, b.unit) || nat(a.lesson, b.lesson) || nat(a.added, b.added));
}

/* 한 차시의 사진 — data: {A} (쓰던 상태) · {sub:{answers,draws,done,scores}} (제출 기록) · null (빈 학습지) */
export async function lessonImages(sheet, data, who, onStep) {
  const model = buildModel(sheet);
  if (model.app) return snapApp(sheet, (data && data.A && data.A._app) || null, who, onStep);
  if (data && data.A) {
    const A = data.A, ans = {}, draws = {};
    model.cols.forEach(c => ans[c.id] = c.val(A));
    model.cols.filter(c => c.draw).forEach(c => draws[c.id] = A[c.id] || '');
    return snapSheet(sheet, model, { ans, draws, who, done: model.doneRate(A) + '%', scores: model.scores(A) });
  }
  if (data && data.sub) {
    const r = data.sub;
    const sc = model.scores({}).map(d => { const [g, m] = String((r.scores || {})[d.key] || '0/0').split('/').map(Number); return { ...d, got: g || 0, max: m || 0 }; });
    return snapSheet(sheet, model, { ans: r.answers || {}, draws: r.draws || {}, who, done: r.done, scores: sc });
  }
  return snapSheet(sheet, model, { ans: {}, draws: {}, who, done: '빈 학습지', scores: [] });
}

/* 쪽(사진)마다 답 쓰는 칸 문항 — json: 사진 이름(탭 이름)으로 그 탭 문항을 첫 쪽에, 웹앱: 모든 칸을 첫 쪽에 */
function pageQuestions(sheet, images) {
  const model = buildModel(sheet), out = images.map(() => []);
  if (model.app) { out[0] = model.cols.map(c => String(c.label || c.id)); return out; }
  const done = new Set();
  (sheet.tabs || []).forEach(tab => {
    const k = images.findIndex(im => String(im.name || '') === tab.name || String(im.name || '').startsWith(tab.name + ' '));
    if (k < 0 || done.has(tab.id)) return; done.add(tab.id);
    out[k] = model.cols.filter(c => c.tab === tab.id && !c.draw && !c.audio).map(c => String(c.label || c.id).replace(/\s+/g, ' '));
  });
  return out;
}

/**
 * 묶어 받기 창
 * @param o.blank      (선생님) 빈 학습지·정답지 받기 — 학생 없이, 그림 고르기(빈/정답)
 * @param o.pick       처음에 골라 둘 학습지 id 목록
 * @param o.title      창 제목 옆 작은 글
 * @param o.students   (선생님) [{cls, num, name}] — 있으면 위에 학생 고르기
 * @param o.who        (학생) {cls, num, name}
 * @param o.status     async (who, catalogList) => {id: 'done'|'wip'} — 표시용(없으면 '아직')
 * @param o.load       async (who, id) => data (lessonImages 의 data)
 */
export async function openBundle(o) {
  if (!document.getElementById('bd-css')) { const st = document.createElement('style'); st.id = 'bd-css'; st.textContent = STYLE; document.head.append(st); }
  let list;
  try { list = await catalog(); } catch (e) { toast(e.message); return; }
  const w = document.createElement('div'); w.className = 'bd-wrap';
  document.body.append(w);
  let who = o.who || (o.students && o.students[0]) || null, stat = {}, busy = false;
  const lay = () => { try { return localStorage.getItem('ws:bundle:lay') === 'h' ? 'h' : 'v'; } catch (e) { return 'v'; } };
  const pref = (k, d) => { try { return localStorage.getItem('ws:bundle:' + k) || d; } catch (e) { return d; } };
  const radio = (name, val, opts) => `<div class="bd-lay bd-opt">${opts.map(([v, b, sm]) => `<label><input type="radio" name="${name}" value="${v}"${val === v ? ' checked' : ''}><span><b>${b}</b><small>${sm}</small></span></label>`).join('')}</div>`;
  // 과목 → 단원(학년-학기 · 단원) → 차시
  const groups = [];
  list.forEach(s => {
    let g = groups.find(x => x.subject === s.subject); if (!g) groups.push(g = { subject: s.subject, sub: subjectOf(s.subject), units: [] });
    const uk = `${s.grade || ''}-${s.semester || ''}|${s.unit || '기타'}`;
    let u = g.units.find(x => x.k === uk); if (!u) g.units.push(u = { k: uk, label: `${s.grade ? s.grade + '-' + s.semester + ' · ' : ''}${s.unit || '기타'}`, items: [] });
    u.items.push(s);
  });
  const tag = id => stat[id] === 'done' ? '<span class="bd-tag done">✅ 냄</span>' : stat[id] === 'wip' ? '<span class="bd-tag wip">✏️ 쓰는 중</span>' : '<span class="bd-tag no">빈 학습지</span>';
  function paint(keep) {
    const picked = keep || new Set(o.pick || []);
    w.innerHTML = `<div class="bd" role="dialog" aria-modal="true" aria-label="학습지 묶어 받기">
      <div class="bd-h"><div><h2>📚 학습지 묶어 받기</h2><small>${esc(o.title || '')}</small></div><button type="button" class="x" data-bd="close" aria-label="닫기">✕</button></div>
      <div class="bd-b">
        ${o.students ? `<div class="bd-who"><b>누구의 학습지?</b><select id="bdWho">${o.students.map((s, i) => `<option value="${i}"${who && s.cls === who.cls && s.num === who.num ? ' selected' : ''}>${s.cls}반 ${s.num}번 ${esc(s.name || '')}</option>`).join('')}</select><span class="bd-msg" id="bdWhoMsg"></span></div>` : ''}
        <div class="bd-step">① 받을 학습지 고르기 <span class="bd-msg">과목 전체 · 단원 · 차시 마음대로</span></div>
        <div class="bd-all"><button type="button" data-bd="all">모두 고르기</button><button type="button" data-bd="none">모두 풀기</button><button type="button" data-bd="mine">✅ 낸 것·쓰는 중만</button></div>
        ${groups.map((g, gi) => `<details class="bd-subj" style="--c:${g.sub.main}"${groups.length <= 2 || g.units.some(u => u.items.some(x => picked.has(x.id))) ? ' open' : ''}>
          <summary><input type="checkbox" data-g="${gi}" aria-label="${esc(g.subject)} 전체"> ${esc(g.subject)} <span class="cnt" data-gc="${gi}"></span></summary>
          ${g.units.map((u, ui) => `<div class="bd-unit"><label><input type="checkbox" data-u="${gi}.${ui}"> ${esc(u.label)} 전체</label>
            <div class="bd-ls">${u.items.map(s => `<label class="bd-l"><input type="checkbox" data-id="${esc(s.id)}"${picked.has(s.id) ? ' checked' : ''}><b>${esc(s.lesson || '')}</b><span class="t">${esc(s.title || '')}${s.type === 'app' ? ' · 앱' : ''}</span>${tag(s.id)}</label>`).join('')}</div></div>`).join('')}
        </details>`).join('')}
        <div class="bd-step" style="margin-top:16px">② 쪽 놓는 방향 <span class="bd-msg">과목마다 엑셀 하나 · 한 차시 = 시트 하나, 그 안에 쪽 사진</span></div>
        <div class="bd-lay">
          <label><input type="radio" name="bdLay" value="v"${lay() === 'v' ? ' checked' : ''}><span class="pic v"><i></i><i></i><i></i></span><span><b>세로로 이어서</b><small>아래로 내리며 보기</small></span></label>
          <label><input type="radio" name="bdLay" value="h"${lay() === 'h' ? ' checked' : ''}><span class="pic"><i></i><i></i><i></i></span><span><b>가로로 나란히</b><small>옆으로 넘기며 보기</small></span></label>
        </div>
        <div class="bd-step">③ 시트 나누기</div>
        ${radio('bdSplit', pref('split', 'lesson'), [['lesson', '차시마다 시트', '한 차시 = 시트 하나'], ['page', '쪽마다 시트', '학습지 한 쪽 = 시트 하나'], ['one', '한 시트에 모두', '고른 차시를 한 시트에 이어서']])}
        <div class="bd-step">④ 넘버스에서 쓰기</div>
        ${radio('bdTable', pref('table', 'yes'), [['yes', '답 쓰는 칸 넣기', '쪽마다 번호·문항·답 표 — 넘버스에서 바로 써요'], ['no', '그림만', '학습지 그림만 넣어요']])}
        ${o.blank ? `<div class="bd-step">⑤ 그림</div>${radio('bdKey', pref('key', 'blank'), [['blank', '빈 학습지', '학생에게 나눠 줄 것'], ['key', '정답 채운 학습지', '선생님용 정답지 (웹앱은 빈 그림)']])}` : ''}
        <div class="bd-go"><button class="btn hot" type="button" data-bd="go" id="bdGo">📥 내려받기</button><span class="bd-msg" id="bdMsg"></span></div>
      </div></div>`;
    sync();
  }
  const boxes = () => [...w.querySelectorAll('[data-id]')];
  function sync() {
    const n = boxes().filter(b => b.checked).length;
    groups.forEach((g, gi) => {
      const ids = g.units.flatMap(u => u.items.map(s => s.id)), on = ids.filter(id => w.querySelector(`[data-id="${CSS.escape(id)}"]`).checked).length;
      const gb = w.querySelector(`[data-g="${gi}"]`); gb.checked = on === ids.length; gb.indeterminate = on > 0 && on < ids.length;
      w.querySelector(`[data-gc="${gi}"]`).textContent = on ? `${on} / ${ids.length}차시` : `${ids.length}차시`;
      g.units.forEach((u, ui) => { const on2 = u.items.filter(s => w.querySelector(`[data-id="${CSS.escape(s.id)}"]`).checked).length, ub = w.querySelector(`[data-u="${gi}.${ui}"]`); ub.checked = on2 === u.items.length; ub.indeterminate = on2 > 0 && on2 < u.items.length; });
    });
    const go = w.querySelector('#bdGo'); go.disabled = !n || busy; go.textContent = n ? `📥 ${n}차시 내려받기` : '📥 학습지를 골라 주세요';
  }
  async function loadStat() {
    stat = {};
    const m = w.querySelector('#bdWhoMsg'); if (m) m.textContent = '불러오는 중…';
    try { stat = (o.status && who) ? (await o.status(who, list)) || {} : {}; } catch (e) { console.warn(e); }
    const keep = new Set(boxes().filter(b => b.checked).map(b => b.dataset.id));
    paint(keep);
  }
  w.addEventListener('click', async e => {
    if (e.target === w && !busy) { w.remove(); return; }
    const b = e.target.closest('[data-bd]'); if (!b) return;
    const k = b.dataset.bd;
    if (k === 'close') { if (!busy) w.remove(); return; }
    if (k === 'all' || k === 'none') { boxes().forEach(x => x.checked = k === 'all'); sync(); return; }
    if (k === 'mine') { boxes().forEach(x => x.checked = !!stat[x.dataset.id]); sync(); return; }
    if (k === 'go') await run();
  });
  w.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'bdWho') { who = o.students[+t.value]; loadStat(); return; }
    if (t.name === 'bdLay') { try { localStorage.setItem('ws:bundle:lay', t.value); } catch (x) { } return; }
    if (t.name === 'bdSplit' || t.name === 'bdTable' || t.name === 'bdKey') { try { localStorage.setItem('ws:bundle:' + t.name.slice(2).toLowerCase(), t.value); } catch (x) { } return; }
    if (t.dataset.g != null) groups[+t.dataset.g].units.forEach(u => u.items.forEach(s => { w.querySelector(`[data-id="${CSS.escape(s.id)}"]`).checked = t.checked; }));
    if (t.dataset.u != null) { const [gi, ui] = t.dataset.u.split('.').map(Number); groups[gi].units[ui].items.forEach(s => { w.querySelector(`[data-id="${CSS.escape(s.id)}"]`).checked = t.checked; }); }
    sync();
  });
  // summary 안 체크칸을 눌러도 접혔다 펴지지 않게
  w.addEventListener('click', e => { if (e.target.matches('summary input')) e.stopPropagation(); }, true);

  async function run() {
    if (busy || !who) return;
    const ids = boxes().filter(x => x.checked).map(x => x.dataset.id);
    if (!ids.length) return;
    busy = true; sync();
    const msg = w.querySelector('#bdMsg'), layout = (w.querySelector('[name="bdLay"]:checked') || {}).value || 'v';
    const val = n => (w.querySelector(`[name="${n}"]:checked`) || {}).value;
    const split = val('bdSplit') || 'lesson', table = val('bdTable') !== 'no', key = o.blank && val('bdKey') === 'key';
    const parts = [], bad = [];
    try {
      for (let i = 0; i < ids.length; i++) {
        const meta = list.find(s => s.id === ids[i]);
        const step = t => { msg.textContent = `${i + 1}/${ids.length} ${meta.lesson || ''} · ${t || '사진 만드는 중…'}`; };
        step();
        try {
          const r = await fetch(`sheets/${ids[i]}.json`, { cache: 'no-cache' }); if (!r.ok) throw new Error('학습지를 못 불러옴');
          const sheet = await r.json();
          const data = o.blank ? (key && sheet.type !== 'app' ? { A: answerKey(sheet) } : null) : await o.load(who, ids[i]).catch(err => { console.warn(err); return null; });
          const images = await lessonImages(sheet, data, o.blank ? { cls: '', num: '', name: '' } : who, step);
          const kind = o.blank ? (key && sheet.type !== 'app' ? '정답 채운 학습지 (선생님용)' : '빈 학습지') : data && (data.A || data.sub) ? (stat[ids[i]] === 'done' ? '내 답 (낸 것)' : '내 답 (쓰는 중)') : '빈 학습지';
          const qs = table ? pageQuestions(sheet, images) : [];
          parts.push({
            subj: sheet.subject || '기타',
            tab: `${subjectOf(sheet.subject).mark}${sheet.grade ? sheet.grade + '-' + sheet.semester : ''} ${sheet.lesson || sheet.title}${sheet.type === 'app' ? ' 앱' : ''}`,
            title: `${sheet.subject} ${sheet.grade ? sheet.grade + '-' + sheet.semester + ' · ' : ''}${sheet.unit || ''} · ${sheet.lesson || ''} · ${sheet.title || ''}`,
            note: o.blank ? `반 (      )   번호 (      )   이름 (                )   · ${kind} · ${images.length}쪽` : `${who.cls}반 ${who.num}번 ${who.name || ''} · ${kind} · ${images.length}쪽`,
            images, qs
          });
        } catch (err) { console.warn(err); bad.push(meta.lesson || meta.title); }
      }
      if (!parts.length) throw new Error('사진을 하나도 만들지 못했어요');
      // 과목마다 엑셀 하나(2026-12-19). 과목이 여럿이면 아이패드 사파리가 여러 파일을 한꺼번에 못 받아서 zip 하나로 묶는다
      msg.textContent = '엑셀 파일로 묶는 중…';
      const head = o.blank ? (key ? '정답학습지' : '빈학습지') : `${who.cls}반${pad2(who.num)}번_${who.name || ''}_학습지묶음`, clean = n => n.replace(/[\\/:*?"<>|]/g, '');
      const groups = [];
      parts.forEach(pt => { let g = groups.find(x => x.subj === pt.subj); if (!g) groups.push(g = { subj: pt.subj, parts: [] }); g.parts.push(pt); });
      const files = [];
      for (const g of groups) files.push([clean(`${head}_${g.subj}_${g.parts.length}차시.xlsx`), await bundleWorkbookBytes(g.parts, { layout, split, table })]);
      const ok = files.length === 1 ? saveBytes(files[0][1], files[0][0])
        : saveBytes(zipFiles(files), clean(`${head}_${groups.map(g => g.subj).join('·')}_과목별${files.length}개.zip`), 'application/zip');
      if (ok) toast((files.length > 1 ? `과목마다 엑셀 하나씩, ${files.length}개를 zip 으로 받았어요.` : `${parts.length}차시를 엑셀 하나로 받았어요.`) + (bad.length ? ` (${bad.join(', ')}은 사진을 못 만들어 뺐어요)` : ''));
      msg.textContent = bad.length ? `빠진 차시: ${bad.join(', ')}` : (files.length > 1 ? '다 됐어요! 파일 앱 → 다운로드에서 zip 을 누르면 과목별 엑셀이 나와요.' : '다 됐어요! 파일 앱 → 다운로드에서 넘버스로 열어요.');
    } catch (err) { console.warn(err); msg.textContent = err.message || '만들지 못했어요. 다시 눌러 주세요.'; }
    busy = false; sync();
  }
  paint();
  loadStat();
}
