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
(function () {
  const inFrame = window.parent !== window;
  const subs = {};
  const send = (type, data) => { if (inFrame) window.parent.postMessage({ ws: 1, type, data }, location.origin); };
  window.WS = {
    inFrame, who: null,
    on(type, cb) { (subs[type] = subs[type] || []).push(cb); if (type === 'hello' && WS._hello) cb(WS._hello); },
    save(state) { send('save', typeof state === 'string' ? state : JSON.stringify(state)); },
    progress(pct) { send('progress', Math.max(0, Math.min(100, Math.round(+pct || 0)))); },
    submit(result) { send('submit', result || {}); }
  };
  window.addEventListener('message', e => {
    if (e.origin !== location.origin || !e.data || e.data.ws !== 1) return;
    const { type, data } = e.data;
    if (type === 'hello') { WS.who = data.who; WS._hello = data; }
    (subs[type] || []).forEach(f => { try { f(data); } catch (x) { console.error(x); } });
  });
  send('ready');
})();
