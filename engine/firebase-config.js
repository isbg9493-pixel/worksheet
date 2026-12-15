// Firebase 연결 설정
// - 이 값들은 '주소'일 뿐이라 공개돼도 괜찮아요. 실제 잠금은 database.rules.json(보안 규칙)이 합니다.
// - apiKey나 databaseURL이 비어 있으면 '파일 제출 모드'로 동작해요(제출 = 엑셀 저장).
export default {
  // 선생님 구글 계정 (보안 규칙의 TEACHER_EMAIL과 똑같이)
  teacherEmail: 'isbg9493@gmail.com',

  // (선택) App Check: 구글 클라우드 reCAPTCHA Enterprise '웹' 키(체크박스 끔). 비워 두면 꺼짐.
  // 키를 넣고 며칠 지켜본 뒤에만 Firebase 콘솔에서 '시행(Enforce)'을 켜요. (README 참고)
  appCheckKey: '',

  firebase: {
    apiKey: 'AIzaSyBet_L1CgC7gucC1UXO4sYbRAfKvPju4y4',
    authDomain: 'worksheet-2643c.firebaseapp.com',
    databaseURL: 'https://worksheet-2643c-default-rtdb.asia-southeast1.firebasedatabase.app',
    projectId: 'worksheet-2643c',
    storageBucket: 'worksheet-2643c.firebasestorage.app',
    messagingSenderId: '220400178204',
    appId: '1:220400178204:web:2106b0f02c03e1a12cfbd9'
  }
};
