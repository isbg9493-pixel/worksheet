// 과목 세팅: 순서, 코드(학습지 id 앞자리), 한 글자 표시, 기본 색
// 학습지 json에 theme가 없으면 과목 색을 씀
export const SUBJECTS = [
  { code: 'kor', name: '국어', mark: '국', main: '#2f6b3a', accent: '#d9481f', soft: '#f6c431' },
  { code: 'soc', name: '사회', mark: '사', main: '#9a4a1f', accent: '#1f6f8b', soft: '#f2c14e' },
  { code: 'mat', name: '수학', mark: '수', main: '#1f4fa3', accent: '#e4572e', soft: '#ffd23f' },
  { code: 'sci', name: '과학', mark: '과', main: '#0f6f73', accent: '#ff6b35', soft: '#9be7c4' },
  { code: 'eng', name: '영어', mark: '영', main: '#5b3b9a', accent: '#ff5d8f', soft: '#ffd166' },
  { code: 'mus', name: '음악', mark: '음', main: '#b0174f', accent: '#3a86ff', soft: '#ffd6e0' },
  { code: 'art', name: '미술', mark: '미', main: '#b8560a', accent: '#2a9d8f', soft: '#ffe066' },
  { code: 'cre', name: '창체', mark: '창', main: '#c8414f', accent: '#2a9d8f', soft: '#ffd6a5' },
  { code: 'prj', name: '프로젝트', mark: '프', main: '#264653', accent: '#e76f51', soft: '#e9c46a' }
];
const FALLBACK = { code: 'etc', name: '기타', mark: '기', main: '#3d4a43', accent: '#d9481f', soft: '#f6c431' };
export const subjectOf = name => SUBJECTS.find(s => s.name === name || s.code === name) || { ...FALLBACK, name: name || '기타' };
