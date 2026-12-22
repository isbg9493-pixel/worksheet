// 녹음 칸 (audio 블록)
// - 녹음 파일은 localStorage가 아니라 이 기기의 IndexedDB('ws-audio')에 둠 (localStorage는 5MB라 금방 참)
//   열쇠: `${scope}|${문항id}`  scope = sheet.js의 dKey (학습지·반·번호별)
// - 학생 답 A[id]에는 녹음 길이(초) 문자열만 둠 → 완성도·엑셀은 '(녹음 23초)'
// - 제출 때 dataURL로 바꿔 Realtime DB audio/{sheetId}/{반-번호} 에 따로 씀 (subs에 섞지 않음: 현황판 실시간 구독이 무거워지지 않게)
import { esc } from './common.js';

export const MAX_SEC = 60;                 // 한 번 녹음 최대 길이
export const MAX_CHARS = 1400000;          // 규칙의 글자 수 제한과 같게 (사파리 AAC가 비트레이트를 무시해도 60초면 안에 들어옴)
const DB = 'ws-audio', ST = 'clips', KEEP_DAYS = 45;
let scope = '';
export const setAudioScope = s => { scope = s || ''; };
export const hasAudio = v => +v > 0;
export const secText = v => { const s = Math.round(+v || 0); return s >= 60 ? `${Math.floor(s / 60)}분${s % 60 ? ` ${s % 60}초` : ''}` : `${s}초`; };

/* ---------- IndexedDB ---------- */
let dbp = null;
function db() {
  if (!dbp) dbp = new Promise((ok, no) => {
    if (!('indexedDB' in window)) return no(new Error('no idb'));
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(ST);
    r.onsuccess = () => { ok(r.result); cleanup(r.result); };
    r.onerror = () => no(r.error);
  });
  return dbp;
}
function tx(mode, fn) { return db().then(d => new Promise((ok, no) => { const t = d.transaction(ST, mode), s = t.objectStore(ST); const r = fn(s); t.oncomplete = () => ok(r && r.result); t.onerror = () => no(t.error); })); }
const putClip = (id, rec) => tx('readwrite', s => s.put({ ...rec, at: Date.now() }, scope + '|' + id));
export const getClip = (id, sc = scope) => tx('readonly', s => s.get(sc + '|' + id));
const delClip = id => tx('readwrite', s => s.delete(scope + '|' + id));
// 이 기기에서 열쇠가 pre 로 시작하고 before 이전에 만든 녹음을 지움. 지운 수를 돌려줌
export function wipeClips(pre, before = Infinity) {
  return db().then(d => new Promise((ok, no) => {
    let n = 0; const t = d.transaction(ST, 'readwrite'), s = t.objectStore(ST);
    s.openCursor().onsuccess = e => { const c = e.target.result; if (!c) return; if (String(c.key).startsWith(pre) && ((c.value && c.value.at) || 0) <= before) { c.delete(); n++; } c.continue(); };
    t.oncomplete = () => ok(n); t.onerror = () => no(t.error);
  }));
}
// 공용 아이패드 대비: 오래된 녹음은 자동 삭제
function cleanup(d) {
  try {
    const t = d.transaction(ST, 'readwrite'), s = t.objectStore(ST), old = Date.now() - KEEP_DAYS * 864e5;
    s.openCursor().onsuccess = e => { const c = e.target.result; if (!c) return; if (!c.value || (c.value.at || 0) < old) c.delete(); c.continue(); };
  } catch (e) { }
}
export function blobToDataURL(blob) { return new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = () => no(f.error); f.readAsDataURL(blob); }); }
// 제출용: { 문항id: dataURL } (이 기기에 녹음이 없는 것은 missing에)
export async function collectAudio(ids) {
  const out = {}, missing = [];
  for (const id of ids) {
    try { const c = await getClip(id); if (c && c.blob) out[id] = await blobToDataURL(c.blob); else missing.push(id); }
    catch (e) { missing.push(id); }
  }
  return { out, missing };
}

/* ---------- 재생 (한 번에 하나만) ---------- */
let player = null, playerUrl = '', playerDone = null;
export function stopPlay() {
  if (player) { player.pause(); player = null; }
  if (playerUrl.startsWith('blob:')) URL.revokeObjectURL(playerUrl);
  playerUrl = ''; if (playerDone) { const f = playerDone; playerDone = null; f(); }
}
export function playSrc(src, onEnd) {
  stopPlay();
  playerUrl = src; playerDone = onEnd || null;
  player = new Audio(src);
  player.onended = () => stopPlay();
  return player.play().catch(e => { stopPlay(); throw e; });
}
export const isPlaying = () => !!player;

