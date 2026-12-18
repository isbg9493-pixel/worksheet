// 웹앱 학습지(type:'app') → 쪽마다 사진(JPEG) — PDF 쪽을 그림으로 내보내듯이 (2026-12-18)
// 앱마다 생김새가 달라 일반 학습지처럼 json 으로 다시 그릴 수 없다 → 앱을 화면 밖 액자(iframe)에 학생 상태로 띄우고,
// 숨어 있는 단계·쪽을 모두 펼친 뒤 html2canvas(vendor, 저장소 안 파일)로 찍어 A4 비율로 자른다.
// 쓰는 곳: 학생 '저장하기'(기기에 있는 A._app), 현황판 '이 학생 사진 엑셀'·'학생별 사진 엑셀'(서버 임시저장 drafts 의 A._app)
// 서버에 새로 저장하는 것은 없다. 실패하면 부르는 쪽이 값만 든 엑셀로 넘어간다.

const W = 1024;                       // 찍는 너비(아이패드 가로 액자와 비슷)
const PH = Math.round(W * 1.414);     // 한 쪽 높이(A4 세로 비율)
const HEAD = 56;                      // 쪽 위 머리띠(제목·이름·쪽 번호)
const sleep = ms => new Promise(r => setTimeout(r, ms));

let libP = null;
/** html2canvas 를 그 액자 창에 불러온다(그 창의 문서를 찍어야 해서 액자 안에 넣음) */
function loadLib(win) {
  return new Promise((ok, no) => {
    if (win.html2canvas) return ok(win.html2canvas);
    const s = win.document.createElement('script');
    s.src = new URL('vendor/html2canvas.min.js', document.baseURI).href;
    s.onload = () => (win.html2canvas ? ok(win.html2canvas) : no(new Error('사진 도구를 못 불러왔어요')));
    s.onerror = () => no(new Error('사진 도구를 못 불러왔어요'));
    win.document.head.appendChild(s);
  });
}

