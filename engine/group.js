// 👥 모둠 학습지 (2026-12-21) — 같은 모둠이 각자 아이패드로 한 학습지를 함께 쓴다
//   · 켜는 법: 현황판에서 그 학습지를 [👥 모둠으로 쓰기](state/{학습지}/group = true) 또는 학습지 json "group": true
//   · 모둠: groups/{반}/{모둠id} = { name, m: { '반-번호': true } } — 현황판 '학생 책장 열쇠' 탭에서 짜거나 체크보드 모둠을 가져온다
//   · 함께 쓰는 답: gdocs/{학습지}/{반}/{모둠id}/f/{칸} = { v: JSON 글자, s: 쓴 사람 slot, n: 이름, at }
//     칸마다 따로 저장해서 서로 다른 칸은 절대 덮어쓰지 않는다. 같은 칸은 누가 쓰는 중이면(lk) 다른 모둠원은 잠깐 못 쓴다('✏️ 민수 쓰는 중').
//   · 누가 들어와 있나: on/{slot} = { t: 시각, n: 이름 } (20초마다) · 제출: 한 명이 내면 sub = {at, s, n} → 다른 모둠원 기기도 같은 답으로 자기 제출을 저절로 한다
//   · 그리기·녹음 칸은 각자(함께 쓰지 않음).
//   · 웹앱 학습지(2026-12-22): json 에 "groupApp": true 인 앱만. 앱이 정한 칸만 함께 쓰고(나머지는 각자) 제출도 각자. 액자와는 bridge.js 의 WS.group 으로 주고받음(o.paintApp).
import { esc } from './common.js';
import { groupClips } from './gaudio.js';

const LOCK_MS = 25000, ON_MS = 45000;
const GCSS = `.gbar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;background:#eef6ff;border:1.5px solid #b8d4f5;border-radius:14px;padding:8px 12px;margin:0 0 10px;font-size:15px;color:#0b3d75}
.gbar b{font-weight:800}.gbar .gm{display:inline-flex;align-items:center;gap:4px;background:#fff;border-radius:999px;padding:2px 10px;border:1px solid #d1d1d6;color:#3a3a3c}
.gbar .gm i{width:8px;height:8px;border-radius:50%;background:#c7c7cc;display:inline-block}.gbar .gm.on i{background:#1a7f37}
.glocked{opacity:.55;pointer-events:none}
.gbadge{display:inline-block;margin:4px 0 0;font-size:13px;font-weight:700;color:#8a5300;background:#fff3e0;border-radius:999px;padding:2px 10px}
.gby{display:block;font-size:12px;color:#5b5b62;margin-top:2px}`;

