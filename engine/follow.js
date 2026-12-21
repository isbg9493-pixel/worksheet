// 📢 쪽 맞추기 (2026-12-21) — 수업 모드(class.html)와 학생 화면(sheet.js)이 같이 씀
//   '쪽' = 학생 학습지의 n번째 화면: json 학습지는 n번째 탭, 웹앱 학습지는 단계 띠(#band [data-step])의 n번째 쪽.
//   수업 모드가 쪽을 정하면 state/{학습지}/follow = { on, p, at } → 따라오기가 켜져 있으면 학생 화면이 그 쪽으로 넘어간다.
//   (state/{학습지} 는 선생님만 쓰고 로그인하면 읽는 곳 — 규칙 변경 없음)

/** sheet.html 문서 하나에서 지금 쪽 번호(0부터). 모르면 -1 */
export function pageOf(doc) {
  try {
    const fr = doc.getElementById('appFrame');
    if (fr) {
      const d = fr.contentDocument; if (!d) return -1;
      const b = d.querySelector('#band [data-step].cur') || d.querySelector('[data-step][aria-current="true"],[data-step].on');
      return b ? +b.dataset.step : -1;
    }
    const tabs = [...doc.querySelectorAll('#tabs [data-tab]')];
    return tabs.findIndex(t => t.getAttribute('aria-selected') === 'true');
  } catch (e) { return -1; }
}
/** 그 쪽으로 넘기기. 넘겼으면 true */
export function goPage(doc, p) {
  try {
    const fr = doc.getElementById('appFrame');
    if (fr) {
      const d = fr.contentDocument; if (!d) return false;
      const b = d.querySelector(`#band [data-step="${+p}"]`) || d.querySelectorAll('[data-step]')[+p];
      if (!b) return false; b.click(); return true;
    }
    const t = doc.querySelectorAll('#tabs [data-tab]')[+p];
    if (!t) return false; t.click(); return true;
  } catch (e) { return false; }
}
/** 쪽 이름 목록 (json 학습지만 — 웹앱은 띠에서 읽음) */
export function pageNames(doc) {
  try {
    const fr = doc.getElementById('appFrame');
    if (fr) { const d = fr.contentDocument; return d ? [...d.querySelectorAll('#band [data-step]')].map(b => b.getAttribute('title') || '') : []; }
    return [...doc.querySelectorAll('#tabs [data-tab]')].map(t => (t.firstChild && t.firstChild.textContent) || t.textContent);
  } catch (e) { return []; }
}
