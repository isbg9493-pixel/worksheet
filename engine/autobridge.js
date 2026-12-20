// 웹앱 자동 연결 장치 — 손대지 않은 앱 HTML도 저장소에 꽂히게 해 줌
// 앱 <head> 맨 위에 두 줄:
//   <script src="../../engine/bridge.js"></script>
//   <script src="../../engine/autobridge.js"></script>
// (앱 스크립트보다 먼저 불러야 localStorage 가로채기가 됨)
//
// 하는 일 (저장소 안에서 열렸을 때만)
//  1. 앱의 localStorage → 학생별 상태로 바꿔치기 (기기 임시저장, 새로고침 이어쓰기, 공용 아이패드에서도 학생끼리 안 섞임)
//  2. window.claude.hot(아티팩트 저장 장치) 흉내
//  3. 입력칸(input·textarea·select) 값을 모아 두었다가 제출 답으로 보냄. 저장 장치를 안 쓰는 앱은 칸 값도 되살림
//  4. 이름·번호 칸 자동 채우기(잠금), 오른쪽 아래 '제출' 단추, 완성도 보고
//
// 앱 쪽에서 더 알려 주고 싶으면 (앱 블록 안 맨 끝에):
//   WSAuto.use({ scores(){ return {quiz:'3/5'} }, answers(){ return {q1:'…'} }, progress(){ return 60 }, form:false })
//   form:false 면 입력칸 자동 수집을 끔 (한 칸을 문제마다 다시 쓰는 앱)
(function () {
  if (!window.WS || !WS.inFrame) { window.WSAuto = { use() {}, on: false }; return; }
  const m = location.pathname.match(/\/apps\/([a-z0-9-]+)\//);
  const BOOT = 'ws:boot:' + (m ? m[1] : 'x');
  let boot = null;
  try { boot = JSON.parse(sessionStorage.getItem(BOOT) || 'null'); } catch (e) { }
  const who = (boot && boot.who) || null;
  let st = {};
  try { st = boot && boot.state ? (typeof boot.state === 'string' ? JSON.parse(boot.state) : boot.state) : {}; } catch (e) { st = {}; }
  if (!st || typeof st !== 'object') st = {};
  st.ls = st.ls || {}; st.f = st.f || {};
  let hook = {}, lsUsed = false, snap = null, timer = 0;

  /* 1. localStorage 바꿔치기 (이 액자 안에서만) */
  const P = Storage.prototype, real = { get: P.getItem, set: P.setItem, rm: P.removeItem, clear: P.clear, key: P.key };
  const isLS = s => { try { return s === window.localStorage; } catch (e) { return false; } };
  P.getItem = function (k) { if (!isLS(this)) return real.get.call(this, k); lsUsed = true; k = String(k); return Object.prototype.hasOwnProperty.call(st.ls, k) ? st.ls[k] : null; };
  P.setItem = function (k, v) { if (!isLS(this)) return real.set.call(this, k, v); lsUsed = true; st.ls[String(k)] = String(v); later(); };
  P.removeItem = function (k) { if (!isLS(this)) return real.rm.call(this, k); delete st.ls[String(k)]; later(); };
  P.clear = function () { if (!isLS(this)) return real.clear.call(this); st.ls = {}; later(); };
  P.key = function (i) { if (!isLS(this)) return real.key.call(this, i); return Object.keys(st.ls)[i] ?? null; };

  /* 2. window.claude.hot 흉내 */
  window.claude = window.claude || {};
  window.claude.hot = { data: st.hot || null, snapshot(fn) { snap = fn; }, ready(cb) { cb(st.hot || {}); } };

  /* 3. 입력칸 */
  const CTRL = 'input,textarea,select';
  const skipType = /^(button|submit|reset|file|hidden|image|password|range|color)$/;
  function keyOf(el) {
    if (el.id) return el.id;
    const scope = el.closest('[id]');
    const list = [...(scope || document).querySelectorAll(CTRL)].filter(x => !x.id);
    if (el.name && (el.type === 'radio' || el.type === 'checkbox')) return (scope ? scope.id + '.' : '') + el.name + (el.type === 'checkbox' ? '.' + (el.value || list.indexOf(el)) : '');
    if (el.name) return (scope ? scope.id + '.' : '') + el.name;
    return (scope ? scope.id : 'doc') + '#' + list.indexOf(el);
  }
  const clean = t => String(t || '').replace(/\s+/g, ' ').trim();
  function labelOf(el) {
    if (el.labels && el.labels[0]) { const t = clean(el.labels[0].textContent); if (t) return t.slice(0, 80); }
    const a = el.getAttribute('aria-label') || el.getAttribute('title'); if (a) return clean(a).slice(0, 80);
    const near = depth => {   // 가까운 위쪽 글(질문) 찾기
      let n = el;
      for (let i = 0; i < depth && n; i++) {
        let p = n.previousElementSibling;
        while (p) { const t = clean(p.textContent); if (t && !p.matches(CTRL) && !p.querySelector(CTRL) && t.length < 140) return t.slice(0, 80); p = p.previousElementSibling; }
        n = n.parentElement;
      }
      return '';
    };
    const t2 = near(2); if (t2) return t2;
    const ph = clean(el.placeholder);
    if (ph) {
      const box = el.parentElement && el.parentElement.closest('div,section,li,fieldset');
      const h = box && [...box.parentElement.querySelectorAll('h3,h4,b,strong')].filter(x => x.compareDocumentPosition(el) & 4).pop();
      return ((h ? clean(h.textContent).slice(0, 20) + ' · ' : '') + ph).slice(0, 80);
    }
    return near(6) || keyOf(el);
  }
  function secOf(el) {
    const s = el.closest('section,[data-tab],[role=tabpanel],.card,.step,.pane');
    const h = s && s.querySelector('h1,h2,h3');
    return h ? clean(h.textContent).slice(0, 30) : '';
  }
  const isWho = el => {
    const t = (el.id + ' ' + (el.name || '') + ' ' + (el.placeholder || '') + ' ' + (el.labels && el.labels[0] ? el.labels[0].textContent : '')).toLowerCase();
    if (/name|이름/.test(t)) return 'name';
    if (/num|번호|(^|\s)no(\s|$)/.test(t)) return 'num';
    if (/^(cls|class|ban)(\s|$)|(^|\s)반(\s|$)/.test(t.trim())) return 'cls';
    if (/grade|학년/.test(t)) return 'grade';
    return '';
  };
  const skipped = k => !!(hook.skip && new RegExp(hook.skip).test(k));
  const usable = el => !skipType.test(el.type || '') && !el.closest('[data-ws-skip]');
  function valOf(el) {
    if (el.type === 'checkbox') return el.checked ? (el.value && el.value !== 'on' ? el.value : '✓') : '';
    if (el.type === 'radio') { const c = document.querySelector(`input[type=radio][name="${CSS.escape(el.name)}"]:checked`); return c ? (c.value || labelOf(c)) : ''; }
    if (el.tagName === 'SELECT') { const o = el.selectedOptions[0]; return o && el.value !== '' ? clean(o.textContent) : ''; }
    return String(el.value || '');
  }
  function record(el) {
    if (!usable(el) || hook.form === false || isWho(el)) return;
    const k = keyOf(el); if (skipped(k)) return; st.f[k] = { v: valOf(el).slice(0, 3000), raw: el.type === 'checkbox' ? el.checked : el.value, l: labelOf(el), s: secOf(el) };
  }
  function fillWho(el) {
    const w = isWho(el); if (!w || !who || who.preview) return;
    if (w === 'grade') return;
    const v = w === 'name' ? who.name : w === 'cls' ? String(who.cls) : String(who.num);
    if (el.value !== v) { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }
    el.readOnly = true; el.style.background = '#f1ece1'; el.style.color = '#3b2f22';
  }
  function restore(el) {
    fillWho(el);
    if (lsUsed || hook.form === false || !usable(el) || isWho(el)) return;   // 앱이 스스로 저장하면 건드리지 않음
    const r = st.f[keyOf(el)]; if (!r) return;
    if (el.type === 'checkbox') { if (el.checked === !!r.raw) return; el.checked = !!r.raw; }
    else if (el.type === 'radio') { if (el.value !== r.raw) return; if (el.checked) return; el.checked = true; }
    else { if (el.value || r.raw == null || r.raw === '') return; el.value = r.raw; }
    el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  const scan = root => (root.matches && root.matches(CTRL) ? [root] : []).concat([...(root.querySelectorAll ? root.querySelectorAll(CTRL) : [])]).forEach(restore);
  const onEdit = e => { if (e.target && e.target.matches && e.target.matches(CTRL)) { record(e.target); later(); } };
  document.addEventListener('input', onEdit, true);
  document.addEventListener('change', onEdit, true);
  document.addEventListener('click', () => later(), true);

  /* 저장·완성도 */
  function pct() {
    if (hook.progress) { try { return +hook.progress() || 0; } catch (e) { } }
    const vals = Object.values(st.f); if (!vals.length) return 0;
    return Math.round(vals.filter(r => String(r.v).trim()).length / vals.length * 100);
  }
  function later() { clearTimeout(timer); timer = setTimeout(flush, 400); }
  function flush() {
    if (snap) { try { st.hot = snap(); } catch (e) { } }
    st.p = pct();
    const s = JSON.stringify(st);
    try { if (boot) { boot.state = s; sessionStorage.setItem(BOOT, JSON.stringify(boot)); } } catch (e) { }
    WS.save(s); WS.progress(st.p);
  }
  window.addEventListener('pagehide', flush);

  /* 제출 */
  function collect() {
    const answers = {};
    if (hook.form !== false) Object.entries(st.f).forEach(([k, r]) => { answers[k] = r.v; });
    let scores = {};
    try { if (hook.answers) Object.assign(answers, hook.answers() || {}); } catch (e) { console.error(e); }
    try { if (hook.scores) scores = hook.scores() || {}; } catch (e) { console.error(e); }
    Object.keys(scores).forEach(k => { if (!/^\d+\/\d+$/.test(String(scores[k]))) delete scores[k]; });
    return { answers, scores, done: pct() };
  }
  let btn, tip;
  function ui() {
    const css = document.createElement('style');
    css.textContent = `body{padding-bottom:76px!important}
#wsDock{position:fixed;left:14px;bottom:14px;z-index:2147483000;display:flex;flex-direction:column;align-items:flex-start;gap:8px;font-family:-apple-system,"Apple SD Gothic Neo","Noto Sans KR",sans-serif}
#wsDock button{border:0;border-radius:999px;padding:12px 18px;font-size:16px;font-weight:800;color:#fff;background:#2f6b3a;box-shadow:0 6px 18px rgba(0,0,0,.22);cursor:pointer}
#wsDock button:disabled{opacity:.6}
#wsTip{max-width:260px;background:#fffdf7;color:#3b2f22;border:1px solid #e6dcc6;border-radius:12px;padding:10px 12px;font-size:14px;line-height:1.45;box-shadow:0 6px 18px rgba(0,0,0,.15)}
#wsTip b{display:block;margin-bottom:6px}#wsTip .row{display:flex;gap:6px;justify-content:flex-start;margin-top:8px}
#wsTip .row button{padding:7px 12px;font-size:14px;box-shadow:none}#wsTip .row .no{background:#cfc6b4;color:#3b2f22}
@media print{#wsDock{display:none}}
@media(max-width:700px){html.ws-bar #wsSend{display:none}html.ws-bar body{padding-bottom:0!important}html.ws-bar #wsDock{left:10px;right:10px;bottom:auto;top:8px}html.ws-bar #wsTip{max-width:none}}`;
    document.head.appendChild(css);
    const d = document.createElement('div'); d.id = 'wsDock'; d.setAttribute('data-ws-skip', '');
    d.innerHTML = '<div id="wsTip" hidden></div><button type="button" id="wsSend">📤 선생님께 제출</button>';
    document.body.appendChild(d);
    btn = d.querySelector('#wsSend'); tip = d.querySelector('#wsTip');
    if (boot && boot.submitted && boot.submitted.count) btn.textContent = '📤 다시 제출';
    btn.onclick = () => {
      flush();
      const r = collect();
      tip.hidden = false;
      tip.innerHTML = `<b>제출할까요?</b>완성도 ${r.done}%${Object.keys(r.scores).length ? ' · ' + Object.values(r.scores).join(', ') : ''}<br>다시 제출하면 새 답으로 바뀌어요.<div class="row"><button type="button" class="no">아직</button><button type="button" class="yes">제출</button></div>`;
      tip.querySelector('.no').onclick = () => { tip.hidden = true; };
      tip.querySelector('.yes').onclick = () => { tip.innerHTML = '보내는 중…'; btn.disabled = true; WS.submit(r); };
    };
  }
  // 📱 휴대폰(폭 700px 이하): 떠 있는 제출 단추가 앱 아래 단추를 가리지 않게, 학습지 위 띠(sheet.js #appSend)에 제출 단추를 맡김
  const toParent = (type, data) => { if (WS.inFrame) window.parent.postMessage({ ws: 1, type, data }, location.origin); };
  WS.on('dock', d => {
    if (d && d.bar) document.documentElement.classList.add('ws-bar');
    if (d && d.send && btn && !btn.disabled) btn.click();
  });
  WS.on('submitted', r => {
    if (!tip) return;
    btn.disabled = false; tip.hidden = false;
    tip.innerHTML = r && r.ok ? `<b>✅ 제출했어요!</b>${r.count > 1 ? r.count + '번째 제출 · ' : ''}선생님이 볼 수 있어요.` : `<b>제출하지 못했어요</b>${(r && r.msg) || ''}`;
    if (r && r.ok) { btn.textContent = '📤 다시 제출'; toParent('docklabel', '📤 다시 제출'); }
    setTimeout(() => { tip.hidden = true; }, 5000);
  });

  window.WSAuto = {
    on: true, who, hook: () => hook, keyOf, labelOf, secOf, collect, flush,
    use(h) { hook = Object.assign(hook, h || {}); if (hook.form === false) st.f = {}; Object.keys(st.f).forEach(k => { if (skipped(k)) delete st.f[k]; }); later(); },
    fields() {   // 시험용: 지금 화면의 칸 목록
      return [...document.querySelectorAll(CTRL)].filter(el => usable(el) && !isWho(el) && !skipped(keyOf(el)) && !(el.type === 'radio' && document.querySelector(`input[type=radio][name="${CSS.escape(el.name)}"]`) !== el)).map(el => ({ id: keyOf(el), label: labelOf(el), sec: secOf(el) }));
    }
  };
  const start = () => {
    ui();
    toParent('dockable', btn.textContent);
    scan(document);
    new MutationObserver(ms => ms.forEach(x => x.addedNodes.forEach(n => n.nodeType === 1 && scan(n)))).observe(document.body, { childList: true, subtree: true });
    setTimeout(() => { if (hook.form !== false) document.querySelectorAll(CTRL).forEach(record); later(); }, 600);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
