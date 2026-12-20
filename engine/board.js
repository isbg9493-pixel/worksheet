// 🧷 모둠 게시판 (패들릿 대신 학습지 안에서) — 2026-12-20
// 학습지 json 의 boards:[{ id, title, prompt, cards:[{ id, title, svg }] }] 를 쓴다.
// 데이터: boards/{학습지}/{게시판}/{반}/{반-번호} = { c:{name,card,text,at}, h:숨김(선생님), hearts:{반-번호:true}, cm:{id:{slot,name,text,at}} }
//        members/{uid} = { key, slot }  ← 책장 열쇠로 '이 기기 = 이 학생'을 서버에 알림(같은 반 글만 읽게 하는 근거)
// 학생: 같은 반 글 읽기, 내 글 하나(고쳐 올리기), 하트, 댓글(내 것만 지우기). 선생님 숨김 글은 학생에게 안 보임(내 글이면 '가려졌어요').
// 선생님(board.html): 반 고르기, 이름 보이기/가리기(기본 가림 — 교실 TV), 글 숨기기·지우기, 댓글 지우기, 게시판 닫기(state/{학습지}/boardClosed).
import { firebase, anonUser, authReady, isTeacher, esc } from './common.js';

const CSS = `
.bd{display:flex;flex-direction:column;gap:12px;font-family:inherit}
.bd-note{font-size:14px;color:var(--sub,#5b5b62);margin:0}
.bd-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(118px,1fr));gap:8px}
.bd-card{border:1.5px solid var(--line,#d1d1d6);background:var(--paper,#fff);border-radius:14px;padding:6px;cursor:pointer;display:flex;flex-direction:column;gap:4px;box-shadow:0 3px 0 var(--line,#d1d1d6);transition:transform .08s,box-shadow .08s;color:inherit;font:inherit}
.bd-card:active{transform:translateY(2px);box-shadow:0 1px 0 var(--line,#d1d1d6)}
.bd-card.sel{border-color:var(--accf,#0071ec);box-shadow:0 3px 0 var(--accf,#0071ec);background:var(--acct,#e5f0ff)}
.bd-card svg,.bd-post svg{width:100%;height:auto;display:block;border-radius:9px}
.bd-card span{font-size:13px;font-weight:600;text-align:center;line-height:1.3}
.bd-row{display:flex;gap:10px;align-items:flex-start;flex-wrap:wrap}
.bd-row textarea{flex:1 1 260px;min-height:64px;border:1.5px solid var(--line,#d1d1d6);border-radius:12px;padding:10px 12px;font:inherit;font-size:17px;background:var(--paper,#fff);color:inherit;resize:vertical}
.bd-btn{border:1.5px solid var(--line,#d1d1d6);background:var(--paper,#fff);color:var(--acc,#0062ce);border-radius:12px;min-height:44px;padding:8px 14px;font:inherit;font-weight:600;font-size:16px;cursor:pointer;box-shadow:0 3px 0 var(--line,#d1d1d6)}
.bd-btn:active{transform:translateY(2px);box-shadow:0 1px 0 var(--line,#d1d1d6)}
.bd-btn.go{background:var(--accf,#0071ec);border-color:var(--accf,#0071ec);color:#fff;box-shadow:0 3px 0 #00418a}
.bd-btn[disabled]{opacity:.45;pointer-events:none}
.bd-msg{font-size:15px;font-weight:600;margin:0;min-height:1.3em}
.bd-msg.ok{color:var(--ok,#1a7f37)}.bd-msg.no{color:var(--no,#c41e12)}
.bd-wall{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px;align-items:start}
.bd-post{background:var(--paper2,#f2f2f7);border-radius:16px;padding:10px;display:flex;flex-direction:column;gap:6px;position:relative}
.bd-post.mine{outline:2.5px solid var(--accf,#0071ec)}
.bd-post.hid{opacity:.55}
.bd-post .who{font-size:13px;color:var(--sub,#5b5b62);font-weight:600}
.bd-post .ct{font-size:12px;color:var(--sub,#5b5b62)}
.bd-post p{margin:0;font-size:16px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere}
.bd-acts{display:flex;gap:6px;flex-wrap:wrap}
.bd-acts button{border:0;background:var(--paper,#fff);border-radius:999px;min-height:36px;padding:4px 12px;font:inherit;font-size:14px;font-weight:600;cursor:pointer;color:inherit}
.bd-acts .on{color:#d70015}
.bd-cm{display:flex;flex-direction:column;gap:4px;border-top:1px solid var(--line,#d1d1d6);padding-top:6px}
.bd-cm div{font-size:14px;line-height:1.45;overflow-wrap:anywhere}
.bd-cm b{font-size:12px;color:var(--sub,#5b5b62);margin-right:4px}
.bd-cm .x{border:0;background:none;color:var(--no,#c41e12);font-size:12px;cursor:pointer;padding:0 4px}
.bd-cm form{display:flex;gap:6px}
.bd-cm input{flex:1;min-width:0;border:1.5px solid var(--line,#d1d1d6);border-radius:10px;padding:6px 10px;font:inherit;font-size:16px;background:var(--paper,#fff);color:inherit}
.bd-empty{color:var(--sub,#5b5b62);font-size:15px;padding:12px;text-align:center;grid-column:1/-1}
`;
function style() { if (document.getElementById('bd-css')) return; const s = document.createElement('style'); s.id = 'bd-css'; s.textContent = CSS; document.head.appendChild(s); }
// SVG 는 학습지 json(저장소 안 파일)에서 오지만, 혹시 몰라 스크립트·이벤트·바깥 주소는 지운다
export function safeSvg(s) {
  s = String(s || '');
  if (!/^\s*<svg[\s>]/i.test(s)) return '';
  return s.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '').replace(/(href|src)\s*=\s*("|')\s*(javascript:|https?:)[^"']*\2/gi, '');
}
const slotLabel = (slot, name, show) => { const n = String(slot || '').split('-')[1] || ''; return show ? `${n}번 ${name || ''}`.trim() : `${n}번 친구`; };
const ago = t => { const s = Math.max(0, (Date.now() - (+t || 0)) / 1000); return s < 60 ? '방금' : s < 3600 ? Math.floor(s / 60) + '분 전' : s < 86400 ? Math.floor(s / 3600) + '시간 전' : new Date(+t).toLocaleDateString('ko-KR'); };

/**
 * 게시판을 root 안에 그린다.
 * opt = { sheetId, board:{id,title,prompt,cards}, who:{cls,num,name,key,preview}, mode:'student'|'teacher', cls, showNames, onMine(post|null) }
 * 돌려주는 값: { stop(), setCls(c), setShowNames(b) }
 */
export async function mountBoard(root, opt) {
  style();
  const B = opt.board || {}, cards = (B.cards || []).map(c => ({ ...c, svg: safeSvg(c.svg) })), cardOf = id => cards.find(c => c.id === id);
  const teacherMode = opt.mode === 'teacher';
  let cls = String(opt.cls || (opt.who && opt.who.cls) || 1), showNames = teacherMode ? !!opt.showNames : true;
  const mySlot = opt.who && opt.who.cls && opt.who.num ? `${+opt.who.cls}-${+opt.who.num}` : '';
  let posts = {}, closed = false, pick = '', draft = '', openCm = new Set(), unsub = [], fb = null, me = null, canPost = false, teacher = false;
  const view = { mine: null };

  root.innerHTML = `<div class="bd">${teacherMode ? '' : `<div class="bd-compose"></div>`}<p class="bd-msg" aria-live="polite"></p><div class="bd-wall"></div></div>`;
  const $c = root.querySelector('.bd-compose'), $wall = root.querySelector('.bd-wall'), $msg = root.querySelector('.bd-msg');
  const msg = (t, ok) => { $msg.textContent = t || ''; $msg.className = 'bd-msg' + (t ? (ok ? ' ok' : ' no') : ''); };

  const path = () => `boards/${opt.sheetId}/${B.id}/${cls}`;
  try {
    fb = await firebase();
    if (fb) {
      me = await (teacherMode ? authReady(fb) : anonUser(fb));
      teacher = isTeacher(me);
      if (!teacherMode && opt.who && opt.who.key && !opt.who.preview && me) {
        await fb.D.set(fb.D.ref(fb.db, `members/${me.uid}`), { key: opt.who.key, slot: mySlot });
        canPost = true;
      }
    }
  } catch (e) { console.warn('board', e); }
  if (!fb) msg('');

  function paintCompose() {
    if (!$c) return;
    const mine = view.mine && view.mine.c;
    if (!pick && mine) pick = mine.card;
    if (!draft && mine) draft = mine.text;
    const note = !fb ? '학습지 저장소에서 열면 반 친구들의 글이 여기 함께 보여요. (지금은 연습 화면)' : opt.who && opt.who.preview ? '선생님 미리보기 — 글을 올릴 수는 없고, 반 게시판을 볼 수 있어요.' : closed ? '선생님이 게시판을 닫았어요. 글은 볼 수만 있어요.' : !canPost ? '책장 열쇠로 들어와야 글을 올릴 수 있어요.' : mine ? '내 글이 게시판에 있어요. 고쳐서 다시 올릴 수 있어요.' : '';
    $c.innerHTML = `<p class="bd-note" style="margin-bottom:6px">${esc(B.prompt || '카드를 하나 고르고, 고른 까닭을 써서 올려요.')}</p>
<div class="bd-cards">${cards.map(c => `<button type="button" class="bd-card ${pick === c.id ? 'sel' : ''}" data-card="${esc(c.id)}">${c.svg}<span>${pick === c.id ? '✔ ' : ''}${esc(c.title)}</span></button>`).join('')}</div>
<div class="bd-row" style="margin-top:8px"><textarea maxlength="300" placeholder="이 카드를 고른 까닭을 써요">${esc(draft)}</textarea>
<button type="button" class="bd-btn go" data-post ${(!canPost || closed) && fb ? 'disabled' : ''}>📌 ${mine ? '고쳐 올리기' : '게시판에 올리기'}</button></div>
${note ? `<p class="bd-note">${esc(note)}</p>` : ''}`;
    $c.querySelector('textarea').oninput = e => { draft = e.target.value; };
  }

  function paintWall() {
    const list = Object.entries(posts).filter(([, p]) => p && p.c).sort((a, b) => (b[1].c.at || 0) - (a[1].c.at || 0));
    const shown = list.filter(([slot, p]) => teacher || !p.h || slot === mySlot);
    $wall.innerHTML = shown.length ? shown.map(([slot, p]) => {
      const c = cardOf(p.c.card), hearts = Object.keys(p.hearts || {}), liked = hearts.includes(mySlot), cms = Object.entries(p.cm || {}).sort((a, b) => (a[1].at || 0) - (b[1].at || 0));
      const nameShown = teacherMode ? showNames : true;
      return `<article class="bd-post ${slot === mySlot ? 'mine' : ''} ${p.h ? 'hid' : ''}" data-slot="${esc(slot)}">
${c ? c.svg : ''}<span class="ct">${c ? esc(c.title) : ''}</span>
<p>${esc(p.c.text)}</p>
<span class="who">${esc(slot === mySlot ? '나' : slotLabel(slot, p.c.name, nameShown))} · ${ago(p.c.at)}${p.h ? ' · 🙈 선생님이 가렸어요' : ''}</span>
<div class="bd-acts"><button type="button" data-heart class="${liked ? 'on' : ''}" ${!canPost && !teacherMode ? 'disabled' : ''}>${liked ? '♥' : '♡'} ${hearts.length}</button><button type="button" data-cmt>💬 ${cms.length}</button>
${teacherMode ? `<button type="button" data-hide>${p.h ? '🙉 보이기' : '🙈 가리기'}</button><button type="button" data-del>🗑 지우기</button>` : slot === mySlot ? '<button type="button" data-del>내 글 지우기</button>' : ''}</div>
${openCm.has(slot) ? `<div class="bd-cm">${cms.map(([id, m]) => `<div><b>${esc(m.slot === mySlot ? '나' : slotLabel(m.slot, m.name, nameShown))}</b>${esc(m.text)}${teacherMode || m.slot === mySlot ? ` <button type="button" class="x" data-cdel="${esc(id)}">지우기</button>` : ''}</div>`).join('') || '<div style="color:var(--sub,#5b5b62)">아직 댓글이 없어요.</div>'}
${!teacherMode && canPost && !closed ? `<form data-cform><input maxlength="150" placeholder="따뜻한 댓글을 남겨요" aria-label="댓글"><button class="bd-btn" type="submit">달기</button></form>` : ''}</div>` : ''}
</article>`;
    }).join('') : `<div class="bd-empty">${fb ? '아직 올라온 글이 없어요. 첫 글을 올려 볼까요?' : '친구들 글은 학습지 저장소에서 볼 수 있어요.'}</div>`;
  }

  function subscribe() {
    unsub.forEach(u => u()); unsub = [];
    if (!fb) { paintCompose(); paintWall(); return; }
    unsub.push(fb.D.onValue(fb.D.ref(fb.db, path()), s => {
      posts = s.val() || {}; view.mine = mySlot ? posts[mySlot] || null : null;
      if (opt.onMine) opt.onMine(view.mine && view.mine.c ? view.mine.c : null);
      paintCompose(); paintWall();
    }, e => { msg('게시판을 불러오지 못했어요. 선생님이 보안 규칙을 새로 게시해야 할 수 있어요.', false); console.warn(e); }));
    unsub.push(fb.D.onValue(fb.D.ref(fb.db, `state/${opt.sheetId}/boardClosed`), s => { closed = s.val() === true; paintCompose(); paintWall(); }, () => { }));
  }

  root.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b || !root.contains(b)) return;
    const art = b.closest('[data-slot]'), slot = art && art.dataset.slot;
    try {
      if (b.dataset.card) { pick = b.dataset.card; paintCompose(); return; }
      if ('post' in b.dataset) {
        const text = draft.trim();
        if (!pick) return msg('먼저 카드를 하나 골라요.', false);
        if (text.length < 2) return msg('고른 까닭을 써 주세요.', false);
        const c = { name: String((opt.who && opt.who.name) || '').slice(0, 20), card: pick, text: text.slice(0, 300), at: Date.now() };
        if (!fb) { view.mine = { c }; posts = { [mySlot || 'me']: { c } }; if (opt.onMine) opt.onMine(c); paintWall(); return msg('연습 화면이라 이 기기에만 보여요.', true); }
        await fb.D.set(fb.D.ref(fb.db, `${path()}/${mySlot}/c`), c);
        return msg('게시판에 올렸어요!', true);
      }
      if (!slot) return;
      if ('heart' in b.dataset) { if (!fb || !canPost) return; const r = fb.D.ref(fb.db, `${path()}/${slot}/hearts/${mySlot}`); const on = !!(posts[slot] && posts[slot].hearts && posts[slot].hearts[mySlot]); await (on ? fb.D.remove(r) : fb.D.set(r, true)); return; }
      if ('cmt' in b.dataset) { openCm.has(slot) ? openCm.delete(slot) : openCm.add(slot); paintWall(); return; }
      if ('hide' in b.dataset) { await fb.D.set(fb.D.ref(fb.db, `${path()}/${slot}/h`), posts[slot] && posts[slot].h ? null : true); return; }
      if ('del' in b.dataset) {
        if (!confirmIn(b, teacherMode ? '이 글을 지울까요? (하트·댓글도 함께)' : '내 글을 지울까요?')) return;
        await fb.D.remove(fb.D.ref(fb.db, teacherMode ? `${path()}/${slot}` : `${path()}/${slot}/c`)); if (!teacherMode) { pick = ''; draft = ''; }
        return;
      }
      if (b.dataset.cdel) { await fb.D.remove(fb.D.ref(fb.db, `${path()}/${slot}/cm/${b.dataset.cdel}`)); return; }
    } catch (er) { console.warn(er); msg('저장하지 못했어요. 잠시 뒤 다시 해 봐요.', false); }
  });
  // 지우기는 두 번 눌러야(화면 안 확인 — confirm 창 대신)
  function confirmIn(b, t) { if (b.dataset.sure) return true; b.dataset.sure = '1'; const o = b.textContent; b.textContent = '한 번 더 누르면 지워져요'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = o; } }, 3000); msg(t, false); return false; }
  root.addEventListener('submit', async e => {
    const f = e.target.closest('[data-cform]'); if (!f) return; e.preventDefault();
    const inp = f.querySelector('input'), t = inp.value.trim(), slot = f.closest('[data-slot]').dataset.slot; if (!t || !fb || !canPost) return;
    try { await fb.D.set(fb.D.push(fb.D.ref(fb.db, `${path()}/${slot}/cm`)), { slot: mySlot, name: String((opt.who && opt.who.name) || '').slice(0, 20), text: t.slice(0, 150), at: Date.now() }); inp.value = ''; }
    catch (er) { console.warn(er); msg('댓글을 달지 못했어요.', false); }
  });

  subscribe();
  return {
    stop() { unsub.forEach(u => u()); unsub = []; },
    setCls(c) { cls = String(c); openCm.clear(); subscribe(); },
    setShowNames(v) { showNames = !!v; paintWall(); },
    get closed() { return closed; }
  };
}
