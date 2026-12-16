/* hub-roster.js — 📋 체크보드 명단 가져오기 (자체개발앱 공용, 2026-12-16)
 *
 * 명단은 '우리반 체크보드'(classcheck)에 한 번만 올리고, 다른 앱의 선생님 화면은 그 명단을 가져다 쓴다.
 *   HubRoster.fetch({ key: '이 앱의 기억 열쇠', mine: true|false }) → Promise<{ list: [{no, name}], className }>
 * - 체크보드 '연결 코드'(apiKey.projectId.region — 체크보드 setup·설정에 나오는 것)를 한 번 물어보고 이 기기에 기억한다.
 *   mine 이 true(이 앱을 만든 선생님의 기본 연결)일 때만 기본 코드를 미리 채운다 — 다른 학교 선생님에게 남의 반 코드가 보이지 않게.
 * - 읽는 것은 체크보드 roster(번호·이름, 전학 간 학생 제외)뿐. 엔진 wonri-engine/v1/bank-client.js 의 roster() 를 쓴다(익명 로그인).
 * - 가져온 명단은 화면의 명단 칸에 채우기만 한다. 저장은 선생님이 확인하고 누른다.
 */
(function () {
  var DEFAULT = 'AIzaSyD5dz7lP6ms7ugJcKFAJkzSB1kgjJUqdpM.classcheck-a6747.asia-southeast1';
  var URLS = ['../wonri-engine/v1/', 'https://isbg9493-pixel.github.io/wonri-engine/v1/'];
  var lib = null;
  function load() {
    if (lib) return Promise.resolve(lib);
    var i = 0, last;
    function next() {
      if (i >= URLS.length) return Promise.reject(last || new Error('ENGINE'));
      return import(URLS[i++] + 'bank-client.js').then(function (m) { lib = m; return m; }, function (e) { last = e; return next(); });
    }
    return next();
  }
  function saved(key) { try { return localStorage.getItem(key) || ''; } catch (e) { return ''; } }
  async function fetchRoster(o) {
    o = o || {};
    var key = o.key || 'hub_roster_code';
    var ask = ['체크보드 연결 코드를 넣어 주세요.\n(체크보드 설정·연결 안내에 나오는 apiKey.프로젝트.지역 모양의 글자 — 한 번 넣으면 이 기기가 기억해요)', saved(key) || (o.mine ? DEFAULT : '')];
    // 앱 안 입력 창(appkit.js)이 있으면 그것으로, 없는 앱이면 브라우저 기본 창
    var code = await (window.AK ? AK.prompt(ask[0], ask[1]) : Promise.resolve(window.prompt(ask[0], ask[1])));
    if (code === null) return Promise.reject(new Error('CANCEL'));
    code = String(code).trim();
    return load().then(function (m) {
      if (!m.configFromCode(code)) throw new Error('BAD_CODE');
      return m.connectHub(code, { name: 'roster-hub' });
    }).then(function (hub) {
      return Promise.all([hub.roster(), hub.className().catch(function () { return ''; })]);
    }).then(function (v) {
      try { localStorage.setItem(key, code); } catch (e) {}
      return { list: v[0].map(function (x) { return { no: x.no, name: x.name }; }), className: v[1] || '' };
    });
  }
  /** 오류 → 선생님이 읽을 한 줄 */
  function why(e) {
    var m = String((e && (e.code || e.message)) || e);
    if (/CANCEL/.test(m)) return '';
    if (/BAD_CODE/.test(m)) return '연결 코드 모양이 달라요. 체크보드 설정에서 다시 복사해 주세요.';
    if (/permission|denied/i.test(m)) return '체크보드가 명단 읽기를 막았어요. 연결 코드가 맞는지 확인해 주세요.';
    if (/TIMEOUT|network|Failed to fetch|ENGINE|import/i.test(m)) return '체크보드에 연결하지 못했어요. 인터넷을 확인하고 다시 눌러 주세요.';
    return '명단을 가져오지 못했어요: ' + m;
  }
  window.HubRoster = { fetch: fetchRoster, why: why, DEFAULT: DEFAULT };
})();
