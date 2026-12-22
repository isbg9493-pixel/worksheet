// 웹앱 ↔ 학습지 저장소 연결 장치
// 앱 HTML 맨 아래에 <script src="../../engine/bridge.js"></script> 한 줄만 넣으면 됨.
// 저장소(sheet.html) 안에서 열리면 학생 정보·임시저장·제출이 연결되고, 혼자 열면 아무 일도 안 함.
//
//   WS.inFrame                     저장소 안에서 열렸는지
//   WS.on('hello', d => {})        d = { who:{cls,num,name,preview}, state, submitted:{count,lastAt}|null }
//   WS.save(state)                 앱 상태(문자열·객체)를 기기 임시저장 (새로고침해도 이어짐)
//   WS.progress(40)                완성도 % → 선생님 현황판 '작성 중 40%'
//   WS.submit({ answers:{칸id:값}, scores:{키:'3/5'}, stars:[{q,v}], done:80 })
//   WS.on('submitted', d => {})    d = { ok, count, msg }
//   👥 모둠 함께 쓰기 (json "groupApp": true 인 앱, 2026-12-22) — 앱이 정한 칸만 함께, 나머지는 각자
//   WS.on('group', d => {})        d = { name, mates:[{n,on,me}], locks:{칸:쓰는 사람}, vals:{칸:값} } | { none:true }(내 모둠 없음)
//   WS.group.ready()               받을 준비가 됐다고 알림 (on 을 붙인 뒤 한 번)
//   WS.group.set({칸:값,…})        함께 쓰는 칸 전부. 반드시 첫 'group' 을 받아 vals 를 먼저 넣은 뒤에만 부름(옛 답이 모둠 답을 덮지 않게)
//   WS.group.focus(칸)·blur(칸)    쓰는 동안 그 칸 잠금(25초 — 쓰는 동안 10초마다 focus 다시)
//   WS.group.put(id,dataURL,초)·get(slot,id)   모둠 소리 올리기·받기 (Promise, engine/gaudio.js)
//   ↑ 앱은 보통 이것을 직접 쓰지 않고 engine/coop.js 를 쓴다
(function () {
  const inFrame = window.parent !== window;
  const subs = {};
  const send = (type, data) => { if (inFrame) window.parent.postMessage({ ws: 1, type, data }, location.origin); };
  const asks = {}; let askN = 0;   // 답을 기다리는 부탁 (모둠 소리)
  const askParent = d => new Promise((ok, no) => { const rid = ++askN; asks[rid] = { ok, no }; setTimeout(() => { if (asks[rid]) { delete asks[rid]; no(new Error('timeout')); } }, 25000); send('gclip', { ...d, rid }); });
  window.WS = {
    inFrame, who: null,
    on(type, cb) { (subs[type] = subs[type] || []).push(cb); if (type === 'hello' && WS._hello) cb(WS._hello); },
    save(state) { send('save', typeof state === 'string' ? state : JSON.stringify(state)); },
    progress(pct) { send('progress', Math.max(0, Math.min(100, Math.round(+pct || 0)))); },
    submit(result) { send('submit', result || {}); },
    group: { ready() { send('gready'); }, set(v) { send('gset', v || {}); }, focus(k) { send('gfocus', k); }, blur(k) { send('gblur', k); }, put: (id, d, sec) => askParent({ op: 'put', id, d, sec }), get: (slot, id) => askParent({ op: 'get', slot, id }) }
  };
  window.addEventListener('message', e => {
    if (e.origin !== location.origin || !e.data || e.data.ws !== 1) return;
    const { type, data } = e.data;
    if (type === 'gclip') { const a = asks[data.rid]; if (a) { delete asks[data.rid]; if (data.err) a.no(new Error(data.err)); else a.ok(data.d ?? null); } return; }
    if (type === 'hello') { WS.who = data.who; WS._hello = data; }
    (subs[type] || []).forEach(f => { try { f(data); } catch (x) { console.error(x); } });
  });
  send('ready');
})();
