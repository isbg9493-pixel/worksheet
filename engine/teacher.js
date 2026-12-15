// 선생님 현황판
// 상태 흐름: 로그인 확인 → [제출 현황] 학습지 고르기 → 실시간 번호판(열기/닫기) → 학생 답·도장 → 엑셀/삭제
//                       → [학생 열쇠] 명단 입력 → 열쇠 발급/재발급 → QR 카드 인쇄
import { $, $$, esc, toast, ask, CONFIG, hasFirebase, firebase, isTeacher, loadCatalog, loadSheet, applyTheme, readLS, writeLS, timeStr } from './common.js';
import { buildModel } from './blocks.js';
import { SUBJECTS, subjectOf } from './subjects.js';
import { classWorkbook, readStudentFiles, saveWB } from './export.js';
import { newKey, showKey, shelfUrl } from './keys.js';
import { renderDrawing } from './draw.js';
import { showDoor, closeDoor } from './door.js';

const STAMPS = ['참 잘했어요', '최고예요', '정성 가득', '멋진 생각'];
let fb = null, user = null, catalog = [], sheet = null, model = null, subj = null;
let subs = {}, closed = false, unsub = [], sel = null, roster = {}, stampAll = {}, unRoster = null, unStamps = null, cur = 'subs';

init();

async function init() {
  catalog = await loadCatalog();
  const last = readLS('ws:t:sheet');
  const lastC = catalog.find(c => c.id === last) || catalog[catalog.length - 1];
  subj = lastC ? subjectOf(lastC.subject).name : SUBJECTS[0].name;
  fillPicker(lastC && lastC.id);
  $('#pick').onchange = () => { writeLS('ws:t:sheet', $('#pick').value); openSheet(); };
  $('#subPick').onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; subj = b.dataset.s; fillPicker(); writeLS('ws:t:sheet', $('#pick').value); openSheet(); };
  $('#kCls').value = readLS('ws:t:cls') || 1;
  bind();
  showTab(readLS('ws:t:tab') || 'subs');
  await openSheet();

  if (!hasFirebase) {
    showTab('subs'); $('#mergeBox').hidden = false; $('#toList').hidden = false;
    $('#acctText').textContent = '서버 연결 전';
    offNote('아직 Firebase가 연결되지 않았어요. 지금은 "학생 엑셀 파일로 모으기"만 쓸 수 있어요.');
    return;
  }
  fb = await firebase();
  if (!fb) { $('#loginCard').hidden = true; $('#acctText').textContent = '서버 연결 실패'; offNote('Firebase에 연결하지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.'); return; }
  fb.A.onAuthStateChanged(fb.auth, u => { user = u; paintAcct(); startLive(); watchRoster(); watchStamps(); });
}

function fillPicker(keep) {
  const n = name => catalog.filter(c => subjectOf(c.subject).name === name).length;
  $('#subPick').innerHTML = SUBJECTS.map(x => `<button type="button" data-s="${x.name}" class="${x.name === subj ? 'sel' : ''}" style="--c:${x.main}">${x.name} ${n(x.name)}</button>`).join('');
  const list = catalog.filter(c => subjectOf(c.subject).name === subj).slice().reverse();
  $('#pick').innerHTML = list.length ? list.map(c => `<option value="${esc(c.id)}">${esc(`${c.grade}-${c.semester} ${c.unit} · ${c.lesson} · ${c.title}`)}</option>`).join('') : '<option value="">이 과목은 아직 학습지가 없어요</option>';
  if (keep && list.some(c => c.id === keep)) $('#pick').value = keep;
}

function offNote(msg) { const n = $('#offNote'); n.hidden = false; n.textContent = msg; }

