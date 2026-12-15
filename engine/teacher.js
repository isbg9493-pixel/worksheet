// 선생님 현황판
// 상태 흐름: 로그인 확인 → 학습지 고르기 → 실시간 제출 현황(열기/닫기, 번호판, 학생 답) → 엑셀/삭제
import { $, $$, esc, toast, ask, CONFIG, hasFirebase, firebase, isTeacher, loadCatalog, loadSheet, applyTheme, readLS, writeLS, timeStr } from './common.js';
import { buildModel } from './blocks.js';
import { SUBJECTS, subjectOf } from './subjects.js';
import { classWorkbook, readStudentFiles, saveWB } from './export.js';

let fb = null, user = null, catalog = [], sheet = null, model = null, subj = null;
let subs = {}, closed = false, unsub = [], selKey = null;

init();

async function init() {
  catalog = await loadCatalog();
  const last = readLS('ws:t:sheet');
  const lastC = catalog.find(c => c.id === last) || catalog[catalog.length - 1];
  subj = lastC ? subjectOf(lastC.subject).name : SUBJECTS[0].name;
  fillPicker(lastC && lastC.id);
  $('#pick').onchange = () => { writeLS('ws:t:sheet', $('#pick').value); openSheet(); };
  $('#subPick').onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; subj = b.dataset.s; fillPicker(); writeLS('ws:t:sheet', $('#pick').value); openSheet(); };
  bind();
  await openSheet();

  if (!hasFirebase) {
    $('#acctText').textContent = '서버 연결 전';
    offNote('아직 Firebase가 연결되지 않았어요. 지금은 아래 "학생 엑셀 파일로 모으기"만 쓸 수 있어요. (README의 설정 순서를 따라 engine/firebase-config.js를 채우면 실시간 현황판이 켜져요.)');
    return;
  }
  fb = await firebase();
  if (!fb) { $('#acctText').textContent = '서버 연결 실패'; offNote('Firebase에 연결하지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.'); return; }
  fb.A.onAuthStateChanged(fb.auth, u => { user = u; paintAcct(); startLive(); });
}

function fillPicker(keep) {
  const n = name => catalog.filter(c => subjectOf(c.subject).name === name).length;
  $('#subPick').innerHTML = SUBJECTS.map(x => `<button type="button" data-s="${x.name}" class="${x.name === subj ? 'sel' : ''}" style="--c:${x.main}">${x.name} ${n(x.name)}</button>`).join('');
  const list = catalog.filter(c => subjectOf(c.subject).name === subj).slice().reverse();
  $('#pick').innerHTML = list.length ? list.map(c => `<option value="${esc(c.id)}">${esc(`${c.grade}-${c.semester} ${c.unit} · ${c.lesson} · ${c.title}`)}</option>`).join('') : '<option value="">이 과목은 아직 학습지가 없어요</option>';
  if (keep && list.some(c => c.id === keep)) $('#pick').value = keep;
}

function offNote(msg) { const n = $('#offNote'); n.hidden = false; n.textContent = msg; }

function paintAcct() {
  const t = isTeacher(user);
  $('#loginCard').hidden = t; $('#logout').hidden = !(user && !user.isAnonymous);
  $('#acctText').textContent = t ? user.email : (user && !user.isAnonymous ? `${user.email} (선생님 계정 아님)` : '로그인 전');
  $('#live').hidden = !t || !sheet;
  if (user && !user.isAnonymous && !t) offNote(`이 계정(${user.email})은 현황판을 볼 수 없어요. firebase-config.js와 보안 규칙에 적은 선생님 계정으로 로그인해 주세요.`);
  else if (t) $('#offNote').hidden = true;
}

async function openSheet() {
  const id = $('#pick').value; selKey = null; $('#detail').hidden = true;
  unsub.forEach(f => f()); unsub = []; subs = {};
  if (!id) { sheet = null; $('#live').hidden = true; $('#pickInfo').textContent = ''; applyTheme(null, subj); return; }
  try { sheet = await loadSheet(id); } catch (e) { toast(e.message); return; }
  model = buildModel(sheet); applyTheme(sheet.theme, sheet.subject);
  $('#pickInfo').textContent = `${sheet.unit} · ${sheet.goal || ''} · 문항 ${model.cols.length}개`;
  const url = new URL('sheet.html', location.href); url.search = '?id=' + sheet.id;
  $('#url').textContent = url.href;
  const cls = readLS('ws:t:cls') || sheet.defaultClass || 1;
  fillClassSelect(cls);
  $('#size').value = readLS('ws:t:size') || 18;
  $('#live').hidden = !isTeacher(user);
  startLive();
}

