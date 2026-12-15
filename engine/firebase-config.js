// Firebase 연결 설정
// - 이 값들은 '주소'일 뿐이라 공개돼도 괜찮아요. 실제 잠금은 database.rules.json(보안 규칙)이 합니다.
// - apiKey나 databaseURL이 비어 있으면 '파일 제출 모드'로 동작해요(제출 = 엑셀 저장).
export default {
  // 선생님 구글 계정 (보안 규칙의 TEACHER_EMAIL과 똑같이)
  teacherEmail: '',

  firebase: {
    apiKey: '',
    authDomain: '',
    databaseURL: '',
    projectId: '',
    appId: ''
  }
};