// 로그인 전에는 로그인 카드만. 선생님 계정이거나 서버 없는 파일 모드일 때만 나머지가 보임
const allowed = () => !hasFirebase || isTeacher(user);
let doorMsg = '';
async function googleLogin() {
  const p = new fb.A.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' });
  try {
    const c = await fb.A.signInWithPopup(fb.auth, p);
    if (!isTeacher(c.user)) { doorMsg = `${c.user.email}은(는) 선생님 계정이 아니에요.`; await fb.A.signOut(fb.auth); }
    return null;
  } catch (e) {
    if (/popup-blocked/i.test(e.code || '')) { try { await fb.A.signInWithRedirect(fb.auth, p); return null; } catch (x) { } }
    return /cancelled|closed/i.test(e.code || '') ? '' : '로그인하지 못했어요: ' + (e.code || e.message);
  }
}
function paintAcct() {
  const t = isTeacher(user);
  $('#loginCard').hidden = true;
  if (fb && !t) { showDoor({ mode: 'teacher', title: '선생님 현황판', sub: '제출 현황은 선생님만 볼 수 있어요', msg: doorMsg, onGoogle: googleLogin }); doorMsg = ''; }
  else closeDoor(); $('#logout').hidden = !(user && !user.isAnonymous);
  $('#acctText').textContent = t ? user.email : (user && !user.isAnonymous ? `${user.email} (선생님 계정 아님)` : '로그인 전');
  $('#tabs').hidden = !t;
  $('#live').hidden = !t || !sheet;
  $('#keysPane').hidden = !t || cur !== 'keys';
  $('#setupPane').hidden = !t || cur !== 'setup';
  $('#subsPane').hidden = !allowed() || cur !== 'subs';
  $('#mergeBox').hidden = !allowed();
  $('#toList').hidden = !allowed();
  if (t) checkRules();
  if (t) $('#offNote').hidden = true;
}