/* ---------- 실시간 ---------- */
function startLive() {
  unsub.forEach(f => f()); unsub = []; subs = {}; paintBoard();
  if (!fb || !isTeacher(user) || !sheet) return;
  const D = fb.D;
  unsub.push(D.onValue(D.ref(fb.db, `subs/${sheet.id}`), s => { subs = s.val() || {}; fillClassSelect($('#cls').value); paintBoard(); if (selKey) paintDetail(); }, e => toast('제출 목록을 읽지 못했어요: ' + e.message)));
  unsub.push(D.onValue(D.ref(fb.db, `state/${sheet.id}/closed`), s => { closed = s.val() === true; paintToggle(); }, () => { }));
}
function paintToggle() { const b = $('#toggle'); b.className = 'pill ' + (closed ? 'shut' : 'open'); b.textContent = closed ? '제출 닫힘 (눌러서 열기)' : '제출 받는 중 (눌러서 닫기)'; }

function fillClassSelect(keep) {
  const set = new Set(Object.values(subs).map(r => +r.cls).filter(Boolean));
  set.add(+keep || +sheet?.defaultClass || 1);
  $('#cls').innerHTML = [...set].sort((a, b) => a - b).map(c => `<option value="${c}">${c}반</option>`).join('');
  $('#cls').value = String(+keep || [...set][0]);
}

const recs = () => Object.entries(subs).map(([k, r]) => ({ key: k, ...r }));
function paintBoard() {
  const cls = +$('#cls').value, size = Math.max(1, Math.min(40, +$('#size').value || 18));
  const mine = recs().filter(r => +r.cls === cls), byNum = {};
  mine.forEach(r => byNum[r.num] = r);
  const nums = [...new Set([...Array.from({ length: size }, (_, i) => i + 1), ...mine.map(r => +r.num)])].sort((a, b) => a - b);
  $('#board').innerHTML = nums.map(n => {
    const r = byNum[n];
    return r ? `<button type="button" class="tile on${selKey === r.key ? ' sel' : ''}" data-key="${esc(r.key)}"><b>${n}</b>${esc(r.name)}<small>${esc(r.done || '')} · ${r.count || 1}회 · ${esc(timeStr(r.lastAt))}</small></button>`
      : `<div class="tile"><b>${n}</b><small>미제출</small></div>`;
  }).join('');
  $('#count').textContent = mine.length; $('#countOf').textContent = `/ ${size}명 제출`;
}

function paintDetail() {
  const r = subs[selKey], d = $('#detail');
  if (!r) { d.hidden = true; selKey = null; return; }
  d.hidden = false;
  const ans = r.answers || {};
  const sc = model.scores({}).map(s => `${esc(s.label)} ${esc((r.scores || {})[s.key] || '-')}`).join(' · ');
  d.innerHTML = `<div class="row" style="justify-content:space-between"><h3 style="margin:0">${r.cls}반 ${r.num}번 ${esc(r.name)}</h3><button class="btn alt" type="button" id="closeDetail">닫기</button></div>
    <p class="hint">완성도 ${esc(r.done || '')} · ${r.count || 1}번 제출 · 처음 ${esc(timeStr(r.firstAt))} · 마지막 ${esc(timeStr(r.lastAt))}<br>${sc}</p>
    <div style="overflow-x:auto"><table class="ans"><thead><tr><th>영역</th><th>문항</th><th>답</th><th></th></tr></thead><tbody>
    ${model.cols.map(c => { const v = ans[c.id] ?? ''; const m = c.mark && !c.filled && v ? c.mark(ans) : ''; return `<tr><td>${esc(c.sec)}</td><td>${esc(c.label)}</td><td>${esc(v)}</td><td class="${m === 'O' ? 'o' : m === 'X' ? 'x' : ''}">${m}</td></tr>`; }).join('')}
    </tbody></table></div>
    <p><button class="btn alt" type="button" id="unlock">이 학생 제출 삭제 (다른 기기에서 다시 내게 하기)</button></p>`;
}

