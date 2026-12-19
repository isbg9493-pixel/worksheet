// 웹앱 학습지(type:'app') → 쪽마다 사진(JPEG) — PDF 쪽을 그림으로 내보내듯이 (2026-12-18)
// 앱마다 생김새가 달라 일반 학습지처럼 json 으로 다시 그릴 수 없다 → 앱을 화면 밖 액자(iframe)에 학생 상태로 띄우고,
// 숨어 있는 단계·쪽을 모두 펼친 뒤 html2canvas(vendor, 저장소 안 파일)로 찍어 A4 비율로 자른다.
// 쓰는 곳: 학생 '저장하기'(기기에 있는 A._app), 현황판 '이 학생 사진 엑셀'·'학생별 사진 엑셀'(서버 임시저장 drafts 의 A._app)
// 서버에 새로 저장하는 것은 없다. 실패하면 부르는 쪽이 값만 든 엑셀로 넘어간다.

const W = 1024;                       // 찍는 너비(아이패드 가로 액자와 비슷)
const PH = Math.round(W * 1.414);     // 한 쪽 높이(A4 세로 비율)
const HEAD = 56;                      // 쪽 위 머리띠(제목·이름·쪽 번호)
const sleep = ms => new Promise(r => setTimeout(r, ms));
/** 화면이 조용해질 때까지(글·상자가 idle ms 동안 안 바뀜) 기다리되 least~most 사이 — 고정으로 오래 기다리던 것을 줄임(2026-12-19) */
function quiet(doc, least, most, idle = 150) {
  return new Promise(ok => {
    const t0 = Date.now(); let last = Date.now(), done = false;
    const mo = new doc.defaultView.MutationObserver(() => { last = Date.now(); });
    try { mo.observe(doc.body, { subtree: true, childList: true, attributes: true, characterData: true }); } catch (e) { }
    const tick = () => {
      if (done) return;
      const now = Date.now();
      if ((now - t0 >= least && now - last >= idle) || now - t0 >= most) { done = true; mo.disconnect(); doc.defaultView.requestAnimationFrame(() => doc.defaultView.requestAnimationFrame(() => ok())); return; }
      setTimeout(tick, 40);
    };
    tick();
  });
}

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
const NOPE = /(start|intro|login|welcome|modal|pop|dialog|overlay|toast|lightbox|zoom|help|tip|hint|ans(wer)?|example|key|solution|정답|spoiler|cover|splash|intro-?pop|confetti|wsauto)/i;
function expand(doc, noReveal) {
  const win = doc.defaultView;
  const old = doc.getElementById('ws-snap-css'); if (old) old.remove();
  const st = doc.createElement('style'); st.id = 'ws-snap-css';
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
  const revealed = [];
  for (let pass = 0; pass < 4 && !noReveal; pass++) {
    let changed = 0;
    doc.body.querySelectorAll('*').forEach(el => {
      if (el.classList.contains('ws-x')) return;
      const cs = win.getComputedStyle(el);
      if ((cs.display === 'none' || el.hidden) && isBox(el)) {
        if (!(el.textContent || '').trim() && !el.querySelector('img,svg,canvas,input,textarea,select')) return;
        revealed.push([el, el.hidden]); el.hidden = false; el.classList.add('ws-x'); changed++;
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
  return revealed;
}
// 펼친 것 되돌리기(단계를 하나씩 눌러 찍을 앱은 '지금 보이는 화면'만 찍어야 같은 내용이 쪽마다 겹치지 않는다)
function unreveal(doc, list) { list.forEach(([el, h]) => { el.classList.remove('ws-x'); el.hidden = h; }); doc.querySelectorAll('.ws-x').forEach(el => el.classList.remove('ws-x')); }

/* 단계 단추 찾기 (2026-12-19 '맨 마지막 단계만 들어와요'): 많은 앱이 지금 단계만 그려 두고(innerHTML) 나머지는 DOM 에 없다
 *  → 펼치기로는 못 보이므로, 단계 띠·탭 단추를 차례로 눌러 단계마다 찍는다.
 *  1순위 data-step·data-tab·role=tab · 2순위 단계 띠처럼 생긴 줄(steps·tabs·stages·dots·nav) 안의 단추 · 3순위 data-go(다음 단계 단추) */
const BAR = /(^|[\s_-])(steps?|step-?bar|tabs?|tab-?bar|stages?|dots|nav|progress|crumbs?)($|[\s_-])/i;
function navs(doc) {
  const win = doc.defaultView;
  const ok = el => {
    if (el.closest('dialog,[role="dialog"]')) return false;
    const cls = (el.className && el.className.baseVal != null ? el.className.baseVal : el.className) || '';
    if (NOPE.test(cls + ' ' + el.id)) return false;
    const cs = win.getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    return /^(BUTTON|A|LI|SPAN|DIV)$/.test(el.tagName) && !el.disabled;
  };
  const uniq = (list, key) => { const seen = new Set(); return list.filter(el => { const k = key(el); if (!k || seen.has(k)) return false; seen.add(k); return true; }); };
  let list = uniq([...doc.querySelectorAll('[data-step]:not(section):not(article),[data-tab]:not(section):not(article),[role="tab"]')].filter(ok),
    el => el.dataset.step || el.dataset.tab || el.textContent.trim());
  if (list.length >= 2) return list.map(el => ({ sel: el.dataset.step != null ? '[data-step="' + el.dataset.step + '"]' : el.dataset.tab != null ? '[data-tab="' + el.dataset.tab + '"]' : null, text: el.textContent.trim(), el }));
  const bars = [...doc.querySelectorAll('nav,ol,ul,div')].filter(b => BAR.test(((b.className && b.className.baseVal != null ? b.className.baseVal : b.className) || '') + ' ' + b.id));
  for (const b of bars) {
    const bt = [...b.querySelectorAll('button,a')].filter(ok);
    if (bt.length >= 2) return uniq(bt, el => el.textContent.trim() || el.getAttribute('aria-label')).map(el => ({ sel: null, text: el.textContent.trim(), el }));
  }
  list = uniq([...doc.querySelectorAll('[data-go]')].filter(ok), el => el.dataset.go);
  return list.length >= 2 ? list.map(el => ({ sel: '[data-go="' + el.dataset.go + '"]', text: el.textContent.trim(), el })) : [];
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

/* html2canvas 1.4 는 새 색 함수(color-mix → 계산하면 color(srgb …), oklch, lab …)를 읽지 못하고 멈춘다
 *  → 찍기 전 복사본에서 그런 색을 rgb 로 바꿔 박아 둔다(세도 앱이 여기서 멈췄음) */
const NEWC = /(color\(|oklch\(|oklab\(|lab\(|lch\()/i;
const CPROPS = ['color', 'background-color', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color', 'outline-color', 'text-decoration-color', 'fill', 'stroke', 'box-shadow', 'text-shadow', 'background-image', 'caret-color', 'column-rule-color'];
function toRgb(fn) {
  const m = fn.match(/^(\w+)\(([^)]*)\)$/); if (!m) return 'rgb(128,128,128)';
  const f = m[1].toLowerCase(), parts = m[2].replace(/,/g, ' ').split('/'), a = parts[1] != null ? parseFloat(parts[1]) * (/%/.test(parts[1]) ? 0.01 : 1) : 1;
  let v = parts[0].trim().split(/\s+/), r, g, b;
  const num = (x, pct) => /%/.test(x) ? parseFloat(x) / 100 * pct : parseFloat(x);
  if (f === 'color') { v = v.slice(1); r = num(v[0], 1); g = num(v[1], 1); b = num(v[2], 1); }
  else if (f === 'oklch' || f === 'oklab') {
    const L = num(v[0], 1), A = f === 'oklab' ? num(v[1], 0.4) : num(v[1], 0.4) * Math.cos(parseFloat(v[2]) * Math.PI / 180), B = f === 'oklab' ? num(v[2], 0.4) : num(v[1], 0.4) * Math.sin(parseFloat(v[2]) * Math.PI / 180);
    const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, mm = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s2 = (L - 0.0894841775 * A - 1.2914855480 * B) ** 3;
    const g2 = x => (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055);
    r = g2(4.0767416621 * l - 3.3077115913 * mm + 0.2309699292 * s2); g = g2(-1.2684380046 * l + 2.6097574011 * mm - 0.3413193965 * s2); b = g2(-0.0041960863 * l - 0.7034186147 * mm + 1.7076147010 * s2);
  } else { const L = num(v[0], 100) / 100; r = g = b = L; }   // lab·lch: 밝기만 살린 회색(드묾)
  const c = x => Math.max(0, Math.min(255, Math.round((isFinite(x) ? x : 0.5) * 255)));
  return `rgba(${c(r)},${c(g)},${c(b)},${isFinite(a) ? a : 1})`;
}
function fixColors(cdoc) {
  const win = cdoc.defaultView;
  // html2canvas 는 안쪽으로 줄인 그림자(box-shadow 의 음수 spread)를 상자 전체를 덮는 회색으로 그린다 → 찍을 때만 그림자를 뺀다
  const ns = cdoc.createElement('style'); ns.textContent = '*{box-shadow:none!important}'; cdoc.head.appendChild(ns);
  cdoc.querySelectorAll('*').forEach(el => {
    const cs = win.getComputedStyle(el);
    CPROPS.forEach(pr => {
      const v = cs.getPropertyValue(pr);
      if (v && NEWC.test(v)) el.style.setProperty(pr, v.replace(/(color|oklch|oklab|lab|lch)\([^()]*\)/gi, toRgb), 'important');
    });
  });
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
    await quiet(doc, 500, 1400, 250);          // 앱이 상태를 되살리고 그림(SVG·캔버스)을 다시 그릴 시간 — 조용해지면 바로(0.5~1.4초)
    const h2c = await loadLib(win);
    // 지금 화면을 펼쳐 찍고 → 단계 단추가 있으면 차례로 눌러 단계마다 찍는다(같은 화면은 한 번만)
    // 같은 화면 거르기: 글이 똑같은 화면은 한 번만(단계 단추와 다음 단추가 같은 화면을 열 때)
    const shots = [], seen = new Set(), MAXP = 40; let count = 0;
    const lines = () => (doc.body.innerText || '').split('\n').map(x => x.replace(/\s+/g, ' ').trim()).filter(x => x.length > 1);
    let firstLines = [];
    const fresh = L => !seen.has(L.join('\n'));   // 똑같은 화면만 거름(문제 카드끼리는 화면 틀이 같아도 다른 쪽)
    let walkMode = false;
    async function grab(label, isFirst) {
      expand(doc, walkMode);
      await quiet(doc, 60, 350, 80);
      const L = lines(); if (!L.length || count >= MAXP) return null;
      if (isFirst) firstLines = L; else { if (!fresh(L)) return null; seen.add(L.join('\n')); }
      fr.style.height = '900px'; await new Promise(r => win.requestAnimationFrame(r));
      const total = Math.max(doc.documentElement.scrollHeight, doc.body.scrollHeight, 400);
      fr.style.height = Math.min(total, 30000) + 'px';
      await quiet(doc, 80, 250, 80);
      // 빠르게(2026-12-19): 쪽마다 따로 찍으면 문서를 쪽 수만큼 복사·그리기 해서 느렸다 → 큰 덩어리(최대 1만 px — 아이패드 캔버스 한도 안)로 한 번 찍고 잘라 쓴다
      const got = [], CH = 10000, pieces = cutsOf(doc, total);
      let chunk = null, c0 = 0, c1 = 0;
      for (const [y0, y1] of pieces) {
        if (count >= MAXP) break;
        count++;
        if (onStep) onStep(`${count}쪽 찍는 중…`);
        if (!chunk || y1 > c1) {
          if (chunk) chunk.width = chunk.height = 0;
          c0 = y0; c1 = Math.min(total, y0 + CH);
          while (pieces.some(([a, b]) => a >= c0 && a < c1 && b > c1) && c1 < total) c1 = pieces.find(([a, b]) => a >= c0 && a < c1 && b > c1)[0];   // 쪽이 덩어리 경계에 걸치면 그 쪽은 다음 덩어리로
          if (c1 <= y0) c1 = Math.min(total, y1);
          chunk = await h2c(doc.body, { x: 0, y: c0, width: W, height: Math.max(40, c1 - c0), windowWidth: W, windowHeight: Math.min(total, 30000), scrollX: 0, scrollY: 0, scale: 1, backgroundColor: '#ffffff', logging: false, useCORS: true, onclone: fixColors });
        }
        const h = Math.max(40, y1 - y0), cv = document.createElement('canvas'); cv.width = W; cv.height = h;
        cv.getContext('2d').drawImage(chunk, 0, y0 - c0, W, h, 0, 0, W, h);
        got.push({ label, cv });
      }
      if (chunk) chunk.width = chunk.height = 0;
      return got;
    }
    const rev = expand(doc);
    const steps = navs(doc);
    // 펼치기만으로 단계 상자가 단계 단추만큼 보이면 = 모든 단계가 DOM 에 있는 앱(풍속화·감상 앱) → 한 번에 찍기
    //  아니면(지금 단계만 그려 두는 앱) → 펼친 것을 되돌리고 단계 단추를 차례로 눌러 '보이는 화면'만 찍기
    const inDom = rev.length >= 2 && rev.length >= steps.length - 1;
    if (steps.length && !inDom) { unreveal(doc, rev); walkMode = true; }
    const clickStep = async (st) => {
      const el = (st.sel && doc.querySelector(st.sel)) || (st.el.isConnected ? st.el : [...doc.querySelectorAll('button,a')].find(b => b.textContent.trim() === st.text));
      if (!el) return false;
      try { el.click(); } catch (e) { return false; }
      await quiet(doc, 120, 650); return true;   // 단계가 그려지면 바로(예전엔 늘 0.65초)
    };
    if (inDom && steps.length) {
      // 단계마다 한 번씩 눌러 두기만 한다(마지막 단계에서야 그려지는 '정리표' 같은 것이 채워지게) → 한 번에 찍기
      for (let k = 0; k < steps.length; k++) { if (onStep) onStep(`${k + 1}/${steps.length}단계 여는 중…`); await clickStep(steps[k]); }
      const all = await grab('', false); if (all) shots.push(...all);
    }
    const first = inDom && steps.length ? null : await grab('지금 화면', true);
    if (!inDom && steps.length) {
      const walked = [];
      for (let k = 0; k < steps.length && count < MAXP; k++) {
        const st = steps[k];
        if (onStep) onStep(`${k + 1}/${steps.length}단계 여는 중…`);
        if (!(await clickStep(st))) continue;
        const g = await grab(st.text.slice(0, 24)); if (g) walked.push(...g);
      }
      shots.push(...walked);
      if (first && first.length && !fresh(firstLines)) count -= first.length;
      if (first && first.length && fresh(firstLines)) shots.push(...first.map(x => Object.assign(x, { label: '지금 화면' })));   // 단계 어디에도 없던 '지금 화면'(결과·끝 화면 등)은 뒤에
    } else if (first) shots.push(...first);
    const labeled = !inDom && steps.length;
    const out = [];
    for (let i = 0; i < shots.length; i++) {
      const shot = shots[i].cv;
      // 머리띠를 붙인 한 쪽(A4 비율 칸, 아래는 흰 여백)
      const cv = document.createElement('canvas'); cv.width = W; cv.height = HEAD + PH;
      const c = cv.getContext('2d');
      c.fillStyle = '#ffffff'; c.fillRect(0, 0, cv.width, cv.height);
      c.fillStyle = '#2f3b52'; c.fillRect(0, 0, W, HEAD);
      c.fillStyle = '#ffffff'; c.font = 'bold 22px Pretendard, "Apple SD Gothic Neo", sans-serif'; c.textBaseline = 'middle';
      const lab = labeled && shots[i].label ? ' · ' + shots[i].label : '';
      c.fillText((String(sheet.title || '').slice(0, 26) + lab).slice(0, 44), 20, HEAD / 2);
      c.font = '18px Pretendard, "Apple SD Gothic Neo", sans-serif'; c.textAlign = 'right';
      c.fillText(`${who.cls}반 ${who.num}번 ${who.name || ''} · ${i + 1}/${shots.length}쪽`, W - 20, HEAD / 2);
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