function showTab(t) {
  cur = t; writeLS('ws:t:tab', t);
  $$('#tabs button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === t)));
  $('#subsPane').hidden = t !== 'subs' || !allowed();
  $('#keysPane').hidden = t !== 'keys' || !isTeacher(user);
  $('#setupPane').hidden = t !== 'setup' || !isTeacher(user);
  if (t === 'keys') paintRoster();
  if (t === 'setup') loadRules();
}

async function openSheet() {
  const id = $('#pick').value; sel = null; $('#detail').hidden = true;
  unsub.forEach(f => f()); unsub = []; subs = {};
  if (!id) { sheet = null; $('#live').hidden = true; $('#pickInfo').textContent = ''; applyTheme(null, subj); return; }
  try { sheet = await loadSheet(id); } catch (e) { toast(e.message); return; }
  model = buildModel(sheet); applyTheme(sheet.theme, sheet.subject);
  $('#pickInfo').textContent = `${sheet.unit} · ${sheet.goal || ''} · 문항 ${model.cols.length}개`;
  const url = new URL('sheet.html', location.href); url.search = '?id=' + sheet.id; url.hash = '';
  $('#url').textContent = url.href;
  const pv = new URL(url.href); pv.searchParams.set('preview', '1'); $('#preview').href = pv.href;
  fillClassSelect(readLS('ws:t:cls') || sheet.defaultClass || 1);
  $('#size').value = readLS('ws:t:size') || 18;
  $('#live').hidden = !isTeacher(user);
  $('#gallery').hidden = !model.cols.some(c => c.draw);
  startLive();
}

/* ---------- 실시간 ---------- */
function startLive() {
  unsub.forEach(f => f()); unsub = []; subs = {}; paintBoard();
  if (!fb || !isTeacher(user) || !sheet) return;
  const D = fb.D;
  unsub.push(D.onValue(D.ref(fb.db, `subs/${sheet.id}`), s => { subs = s.val() || {}; fillClassSelect($('#cls').value); paintBoard(); if (sel) paintDetail(); }, e => toast('제출 목록을 읽지 못했어요: ' + e.message)));
  unsub.push(D.onValue(D.ref(fb.db, `state/${sheet.id}/closed`), s => { closed = s.val() === true; paintToggle(); }, () => { }));
}
function watchRoster() {
  if (unRoster) unRoster(); unRoster = null;
  if (!fb || !isTeacher(user)) return;
  unRoster = fb.D.onValue(fb.D.ref(fb.db, 'roster'), s => { roster = s.val() || {}; paintBoard(); if (cur === 'keys') paintRoster(); }, () => { });
}
function watchStamps() {
  if (unStamps) unStamps(); unStamps = null;
  if (!fb || !isTeacher(user)) return;
  unStamps = fb.D.onValue(fb.D.ref(fb.db, 'stamps'), s => { stampAll = s.val() || {}; paintBoard(); if (sel) paintDetail(); }, () => { });
}
function paintToggle() { const b = $('#toggle'); b.className = 'pill ' + (closed ? 'shut' : 'open'); b.textContent = closed ? '제출 닫힘 (눌러서 열기)' : '제출 받는 중 (눌러서 닫기)'; }

function fillClassSelect(keep) {
  const set = new Set([...Object.values(subs).map(r => +r.cls), ...Object.keys(roster).map(Number)].filter(Boolean));
  set.add(+keep || +(sheet && sheet.defaultClass) || 1);
  $('#cls').innerHTML = [...set].sort((a, b) => a - b).map(c => `<option value="${c}">${c}반</option>`).join('');
  $('#cls').value = String(+keep || [...set][0]);
}

// slot = '반-번호', key = 학생 책장 열쇠
const recs = () => Object.entries(subs).map(([slot, r]) => ({ ...r, slot }));
const stampOf = r => r && r.key && stampAll[r.key] ? stampAll[r.key][sheet.id] : null;
function paintBoard() {
  if (!sheet) return;
  const cls = +$('#cls').value, ros = roster[cls] || {};
  const rosN = Object.keys(ros).map(Number);
  const size = Math.max(1, Math.min(40, +$('#size').value || 18));
  const mine = recs().filter(r => +r.cls === cls), byNum = {};
  mine.forEach(r => byNum[r.num] = r);
  const nums = [...new Set([...Array.from({ length: Math.max(size, rosN.length ? Math.max(...rosN) : 0) }, (_, i) => i + 1), ...mine.map(r => +r.num)])].sort((a, b) => a - b);
  $('#board').innerHTML = nums.map(n => {
    const r = byNum[n], nm = r ? r.name : (ros[n] && ros[n].name) || '';
    if (!r) return `<div class="tile"><b>${n}</b>${esc(nm)}<small>미제출</small></div>`;
    const st = stampOf(r);
    return `<button type="button" class="tile on${sel === r.slot ? ' sel' : ''}" data-slot="${esc(r.slot)}"><b>${n}</b>${esc(nm)}<small>${esc(r.done || '')} · ${r.count || 1}회 · ${esc(timeStr(r.lastAt))}</small>${st ? `<span class="tstamp">${esc(st.stamp)}</span>` : ''}</button>`;
  }).join('');
  $('#count').textContent = mine.length; $('#countOf').textContent = `/ ${nums.length}명 제출`;
}

function paintDetail() {
  const r = subs[sel], d = $('#detail');
  if (!r) { d.hidden = true; sel = null; return; }
  d.hidden = false;
  const ans = r.answers || {}, st = stampOf({ ...r });
  const sc = model.scores({}).map(s => `${esc(s.label)} ${esc((r.scores || {})[s.key] || '-')}`).join(' · ');
  d.innerHTML = `<div class="row" style="justify-content:space-between"><h3 style="margin:0">${r.cls}반 ${r.num}번 ${esc(r.name)}</h3><button class="btn alt" type="button" id="closeDetail">닫기</button></div>
    <p class="hint">완성도 ${esc(r.done || '')} · ${r.count || 1}번 제출 · 처음 ${esc(timeStr(r.firstAt))} · 마지막 ${esc(timeStr(r.lastAt))}<br>${sc}</p>
    ${r.key ? `<div class="stampEd">
      <div class="row"><span class="jua" style="font-size:18px">도장</span>${STAMPS.map(s => `<button type="button" class="stp${st && st.stamp === s ? ' on' : ''}" data-stamp="${esc(s)}">${esc(s)}</button>`).join('')}</div>
      <div class="row" style="margin-top:8px"><input class="t" id="cmt" maxlength="100" placeholder="한 줄 코멘트 (학생 책장에 보여요)" value="${esc(st ? st.comment || '' : '')}" style="flex:1 1 260px"><button class="btn" type="button" id="saveStamp">도장 찍기</button>${st ? '<button class="btn alt" type="button" id="delStamp">도장 지우기</button>' : ''}</div>
    </div>` : '<p class="hint">열쇠 없이 낸 제출이라 도장을 찍을 수 없어요.</p>'}
    <div style="overflow-x:auto"><table class="ans"><thead><tr><th>영역</th><th>문항</th><th>답</th><th></th></tr></thead><tbody>
    ${model.cols.map(c => { const v = ans[c.id] ?? ''; const m = c.mark && !c.filled && v ? c.mark(ans) : ''; return `<tr><td>${esc(c.sec)}</td><td>${esc(c.label)}</td><td>${c.draw ? ((r.draws || {})[c.id] ? `<div data-dimg="${esc(c.id)}" style="max-width:420px"></div>` : '') : esc(v)}</td><td class="${m === 'O' ? 'o' : m === 'X' ? 'x' : ''}">${m}</td></tr>`; }).join('')}
    </tbody></table></div>
    <p><button class="btn alt" type="button" id="delSub">이 학생 제출 지우기</button></p>`;
  $$('[data-dimg]', d).forEach(el => { const c = model.cols.find(x => x.id === el.dataset.dimg); renderDrawing(el, (r.draws || {})[c.id], c.ratio, c.bg); });
  d.dataset.pick = st ? st.stamp : STAMPS[0];
  $$('.stp', d).forEach(b => b.classList.toggle('on', b.dataset.stamp === d.dataset.pick));
}

/* ---------- 학생 열쇠 ---------- */
function paintRoster() {
  const cls = +$('#kCls').value || 1, ros = roster[cls] || {};
  const nums = Object.keys(ros).map(Number).sort((a, b) => a - b);
  if (!$('#kNames').dataset.touched) $('#kNames').value = nums.map(n => `${n} ${ros[n].name || ''}`.trim()).join('\n');
  $('#kTable').innerHTML = nums.length ? `<table class="ans"><thead><tr><th>번호</th><th>이름</th><th>책장 열쇠</th><th></th></tr></thead><tbody>${nums.map(n => `<tr><td>${n}</td><td>${esc(ros[n].name || '')}</td><td><code>${esc(showKey(ros[n].key))}</code></td><td style="white-space:nowrap"><button class="btn alt sm" type="button" data-kqr="${n}">QR</button> <button class="btn alt sm" type="button" data-reissue="${n}">재발급</button></td></tr>`).join('')}</tbody></table>`
    : '<p class="hint">아직 열쇠가 없어요. 위에 명단을 쓰고 "열쇠 만들기"를 눌러 주세요.</p>';
  $('#kPrint').disabled = !nums.length;
}

function parseNames(text) {
  const out = []; let i = 0;
  text.split('\n').map(l => l.trim()).filter(Boolean).forEach(l => {
    const m = l.match(/^(\d{1,2})[\s.,)번]*(.*)$/);
    if (m) { i = +m[1]; out.push({ num: i, name: m[2].trim() }); } else { i++; out.push({ num: i, name: l }); }
  });
  return out.filter(x => x.num >= 1 && x.num <= 40);
}