export async function startGroup(o) {
  const { fb, sheet, who, model } = o, D = fb.D, db = fb.db;
  const slot = `${who.cls}-${who.num}`;
  // 이 학습지를 모둠으로 쓰는가
  let on = sheet.group === true;
  if (!on) { try { on = (await D.get(D.ref(db, `state/${sheet.id}/group`))).val() === true; } catch (e) { on = false; } }
  const app = sheet.type === 'app';
  if (!on || (app && !sheet.groupApp)) return null;
  // 이 기기 = 이 학생 (규칙이 members 로 모둠원인지 본다)
  try { await D.set(D.ref(db, `members/${o.uid || (fb.auth && fb.auth.currentUser && fb.auth.currentUser.uid)}`), { key: who.key, slot }); } catch (e) { console.warn('members', e); }
  let groups = {};
  try { groups = (await D.get(D.ref(db, `groups/${who.cls}`))).val() || {}; } catch (e) { console.warn('groups', e); }
  const gid = Object.keys(groups).find(g => groups[g] && groups[g].m && groups[g].m[slot]);
  if (!gid) return { none: true };
  const G = groups[gid], P = `gdocs/${sheet.id}/${who.cls}/${gid}`, R = p => D.ref(db, `${P}/${p}`);
  if (!document.getElementById('g-css')) { const st = document.createElement('style'); st.id = 'g-css'; st.textContent = GCSS; document.head.append(st); }
  const skip = new Set(model.cols.filter(c => c.draw || c.audio).map(c => c.id));
  const share = k => app ? /^[A-Za-z0-9_-]{1,60}$/.test(k || '') : k && k !== '_tab' && !k.startsWith('_app') && !skip.has(k);
  const last = {};   // 서버와 맞춘 값(JSON 글자)
  let data = {}, focusK = '', timer = null, stopped = false, lockAt = 0, ready = false;   // ready: 서버 답을 처음 받기 전에는 올리지 않음(늦게 들어온 모둠원이 옛 답으로 덮지 않게)
  const mates = Object.keys(G.m || {}).sort((a, b) => +a.split('-')[1] - +b.split('-')[1]);
  const nameOf = s => { if (s === slot) return who.name; const v = (data.on || {})[s]; return (v && v.n) || `${s.split('-')[1]}번`; };

  // ---- 서버 → 이 기기 ----
  const off = D.onValue(D.ref(db, P), s => {
    data = s.val() || {};
    const f = data.f || {}; let changed = false;
    Object.keys(f).forEach(k => {
      if (!share(k) || (ready && k === focusK)) return;
      const v = String(f[k].v ?? '');
      if (last[k] === v) return;
      last[k] = v;
      let val; try { val = JSON.parse(v); } catch (e) { val = v; }
      const A = o.getA();
      if (JSON.stringify(A[k] ?? '') !== v) { A[k] = val; changed = true; }
    });
    if (changed) o.applied();
    if (!ready) { ready = true; push(); }
    paintLocks(); paintBar();
    const sub = data.sub;
    if (sub && sub.s !== slot && sub.at && o.onSub) o.onSub(sub);
  }, e => { console.warn('gdocs', e); if (o.onError) o.onError(e); });

  // ---- 이 기기 → 서버 (칸마다) ----
  function push() {
    if (stopped || !ready) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      const A = o.getA(), up = {};
      Object.keys(A).forEach(k => {
        if (!share(k)) return;
        const v = JSON.stringify(A[k] ?? '');
        if (v.length > 4000 || last[k] === v) return;
        const lk = (data.lk || {})[k];
        if (lk && lk.s !== slot && Date.now() - (lk.at || 0) < LOCK_MS) return;   // 다른 모둠원이 쓰는 칸
        last[k] = v; up[`f/${k}`] = { v, s: slot, n: String(who.name || '').slice(0, 20), at: D.serverTimestamp() };
      });
      if (Object.keys(up).length) D.update(D.ref(db, P), up).catch(e => console.warn('gdocs push', e));
    }, 350);
  }
  // ---- 쓰는 중 잠금 ----
  const keyOf = el => { const x = el && el.closest && el.closest('[data-k]'); return x ? x.dataset.k : ''; };
  function lock(k) {
    if (!share(k)) return;
    const lk = (data.lk || {})[k]; if (lk && lk.s !== slot && Date.now() - (lk.at || 0) < LOCK_MS) return;
    lockAt = Date.now();
    D.set(R(`lk/${k}`), { s: slot, n: String(who.name || '').slice(0, 20), at: D.serverTimestamp() }).catch(() => { });
  }
  function unlock(k) { if (!k) return; const lk = (data.lk || {})[k]; if (lk && lk.s === slot) D.set(R(`lk/${k}`), null).catch(() => { }); }
  const onIn = e => { const k = keyOf(e.target); if (!k) return; if (focusK && focusK !== k) unlock(focusK); focusK = k; lock(k); };
  const onOut = e => { const k = keyOf(e.target); if (!k || k !== focusK) return; setTimeout(() => { if (keyOf(document.activeElement) === k) return; focusK = ''; push(); unlock(k); }, 120); };
  const onType = e => { const k = keyOf(e.target); if (k && Date.now() - lockAt > 10000) lock(k); };
  if (!app) { document.addEventListener('focusin', onIn); document.addEventListener('focusout', onOut); document.addEventListener('input', onType); }
  // ---- 들어와 있음 ----
  const beat = () => D.set(R(`on/${slot}`), { t: D.serverTimestamp(), n: String(who.name || '').slice(0, 20) }).catch(() => { });
  beat(); const hb = setInterval(beat, 20000);

  // 웹앱: 모둠 이름·들어온 사람·잠긴 칸·함께 쓰는 값을 액자로 보냄 (서버 답을 처음 받은 뒤부터)
  function paintApp() {
    if (!ready) return;
    const now = Date.now(), ons = data.on || {}, locks = {}, vals = {}, A = o.getA();
    Object.entries(data.lk || {}).forEach(([k, l]) => { if (l && l.s !== slot && now - (l.at || 0) <= LOCK_MS) locks[k] = l.n || nameOf(l.s); });
    Object.keys(data.f || {}).forEach(k => { if (share(k) && A[k] !== undefined) vals[k] = A[k]; });
    o.paintApp({ name: G.name || gid, mates: mates.map(s => ({ n: nameOf(s), me: s === slot, on: s === slot || now - ((ons[s] || {}).t || 0) < ON_MS })), locks, vals });
  }
  function paintLocks() {
    if (app) return paintApp();
    document.querySelectorAll('.gbadge').forEach(x => x.remove());
    document.querySelectorAll('.glocked').forEach(x => { x.classList.remove('glocked'); if ('readOnly' in x) x.readOnly = false; });
    const lk = data.lk || {}, now = Date.now();
    Object.keys(lk).forEach(k => {
      const l = lk[k]; if (!l || l.s === slot || now - (l.at || 0) > LOCK_MS) return;
      document.querySelectorAll(`[data-k="${CSS.escape(k)}"],[data-chips="${CSS.escape(k)}"]`).forEach(el => {
        el.classList.add('glocked'); if ('readOnly' in el) el.readOnly = true;
        const b = document.createElement('span'); b.className = 'gbadge'; b.textContent = `✏️ ${l.n || nameOf(l.s)} 쓰는 중`; el.after(b);
      });
    });
  }
  function paintBar() {
    if (app) return;
    const bar = o.bar && o.bar(); if (!bar) return;
    const ons = data.on || {}, now = Date.now();
    bar.innerHTML = `<div class="gbar">👥 <b>${esc(G.name || gid)}</b> 함께 쓰기 · ${mates.map(s => `<span class="gm${now - ((ons[s] || {}).t || 0) < ON_MS ? ' on' : ''}"><i></i>${esc(nameOf(s))}</span>`).join('')}<span style="color:#5b5b62;font-size:13px">같은 칸은 한 사람씩 써요 · 한 명이 내면 모두 낸 것으로</span></div>`;
  }
  const tick = setInterval(() => { paintLocks(); paintBar(); }, 5000);
  return {
    gid, name: G.name || gid, mates, clips: groupClips({ fb, sheetId: sheet.id, cls: who.cls, gid, slot }),   // 🎧 모둠 소리
    push, paint() { paintLocks(); paintBar(); },
    focus(k) { if (!share(k)) return; if (focusK && focusK !== k) unlock(focusK); focusK = k; lock(k); },
    blur(k) { if (!k || k !== focusK) return; focusK = ''; push(); unlock(k); },
    async submitted() { try { await D.set(R('sub'), { at: D.serverTimestamp(), s: slot, n: String(who.name || '').slice(0, 20) }); } catch (e) { console.warn('gsub', e); } },
    stop() { stopped = true; off(); clearInterval(hb); clearInterval(tick); unlock(focusK); document.removeEventListener('focusin', onIn); document.removeEventListener('focusout', onOut); document.removeEventListener('input', onType); }
  };
}