/* 숨은 단계·쪽 펼치기: '내용 상자'만 펼치고 창·팝업·정답 칸은 그대로 둔다 */
const BOX = /(^|[\s_-])(step|page|panel|pane|tab|slide|scene|stage|part|sec|section|level|round|card-?set)s?($|[\s_-]|\d)/i;
const NOPE = /(modal|pop|dialog|overlay|toast|lightbox|zoom|help|tip|hint|ans(wer)?|example|key|solution|정답|spoiler|cover|splash|intro-?pop|confetti|wsauto)/i;
function expand(doc) {
  const win = doc.defaultView;
  const st = doc.createElement('style');
  st.textContent = '.ws-x{display:block!important;visibility:visible!important;opacity:1!important;max-height:none!important;transform:none!important}' +
    '.ws-xs{position:static!important}.ws-xh{display:none!important}' +
    'html,body{height:auto!important;min-height:0!important;overflow:visible!important}*{animation:none!important;transition:none!important}';
  doc.head.appendChild(st);
  const isBox = el => {
    const cls = (el.className && el.className.baseVal != null ? el.className.baseVal : el.className) || '';
    const tag = el.tagName;
    if (tag === 'DIALOG' || el.getAttribute('role') === 'dialog' || NOPE.test(cls + ' ' + el.id)) return false;
    if (tag === 'SECTION' || tag === 'ARTICLE' || tag === 'MAIN') return true;
    if (el.hasAttribute('data-step') || el.hasAttribute('data-cut') || el.hasAttribute('data-page') || el.hasAttribute('data-tab')) return true;
    if (BOX.test(cls + ' ' + el.id)) return true;
    // 한 장씩 넘기는 목록(따라 하기 순서 ol.how 같은 것): 형제 중 보이는 것이 있으면 숨은 것도 펼침
    if (tag === 'LI' && el.parentElement && /^(OL|UL)$/.test(el.parentElement.tagName)) return true;
    return false;
  };
  for (let pass = 0; pass < 4; pass++) {
    let changed = 0;
    doc.body.querySelectorAll('*').forEach(el => {
      if (el.classList.contains('ws-x')) return;
      const cs = win.getComputedStyle(el);
      if ((cs.display === 'none' || el.hidden) && isBox(el)) {
        if (!(el.textContent || '').trim() && !el.querySelector('img,svg,canvas,input,textarea,select')) return;
        el.hidden = false; el.classList.add('ws-x'); changed++;
      }
    });
    if (!changed) break;
  }
  // 떠 있는 것(위·아래 고정 띠, 제출 단추, 쪽 이동 단추)은 찍은 그림에서 내용을 가리므로 뺀다. 붙어 있는 것(sticky)은 제자리로
  //   단, 화면 대부분을 덮는 고정 상자는 앱 몸통(앱 전체를 position:fixed 로 깐 경우)이라 제자리로 두고 펼친다
  const vw = win.innerWidth, vh = win.innerHeight;
  doc.body.querySelectorAll('*').forEach(el => {
    const cs = win.getComputedStyle(el);
    if (cs.position === 'fixed') {
      const r = el.getBoundingClientRect();
      if (r.width * r.height > vw * vh * 0.4) el.classList.add('ws-xs', 'ws-open'); else el.classList.add('ws-xh');
    } else if (cs.position === 'sticky') el.classList.add('ws-xs');
    // 안에서 따로 밀리는 상자(높이가 정해진 스크롤 칸)는 다 보이게 늘린다
    if (/(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 20 && el !== doc.body) el.classList.add('ws-open');
  });
  st.textContent += '.ws-open{height:auto!important;max-height:none!important;overflow:visible!important;inset:auto!important}';
}

/** 자를 자리 고르기: 쪽 끝에서 너무 멀지 않은 '덩어리 사이'(요소 위끝)를 찾고, 없으면 그냥 자른다 */
function cutsOf(doc, total) {
  const tops = new Set();
  doc.body.querySelectorAll('section,article,h1,h2,h3,h4,li,p,table,img,figure,.card,[class*="box"],[class*="card"],[data-cut],[data-step]').forEach(el => {
    const r = el.getBoundingClientRect(); if (r.height > 8) tops.add(Math.round(r.top + doc.defaultView.scrollY));
  });
  const list = [...tops].sort((a, b) => a - b), out = [];
  let y = 0;
  while (y < total - 4) {
    const limit = y + PH;
    if (limit >= total) { out.push([y, total]); break; }
    const near = list.filter(t => t > y + PH * 0.55 && t <= limit).pop();
    const end = near || limit;
    out.push([y, end]); y = end;
  }
  return out;
}

function toBlob(cv) { return new Promise(ok => cv.toBlob(b => ok(b), 'image/jpeg', 0.82)); }

/**
 * @param sheet  학습지 json (type 'app', src)
 * @param state  A._app (앱이 저장해 둔 상태 글자) — 없으면 빈 앱이 찍힌다
 * @param who    {cls, num, name}
 * @returns [{name, blob, w, h}]  — export.js imageWorkbookBytes 가 받는 모양(snap.js 와 같음)
 */
export async function snapApp(sheet, state, who, onStep) {
  const src = String(sheet.src || '');
  if (!/^apps\/[a-z0-9-]+\/[\w.-]+\.html$/.test(src)) throw new Error('앱 주소가 올바르지 않아요');
  const appId = src.split('/')[1], BOOT = 'ws:boot:' + appId;
  let prevBoot = null; try { prevBoot = sessionStorage.getItem(BOOT); } catch (e) { }
  const hello = { who: { cls: who.cls, num: who.num, name: who.name, preview: false }, state: state || null, submitted: null };
  try { sessionStorage.setItem(BOOT, JSON.stringify(hello)); } catch (e) { }
  const fr = document.createElement('iframe');
  fr.setAttribute('aria-hidden', 'true'); fr.tabIndex = -1;
  fr.style.cssText = `position:fixed;left:-${W + 4000}px;top:0;width:${W}px;height:900px;border:0;background:#fff;pointer-events:none`;
  // 손수 연결한 앱은 'ready' 를 보내고 'hello' 를 기다린다 — 이 액자에게만 대답(저장·제출은 무시)
  const onMsg = e => {
    if (e.source !== fr.contentWindow || e.origin !== location.origin || !e.data || e.data.ws !== 1) return;
    if (e.data.type === 'ready') fr.contentWindow.postMessage({ ws: 1, type: 'hello', data: hello }, location.origin);
  };
  window.addEventListener('message', onMsg);
  try {
    await new Promise((ok, no) => { fr.onload = ok; fr.onerror = () => no(new Error('앱을 열지 못했어요')); fr.src = src; document.body.appendChild(fr); setTimeout(() => no(new Error('앱이 너무 늦게 열려요')), 20000); });
    const win = fr.contentWindow, doc = fr.contentDocument;
    if (onStep) onStep('앱 여는 중…');
    try { if (doc.fonts && doc.fonts.ready) await Promise.race([doc.fonts.ready, sleep(2500)]); } catch (e) { }
    await sleep(1400);                         // 앱이 상태를 되살리고 그림(SVG·캔버스)을 다시 그릴 시간
    expand(doc);
    await sleep(350);
    const h2c = await loadLib(win);
    const total = Math.max(doc.documentElement.scrollHeight, doc.body.scrollHeight, 400);
    fr.style.height = Math.min(total, 30000) + 'px';
    await sleep(200);
    const pieces = cutsOf(doc, total).slice(0, 24);   // 너무 긴 앱도 24쪽까지
    const out = [];
    for (let i = 0; i < pieces.length; i++) {
      const [y0, y1] = pieces[i], h = Math.max(40, y1 - y0);
      if (onStep) onStep(`${i + 1}/${pieces.length}쪽 찍는 중…`);
      const shot = await h2c(doc.body, { x: 0, y: y0, width: W, height: h, windowWidth: W, windowHeight: Math.min(total, 30000), scrollX: 0, scrollY: 0, scale: 1, backgroundColor: '#ffffff', logging: false, useCORS: true });
      // 머리띠를 붙인 한 쪽(A4 비율 칸, 아래는 흰 여백)
      const cv = document.createElement('canvas'); cv.width = W; cv.height = HEAD + PH;
      const c = cv.getContext('2d');
      c.fillStyle = '#ffffff'; c.fillRect(0, 0, cv.width, cv.height);
      c.fillStyle = '#2f3b52'; c.fillRect(0, 0, W, HEAD);
      c.fillStyle = '#ffffff'; c.font = 'bold 22px Pretendard, "Apple SD Gothic Neo", sans-serif'; c.textBaseline = 'middle';
      c.fillText(String(sheet.title || '').slice(0, 34), 20, HEAD / 2);
      c.font = '18px Pretendard, "Apple SD Gothic Neo", sans-serif'; c.textAlign = 'right';
      c.fillText(`${who.cls}반 ${who.num}번 ${who.name || ''} · ${i + 1}/${pieces.length}쪽`, W - 20, HEAD / 2);
      c.textAlign = 'left';
      c.drawImage(shot, 0, HEAD);
      shot.width = shot.height = 0;
      out.push({ name: `${i + 1}쪽`, blob: await toBlob(cv), w: cv.width, h: cv.height });
      cv.width = cv.height = 0;                // 메모리 바로 돌려주기(아이패드)
    }
    if (!out.length) throw new Error('찍을 내용이 없어요');
    return out;
  } finally {
    window.removeEventListener('message', onMsg);
    fr.remove();
    try { if (prevBoot == null) sessionStorage.removeItem(BOOT); else sessionStorage.setItem(BOOT, prevBoot); } catch (e) { }
  }
}