async function makeKeys() {
  const cls = +$('#kCls').value;
  if (!(cls >= 1 && cls <= 20)) return toast('반을 숫자로 써 주세요.');
  const list = parseNames($('#kNames').value);
  if (!list.length) return toast('명단을 한 줄에 한 명씩 써 주세요.');
  const ros = roster[cls] || {}, up = {};
  let fresh = 0;
  list.forEach(({ num, name }) => {
    const key = (ros[num] && ros[num].key) || (fresh++, newKey());
    name = name.slice(0, 20);
    up[`roster/${cls}/${num}`] = { name, key };
    up[`keys/${key}`] = { slot: `${cls}-${num}`, cls, num, name };
  });
  try { await fb.D.update(fb.D.ref(fb.db), up); $('#kNames').dataset.touched = ''; toast(`${list.length}명 저장 (새 열쇠 ${fresh}개)`); }
  catch (e) { toast('저장하지 못했어요: ' + e.message); }
}

async function reissue(num) {
  const cls = +$('#kCls').value, r = (roster[cls] || {})[num]; if (!r) return;
  if (!(await ask(`${cls}반 ${num}번 ${r.name}의 열쇠를 새로 만들까요?\n예전 카드는 더 이상 못 써요. 책장에 꽂힌 책과 도장은 새 열쇠로 옮겨져요.`, '새로 만들기'))) return;
  const D = fb.D, old = r.key, nk = newKey();
  try {
    const [sh, stp, all] = await Promise.all([D.get(D.ref(fb.db, `shelves/${old}`)), D.get(D.ref(fb.db, `stamps/${old}`)), D.get(D.ref(fb.db, 'subs'))]);
    const up = {
      [`keys/${old}`]: null, [`keys/${nk}`]: { slot: `${cls}-${num}`, cls, num, name: r.name },
      [`roster/${cls}/${num}`]: { name: r.name, key: nk },
      [`shelves/${old}`]: null, [`stamps/${old}`]: null
    };
    if (sh.val()) up[`shelves/${nk}`] = sh.val();
    if (stp.val()) up[`stamps/${nk}`] = stp.val();
    Object.entries(all.val() || {}).forEach(([sid, slots]) => { const s = slots[`${cls}-${num}`]; if (s && s.key === old) up[`subs/${sid}/${cls}-${num}/key`] = nk; });
    await D.update(D.ref(fb.db), up);
    toast('새 열쇠를 만들었어요. 카드를 다시 뽑아 주세요.');
  } catch (e) { toast('바꾸지 못했어요: ' + e.message); }
}