/* ---------- 녹음 ---------- */
function pickMime() {
  if (!window.MediaRecorder) return null;
  for (const m of ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus']) if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) return m;
  return '';
}
export const canRecord = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
let rec = null;   // 지금 녹음 중인 것 { id, mr, stream, t0, timer, root }
export const isRecording = () => !!rec;
export function stopRecording() { if (rec && rec.mr.state !== 'inactive') rec.mr.stop(); }

/* ---------- 블록 화면 ---------- */
export function audioHTML(b) {
  const max = Math.min(+b.max || MAX_SEC, MAX_SEC);
  return `<div class="q abox" data-audio="${esc(b.id)}" data-max="${max}">
    <span class="lab">${esc(b.q)}${b.hint ? ` <span class="hint">${esc(b.hint)}</span>` : ''}</span>
    <div class="arow">
      <button type="button" class="arec" data-a="rec"><i></i><span>녹음하기</span></button>
      <button type="button" class="aplay" data-a="play" hidden>▶ 들어 보기</button>
      <button type="button" class="adel" data-a="del" hidden>지우기</button>
      <span class="atime" aria-live="polite"></span>
    </div>
    <div class="abar" hidden><i></i></div>
    <p class="hint anote">최대 ${secText(max)}까지 녹음돼요. 다시 녹음하면 앞의 녹음은 지워져요.</p>
  </div>`;
}

// paint마다 불림 → 한 번만 이벤트를 걸고, 나머지는 화면만 갱신
export function mountAudio(root, { id, value, onChange, onClear, onMsg }) {
  root._a = { id, onChange, onClear, onMsg };
  if (!root.dataset.bound) {
    root.dataset.bound = '1';
    root.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) act(root, b.dataset.a); });
  }
  if (!(rec && rec.id === id)) paint(root, value);
}

function paint(root, value) {
  const has = hasAudio(value), q = s => root.querySelector(s);
  const playing = isPlaying() && root.dataset.playing === '1';
  q('.arec span').textContent = has ? '다시 녹음' : '녹음하기';
  q('.arec').classList.remove('on');
  q('.aplay').hidden = !has; q('.aplay').textContent = playing ? '■ 멈추기' : '▶ 들어 보기';
  q('.adel').hidden = !has;
  q('.atime').textContent = has ? `녹음 ${secText(value)}` : '';
  q('.abar').hidden = true;
  root.classList.toggle('done', has);
}

async function act(root, what) {
  const st = root._a, q = s => root.querySelector(s);
  if (what === 'rec') {
    if (rec && rec.root === root) return stopRecording();
    if (rec) return st.onMsg('다른 칸에서 녹음 중이에요. 먼저 멈춰 주세요.');
    if (!canRecord()) return st.onMsg('이 기기(브라우저)에서는 녹음을 할 수 없어요. 사파리나 크롬으로 열어 주세요.');
    stopPlay();
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch (e) { return st.onMsg('마이크를 쓸 수 없어요. 마이크 허용을 눌러 주세요. (설정 → 사파리 → 마이크)'); }
    const mime = pickMime(), opt = { audioBitsPerSecond: 48000 }; if (mime) opt.mimeType = mime;
    let mr; try { mr = new MediaRecorder(stream, opt); } catch (e) { try { mr = new MediaRecorder(stream); } catch (x) { stream.getTracks().forEach(t => t.stop()); return st.onMsg('녹음을 시작하지 못했어요.'); } }
    const chunks = [], max = +root.dataset.max || MAX_SEC;
    rec = { id: st.id, mr, stream, t0: Date.now(), root }; document.documentElement.dataset.rec = '1';   // 따라오기가 녹음 중엔 쪽을 안 넘기게(sheet.js writingNow)
    mr.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    mr.onstop = async () => {
      clearInterval(rec.timer); stream.getTracks().forEach(t => t.stop());
      const sec = Math.max(1, Math.round((Date.now() - rec.t0) / 1000)); rec = null; delete document.documentElement.dataset.rec;
      const blob = new Blob(chunks, { type: mr.mimeType || mime || 'audio/mp4' });
      if (!blob.size) { paint(root, ''); return st.onMsg('녹음된 소리가 없어요. 다시 해 볼까요?'); }
      if (blob.size * 4 / 3 > MAX_CHARS) { paint(root, ''); return st.onMsg('녹음이 너무 커요. 조금 짧게 다시 녹음해 주세요.'); }
      try { await putClip(st.id, { blob, sec, mime: blob.type }); }
      catch (e) { st.onMsg('이 기기에 녹음을 저장하지 못했어요. 저장 공간을 확인해 주세요.'); }
      root._a.onChange(String(sec));
    };
    mr.start(1000);
    q('.arec').classList.add('on'); q('.arec span').textContent = '멈추기';
    q('.aplay').hidden = true; q('.adel').hidden = true; q('.abar').hidden = false;
    const tick = () => {
      const s = (Date.now() - rec.t0) / 1000;
      q('.atime').textContent = `● 녹음 중 ${secText(Math.floor(s))} / ${secText(max)}`;
      q('.abar i').style.width = Math.min(100, s / max * 100) + '%';
      if (s >= max) stopRecording();
    };
    rec.timer = setInterval(tick, 250); tick();
    return;
  }
  if (what === 'play') {
    if (isPlaying() && root.dataset.playing === '1') { stopPlay(); return; }
    let c; try { c = await getClip(st.id); } catch (e) { }
    if (!c || !c.blob) return st.onMsg('이 기기에는 녹음 파일이 없어요. 다시 녹음해 주세요.');
    document.querySelectorAll('[data-audio][data-playing]').forEach(x => { delete x.dataset.playing; });
    root.dataset.playing = '1';
    try {
      await playSrc(URL.createObjectURL(c.blob), () => { delete root.dataset.playing; const b = root.querySelector('.aplay'); if (b) b.textContent = '▶ 들어 보기'; });
      q('.aplay').textContent = '■ 멈추기';
    } catch (e) { delete root.dataset.playing; st.onMsg('재생하지 못했어요.'); }
    return;
  }
  if (what === 'del') {
    st.onClear(async () => { stopPlay(); try { await delClip(st.id); } catch (e) { } root._a.onChange(''); });
  }
}
