// 👥 웹앱 협업 도구 (2026-12-22) — 모둠 함께 쓰기를 앱마다 다시 짜지 않도록 묶어 둔 것
// 앱 <head> 에 bridge.js · autobridge.js 다음 줄로 <script src="../../engine/coop.js"></script>, 학습지 json 에 "groupApp": true
//   const C = COOP.start({
//     root,                함께 쓰는 칸이 들어 있는 상자
//     flat(){…}            함께 쓰는 값 전부 { 칸: 글자|숫자 } (칸 이름 60자·영문 숫자 _ -)
//     take(v, busy){…}     모둠 값 v 를 앱 상태에 넣음(busy = 내가 지금 쓰는 칸, 건드리지 않기). 바뀌었으면 true
//     value(k){…}          칸 k 의 지금 값 (글자 치는 동안 다른 칸만 고칠 때)
//     redraw(){…}          화면 다시 그리기 · hold(){…} true 면 미룸(녹음·재생 중) — 끝나면 C.flush()
//     derived:['pl']       다른 칸에서 저절로 만들어지는 칸(선생님 듣기 화면용 순서표 등). 모둠원끼리 어긋나면 잠시 뒤 다시 맞춤
//   });
// 입력칸에는 data-gk="칸" 을 단다 → 쓰는 동안 잠금·'✏️ ○○ 쓰는 중'이 저절로. 화면을 그린 뒤 C.after(), 값이 바뀌면 C.push(), 글자 치는 input 에서는 C.typed(칸).
// C.on() 모둠 안인가 · C.bar() 모둠 띠 html · C.lockBy(칸) · C.anyLock() · C.who {cls,num,name,slot} · C.put(id,dataURL,sec) · C.get(slot,id) 모둠 소리(gaudio)
(function () {
  const CSS = `.gbar{display:flex;flex-wrap:wrap;gap:6px 8px;align-items:center;background:light-dark(#e5f0ff,#0a2a4d);border-radius:14px;padding:8px 12px;font-size:15px}
.gbar .gm{display:inline-flex;align-items:center;gap:5px;background:light-dark(#fff,#1c1c1e);border-radius:999px;padding:2px 10px;font-size:14px}
.gbar .gm i{width:8px;height:8px;border-radius:50%;background:#aeaeb2}.gbar .gm.on i{background:#1a7f37}
.glk{opacity:.6;pointer-events:none}.gwho{display:block;font-size:13px;font-weight:700;color:light-dark(#9a4a00,#ffb340);margin-top:3px}`;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const W = window.WS, IN = !!(W && W.inFrame && W.group);
  let who = { cls: 0, num: 0, name: '나', slot: '0-0', none: true };
  try { const m = location.pathname.match(/\/apps\/([a-z0-9-]+)\//), b = JSON.parse(sessionStorage.getItem('ws:boot:' + (m ? m[1] : 'x')) || 'null'); if (b && b.who && !b.who.preview) who = { cls: b.who.cls, num: b.who.num, name: b.who.name, slot: b.who.cls + '-' + b.who.num }; } catch (e) { }
  window.COOP = {
    start(o) {
      if (!document.getElementById('coop-css')) { const st = document.createElement('style'); st.id = 'coop-css'; st.textContent = CSS; document.head.append(st); }
      const root = o.root, hold = o.hold || (() => false); let g = null, busy = '', at = 0, late = false, fix = 0;
      const on = () => !!(g && !g.none);
      const typing = () => { const a = document.activeElement; return a && root.contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName) ? a : null; };
      const lockBy = k => (on() && g.locks[k]) || '';
      const push = () => { if (on()) W.group.set(o.flat()); };
      const bar = () => !g ? '' : g.none ? '<div class="gbar" id="gbar">👥 아직 내 모둠이 없어요. 선생님께 말씀드리고, 우선 혼자 써도 돼요.</div>'
        : `<div class="gbar" id="gbar">👥 <b>${esc(g.name)}</b> 함께 쓰기 ${g.mates.map(m => `<span class="gm ${m.on ? 'on' : ''}"><i></i>${esc(m.n)}${m.me ? ' (나)' : ''}</span>`).join('')}</div>`;
      function locks() {
        if (!on()) return;
        root.querySelectorAll('.gwho').forEach(x => x.remove());
        root.querySelectorAll('[data-gk]').forEach(el => {
          const w = lockBy(el.dataset.gk); el.classList.toggle('glk', !!w); if (el.tagName === 'SELECT' || el.tagName === 'BUTTON') el.disabled = !!w; else el.readOnly = !!w;
          if (w) { const b = document.createElement('span'); b.className = 'gwho'; b.textContent = `✏️ ${w} 쓰는 중`; el.after(b); }
        });
      }
      function paintBar() { const b = document.getElementById('gbar'); if (b) b.outerHTML = bar(); }
      // 글자를 치는 중(한글 조합)이나 녹음·재생 중에는 통째로 다시 그리지 않고 미룬다
      function draw() {
        const a = typing();
        if (a || hold()) { late = true; root.querySelectorAll('[data-gk]').forEach(el => { if (el === a) return; const v = o.value ? o.value(el.dataset.gk) : null; if (v != null && el.value !== v) el.value = v; }); locks(); paintBar(); if (o.soft) o.soft(); return; }
        late = false; o.redraw();
      }
      const flush = () => { if (late && !typing() && !hold()) draw(); };
      function msg(d) {
        if (d.none) { g = d; draw(); return; }
        const first = !on(), was = JSON.stringify(g && [g.mates, g.locks]), v = d.vals || {};
        g = { name: d.name, mates: d.mates || [], locks: d.locks || {} };
        const ch = o.take(v, busy);
        if (first) push();
        else if (o.derived && ch) { clearTimeout(fix); fix = setTimeout(() => { const f = o.flat(); if (o.derived.some(k => f[k] !== v[k])) push(); }, 600 + Math.random() * 1200); }
        if (first && o.joined) o.joined();
        if (first || ch || was !== JSON.stringify([g.mates, g.locks])) draw();
      }
      root.addEventListener('focusin', e => { const k = e.target.dataset && e.target.dataset.gk; if (k && on() && !lockBy(k)) { busy = k; at = Date.now(); W.group.focus(k); } });
      root.addEventListener('focusout', e => { const k = e.target.dataset && e.target.dataset.gk; if (k && k === busy) { busy = ''; if (on()) { push(); W.group.blur(k); } } setTimeout(flush, 300); });
      if (IN) { W.on('group', msg); W.group.ready(); }
      return {
        who, on, bar, name: () => on() ? g.name : '', lockBy, push, flush, anyLock: () => on() ? Object.values(g.locks)[0] || '' : '',
        typed(k) { if (!on()) return; push(); if (Date.now() - at > 10000) { at = Date.now(); W.group.focus(k); } },
        after() { late = false; locks(); const a = document.activeElement; if (busy && !(a && a.dataset && a.dataset.gk === busy)) { const k = busy; busy = ''; if (on()) W.group.blur(k); } },
        put: (id, d, sec) => on() ? W.group.put(id, d, sec) : Promise.reject(new Error('no group')),
        get: (slot, id) => on() ? W.group.get(slot, id) : Promise.resolve(null)
      };
    }
  };
})();