/* ---------- 이벤트 ---------- */
function bind() {
  $('#login').onclick = async () => {
    const p = new fb.A.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' });
    try { await fb.A.signInWithPopup(fb.auth, p); }
    catch (e) {
      if (/popup/i.test(e.code || '')) { try { await fb.A.signInWithRedirect(fb.auth, p); } catch (x) { toast('로그인하지 못했어요.'); } }
      else if (!/cancelled|closed/i.test(e.code || '')) toast('로그인하지 못했어요: ' + (e.code || e.message));
    }
  };
  $('#logout').onclick = async () => { if (!fb) return; if (!(await ask('로그아웃할까요?', '로그아웃'))) return; await fb.A.signOut(fb.auth); toast('로그아웃했어요.'); };
  $('#cls').onchange = () => { writeLS('ws:t:cls', $('#cls').value); selKey = null; $('#detail').hidden = true; paintBoard(); };
  $('#size').oninput = () => { writeLS('ws:t:size', $('#size').value); paintBoard(); };
  $('#toggle').onclick = async () => {
    try { await fb.D.set(fb.D.ref(fb.db, `state/${sheet.id}/closed`), !closed); toast(!closed ? '제출을 닫았어요.' : '제출을 열었어요.'); }
    catch (e) { toast('바꾸지 못했어요: ' + e.message); }
  };
  $('#copy').onclick = async () => { try { await navigator.clipboard.writeText($('#url').textContent); toast('주소를 복사했어요.'); } catch (e) { toast('복사하지 못했어요. 주소를 길게 눌러 복사해 주세요.'); } };
  $('#qr').onclick = showQR;
  $('#board').onclick = e => { const t = e.target.closest('[data-key]'); if (!t) return; selKey = t.dataset.key; paintBoard(); paintDetail(); $('#detail').scrollIntoView({ behavior: 'smooth' }); };
  $('#detail').onclick = async e => {
    if (e.target.closest('#closeDetail')) { selKey = null; $('#detail').hidden = true; paintBoard(); return; }
    if (e.target.closest('#unlock')) {
      const r = subs[selKey]; if (!r) return;
      if (!(await ask(`${r.cls}반 ${r.num}번 ${r.name}의 제출을 지울까요?\n지우면 그 학생이 어느 기기에서든 다시 제출할 수 있어요. 학생 기기에 쓴 답은 그대로 남아요.`, '지우기'))) return;
      try { await fb.D.remove(fb.D.ref(fb.db, `subs/${sheet.id}/${selKey}`)); selKey = null; toast('지웠어요.'); } catch (x) { toast('지우지 못했어요: ' + x.message); }
    }
  };
  $('#xlsxCls').onclick = () => exportRecs(recs().filter(r => +r.cls === +$('#cls').value), `${$('#cls').value}반`);
  $('#xlsxAll').onclick = () => exportRecs(recs(), '전체');
  $('#wipe').onclick = async () => {
    const n = recs().length; if (!n) return toast('지울 제출이 없어요.');
    if (!(await ask(`「${sheet.title}」 제출 ${n}개를 모두 지울까요?\n먼저 엑셀로 받아 두는 걸 권해요.`, '다음'))) return;
    if (!(await ask('정말 지울까요? 되돌릴 수 없어요.', '모두 지우기'))) return;
    try { await fb.D.remove(fb.D.ref(fb.db, `subs/${sheet.id}`)); toast('모두 지웠어요.'); } catch (x) { toast('지우지 못했어요: ' + x.message); }
  };
  let merged = [];
  $('#files').onchange = async e => {
    if (!sheet) return;
    const { recs: r, bad } = await readStudentFiles(e.target.files, sheet.id);
    merged = r;
    $('#mergeMsg').textContent = `${r.length}명 파일을 읽었어요.` + (bad.length ? ` 빠진 파일: ${bad.join(', ')}` : '');
    $('#merge').disabled = !r.length;
  };
  $('#merge').onclick = () => exportRecs(merged, `파일${merged.length}명`);
}

function exportRecs(list, tag) {
  if (!list.length) return toast('받을 제출이 없어요.');
  const defs = model.scores({}).map(s => ({ key: s.key, label: s.label }));
  const wb = classWorkbook(sheet, model, list, defs);
  if (saveWB(wb, `${sheet.lesson}_${sheet.title}_${tag}.xlsx`.replace(/[\\/:*?"<>|]/g, ''))) toast('엑셀 파일을 받았어요.');
}

function showQR() {
  const w = document.createElement('div'); w.className = 'qrwrap';
  w.innerHTML = `<div><h2>${esc(sheet.title)}</h2><div id="qrBox"></div><p style="font-size:20px">아이패드 카메라로 찍어서 들어와요 · 화면을 누르면 닫혀요</p></div>`;
  w.onclick = () => w.remove();
  document.body.append(w);
  if (typeof qrcode === 'undefined') { $('#qrBox').textContent = $('#url').textContent; return; }
  const q = qrcode(0, 'M'); q.addData($('#url').textContent); q.make();
  $('#qrBox').innerHTML = q.createSvgTag({ cellSize: 8, margin: 2, scalable: true });
}
