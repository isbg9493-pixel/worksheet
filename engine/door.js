// 공용 로그인 화면 (대문·현황판·학습지 입장·내 책장)
// 화면 전체를 덮는 유리 카드. mode: 'both'(학생+선생님) | 'student'(열쇠) | 'teacher'(구글)
// onKey(열쇠문자열) / onGoogle() 은 실패하면 오류 문장을, 성공하면 null 을 돌려줌
import { esc, readLS, writeLS } from './common.js';
import { isShared, setShared } from './keys.js';

const AVATAR = '<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="38" r="18"/><path d="M16 92c2-20 16-32 34-32s32 12 34 32z"/></svg>';
const KEY = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="12" r="4.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 12h10M18 12v4M21 12v3" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/></svg>';
const PERSON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4" fill="currentColor"/><path d="M4 21c1-5 4-7 8-7s7 2 8 7z" fill="currentColor"/></svg>';

export function closeDoor() {
  const d = document.getElementById('door2'); if (d) d.remove();
  document.body.classList.remove('d2-on');
}

export function showDoor({ mode = 'both', title = '학습지 저장소', sub = '', msg = '', onKey, onGoogle } = {}) {
  closeDoor();
  const d = document.createElement('div');
  d.className = 'door2'; d.id = 'door2';
  let role = mode === 'both' ? (readLS('ws:door') === 't' ? 't' : 's') : (mode === 'teacher' ? 't' : 's');
  d.innerHTML = `<div class="d2-bg" aria-hidden="true"><i></i><i></i><i></i></div>
    <div class="d2-card" role="dialog" aria-modal="true" aria-labelledby="d2t">
      <div class="d2-av">${AVATAR}</div>
      <h1 class="d2-title" id="d2t">${esc(title)}</h1>
      ${sub ? `<p class="d2-sub">${esc(sub)}</p>` : ''}
      ${mode === 'both' ? `<div class="d2-seg" role="tablist"><button type="button" role="tab" data-m="s">학생</button><button type="button" role="tab" data-m="t">선생님</button></div>` : ''}
      <form class="d2-s" novalidate>
        <label class="d2-field">${KEY}<input name="k" placeholder="책장 열쇠 8글자" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="책장 열쇠"></label>
        <p class="d2-help">열쇠 카드의 QR을 카메라로 찍어도 돼요</p>
        <label class="d2-chk"><input type="checkbox" name="shared"${isShared() ? ' checked' : ''}> 여러 명이 같이 쓰는 아이패드예요 <small>(다 하면 열쇠를 잊어요)</small></label>
        <button class="d2-btn" type="submit">들어가기</button>
      </form>
      <div class="d2-t">
        <div class="d2-field d2-static">${PERSON}<span>선생님 구글 계정</span></div>
        <p class="d2-help">한 번 로그인하면 로그아웃 전까지 유지돼요</p>
        <button class="d2-btn" type="button" data-g>구글 계정으로 로그인</button>
      </div>
      <p class="d2-err" role="alert">${esc(msg)}</p>
    </div>`;
  document.body.append(d); document.body.classList.add('d2-on');

  const $d = s => d.querySelector(s), err = m => { $d('.d2-err').textContent = m || ''; };
  const paint = () => {
    $d('.d2-s').hidden = role !== 's'; $d('.d2-t').hidden = role !== 't';
    d.querySelectorAll('[data-m]').forEach(b => { b.classList.toggle('on', b.dataset.m === role); b.setAttribute('aria-selected', String(b.dataset.m === role)); });
  };
  paint();
  d.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { role = b.dataset.m; writeLS('ws:door', role); err(''); paint(); if (role === 's') $d('input').focus(); });
  const busy = (btn, on, label) => { btn.disabled = on; btn.textContent = label; };
  $d('.d2-s').onsubmit = async e => {
    e.preventDefault();
    const btn = $d('.d2-s .d2-btn'); busy(btn, true, '확인하는 중…'); err('');
    setShared($d('[name=shared]').checked);
    const m = onKey ? await onKey($d('input').value) : '열쇠로 들어갈 수 없어요.';
    if (m !== null && document.body.contains(d)) { busy(btn, false, '들어가기'); err(m); }
  };
  $d('[data-g]').onclick = async () => {
    const btn = $d('[data-g]'); busy(btn, true, '로그인하는 중…'); err('');
    const m = onGoogle ? await onGoogle() : '선생님 로그인을 쓸 수 없어요.';
    if (m !== null && document.body.contains(d)) { busy(btn, false, '구글 계정으로 로그인'); err(m); }
  };
  if (role === 's') setTimeout(() => $d('input') && $d('input').focus({ preventScroll: true }), 50);
  return { error: err, close: closeDoor };
}