function qrSvg(text) {
  if (typeof qrcode === 'undefined') return `<p>${esc(text)}</p>`;
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  return q.createSvgTag({ cellSize: 6, margin: 1, scalable: true });
}
function bigQR(title, text, note) {
  const w = document.createElement('div'); w.className = 'qrwrap';
  w.innerHTML = `<div><h2>${esc(title)}</h2><div id="qrBox">${qrSvg(text)}</div><p style="font-size:20px">${esc(note)}</p></div>`;
  w.onclick = () => w.remove();
  document.body.append(w);
}
function printCards() {
  const cls = +$('#kCls').value, ros = roster[cls] || {};
  const nums = Object.keys(ros).map(Number).sort((a, b) => a - b);
  $('#printArea').innerHTML = nums.map(n => `<div class="kcard"><div class="kq">${qrSvg(shelfUrl(ros[n].key))}</div><div class="kt"><small>우리 반 학습지 책꽂이</small><b>${esc(ros[n].name || n + '번')}</b><span>${cls}반 ${n}번</span><span class="kk">${esc(showKey(ros[n].key))}</span><small>아이패드 카메라로 QR을 찍으면<br>내 책장이 열려요</small></div></div>`).join('');
  document.body.classList.add('pk');
  window.print();
}

/* ---------- 설정: 보안 규칙 ---------- */
let rulesText = '';
const hashStr = t => { let h = 5381; for (let i = 0; i < t.length; i++) h = (h * 33 ^ t.charCodeAt(i)) >>> 0; return h.toString(36); };
async function loadRules() {
  try { rulesText = await (await fetch('database.rules.json', { cache: 'no-cache' })).text(); } catch (e) { rulesText = ''; }
  $('#rText').value = rulesText;
  $('#rInfo').textContent = rulesText ? `규칙 ${rulesText.split('\n').length}줄 준비됨` : '규칙 파일을 못 불러왔어요';
  return rulesText;
}
async function checkRules() {
  const t = rulesText || await loadRules();
  $('#rulesBanner').hidden = !t || readLS('ws:t:rules') === hashStr(t);
}
function consoleLinks() {
  const pid = CONFIG.firebase.projectId, inst = (CONFIG.firebase.databaseURL || '').replace(/^https:\/\//, '').split('.')[0];
  const base = `https://console.firebase.google.com/project/${pid}`;
  $('#rOpen').href = `${base}/database/${inst}/rules`;
  $('#aData').href = `${base}/database/${inst}/data`;
  $('#aMethods').href = `${base}/authentication/providers`;
  $('#aDomains').href = `${base}/authentication/settings`;
}

/* ---------- 이벤트 ---------- */
function bind() {
  $('#tabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) showTab(b.dataset.tab); };
  $('#rulesBanner').onclick = e => { if (e.target.closest('[data-tab-go]')) showTab('setup'); };
  consoleLinks();
  // 복사는 누르는 순간 바로 해야 아이패드 사파리가 허락함 → 규칙은 미리 불러 둠
  $('#rCopy').onclick = () => {
    if (!rulesText) { loadRules(); return toast('규칙을 불러오는 중이에요. 한 번 더 눌러 주세요.'); }
    navigator.clipboard.writeText(rulesText).then(() => toast('규칙을 복사했어요. ②번으로 가서 붙여 넣어요.'))
      .catch(() => { const d = $('#rText').closest('details'); d.open = true; $('#rText').focus(); $('#rText').select(); toast('자동 복사가 안 돼요. 아래 칸을 길게 눌러 복사해 주세요.'); });
  };
  $('#rDone').onclick = () => { if (!rulesText) return; writeLS('ws:t:rules', hashStr(rulesText)); $('#rulesBanner').hidden = true; toast('좋아요! 규칙 알림을 껐어요.'); };
  $('#login').onclick = () => { if (fb) googleLogin(); };

  $('#logout').onclick = async () => { if (!fb) return; if (!(await ask('로그아웃할까요?', '로그아웃'))) return; await fb.A.signOut(fb.auth); toast('로그아웃했어요.'); };
  $('#cls').onchange = () => { writeLS('ws:t:cls', $('#cls').value); sel = null; $('#detail').hidden = true; paintBoard(); };
  $('#size').oninput = () => { writeLS('ws:t:size', $('#size').value); paintBoard(); };
  $('#toggle').onclick = async () => {
    try { await fb.D.set(fb.D.ref(fb.db, `state/${sheet.id}/closed`), !closed); toast(!closed ? '제출을 닫았어요.' : '제출을 열었어요.'); }
    catch (e) { toast('바꾸지 못했어요: ' + e.message); }
  };
  $('#copy').onclick = async () => { try { await navigator.clipboard.writeText($('#url').textContent); toast('주소를 복사했어요.'); } catch (e) { toast('복사하지 못했어요. 주소를 길게 눌러 복사해 주세요.'); } };
  $('#qr').onclick = () => bigQR(sheet.title, $('#url').textContent, '아이패드 카메라로 찍어서 들어와요 · 화면을 누르면 닫혀요');
  $('#board').onclick = e => { const t = e.target.closest('[data-slot]'); if (!t) return; sel = t.dataset.slot; paintBoard(); paintDetail(); $('#detail').scrollIntoView({ behavior: 'smooth' }); };
  $('#detail').onclick = async e => {
    const d = $('#detail'), r = subs[sel];
    if (e.target.closest('#closeDetail')) { sel = null; d.hidden = true; paintBoard(); return; }
    const sp = e.target.closest('[data-stamp]');
    if (sp) { d.dataset.pick = sp.dataset.stamp; $$('.stp', d).forEach(b => b.classList.toggle('on', b === sp)); return; }
    if (e.target.closest('#saveStamp') && r && r.key) {
      try { await fb.D.set(fb.D.ref(fb.db, `stamps/${r.key}/${sheet.id}`), { stamp: d.dataset.pick || STAMPS[0], comment: $('#cmt').value.trim().slice(0, 100), at: fb.D.serverTimestamp() }); toast('도장을 찍었어요. 학생 책장에 바로 보여요.'); }
      catch (x) { toast('도장을 찍지 못했어요: ' + x.message); }
      return;
    }
    if (e.target.closest('#delStamp') && r && r.key) { try { await fb.D.remove(fb.D.ref(fb.db, `stamps/${r.key}/${sheet.id}`)); toast('도장을 지웠어요.'); } catch (x) { toast(x.message); } return; }
    if (e.target.closest('#delSub') && r) {
      if (!(await ask(`${r.cls}반 ${r.num}번 ${r.name}의 제출을 지울까요?\n학생 '내 책장'에서도 이 책이 빠져요. 학생 기기에 쓴 답은 남아 있어서 다시 낼 수 있어요.`, '지우기'))) return;
      const up = { [`subs/${sheet.id}/${sel}`]: null };
      if (r.key) { up[`shelves/${r.key}/${sheet.id}`] = null; up[`stamps/${r.key}/${sheet.id}`] = null; }
      try { await fb.D.update(fb.D.ref(fb.db), up); sel = null; toast('지웠어요.'); } catch (x) { toast('지우지 못했어요: ' + x.message); }
    }
  };
  $('#xlsxCls').onclick = () => exportRecs(recs().filter(r => +r.cls === +$('#cls').value), `${$('#cls').value}반`);
  $('#xlsxAll').onclick = () => exportRecs(recs(), '전체');
  $('#gallery').onclick = showGallery;
  $('#wipe').onclick = async () => {
    const list = recs(); if (!list.length) return toast('지울 제출이 없어요.');
    if (!(await ask(`「${sheet.title}」 제출 ${list.length}개를 현황판에서 모두 지울까요?\n먼저 엑셀로 받아 두는 걸 권해요.`, '다음'))) return;
    const alsoShelf = await ask("학생들 '내 책장'에 꽂힌 이 학습지도 같이 지울까요?\n남겨 두면 학생은 계속 자기 책장에서 볼 수 있어요.", '책장도 지우기', '책장은 남기기');
    if (!(await ask('정말 지울까요? 되돌릴 수 없어요.', '모두 지우기'))) return;
    const up = { [`subs/${sheet.id}`]: null };
    if (alsoShelf) list.filter(r => r.key).forEach(r => { up[`shelves/${r.key}/${sheet.id}`] = null; up[`stamps/${r.key}/${sheet.id}`] = null; });
    try { await fb.D.update(fb.D.ref(fb.db), up); toast('지웠어요.'); } catch (x) { toast('지우지 못했어요: ' + x.message); }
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
  // 열쇠
  $('#kCls').oninput = () => { $('#kNames').dataset.touched = ''; paintRoster(); };
  $('#kNames').oninput = () => { $('#kNames').dataset.touched = '1'; };
  $('#kMake').onclick = makeKeys;
  $('#kPrint').onclick = printCards;
  $('#kTable').onclick = e => {
    const q = e.target.closest('[data-kqr]'), re = e.target.closest('[data-reissue]');
    const cls = +$('#kCls').value;
    if (q) { const r = roster[cls][q.dataset.kqr]; bigQR(`${r.name || q.dataset.kqr + '번'}의 책장 열쇠`, shelfUrl(r.key), `${showKey(r.key)} · 카메라로 찍으면 내 책장이 열려요 · 화면을 누르면 닫혀요`); }
    if (re) reissue(+re.dataset.reissue);
  };
}

/* ---------- 그림 모아 보기 ---------- */
function showGallery() {
  const dcols = model.cols.filter(c => c.draw);
  const cls = +$('#cls').value, list = recs().filter(r => +r.cls === cls).sort((a, b) => a.num - b.num);
  const g = document.createElement('div'); g.className = 'gal';
  g.innerHTML = `<div class="galbar"><b>${esc(sheet.title)} · ${cls}반 그림 모아 보기</b><span><button class="btn" type="button" data-g="print">인쇄 · PDF로 저장</button> <button class="btn alt" type="button" data-g="close">닫기</button></span></div>
    ${dcols.map(c => `<h3 class="galq">${esc(c.label)}</h3><div class="galgrid">${list.filter(r => (r.draws || {})[c.id]).map(r => `<figure><div data-g-img="${esc(r.slot)}|${esc(c.id)}"></div><figcaption>${r.num}번 ${esc(r.name)}</figcaption></figure>`).join('') || '<p class="hint">아직 그림을 낸 학생이 없어요.</p>'}</div>`).join('')}`;
  document.body.append(g);
  $$('[data-g-img]', g).forEach(el => { const [slot, id] = el.dataset.gImg.split('|'), c = dcols.find(x => x.id === id); renderDrawing(el, (subs[slot].draws || {})[id], c.ratio, c.bg); });
  g.onclick = e => {
    const b = e.target.closest('[data-g]'); if (!b) return;
    if (b.dataset.g === 'close') g.remove();
    if (b.dataset.g === 'print') { document.body.classList.add('pg'); window.print(); }
  };
}
addEventListener('afterprint', () => document.body.classList.remove('pg', 'pk'));

function exportRecs(list, tag) {
  if (!list.length) return toast('받을 제출이 없어요.');
  const defs = model.scores({}).map(s => ({ key: s.key, label: s.label }));
  const wb = classWorkbook(sheet, model, list, defs);
  if (saveWB(wb, `${sheet.lesson}_${sheet.title}_${tag}.xlsx`.replace(/[\\/:*?"<>|]/g, ''))) toast('엑셀 파일을 받았어요.');
}
