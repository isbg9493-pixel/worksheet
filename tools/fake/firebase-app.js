// 가짜 Firebase SDK (시험용) — tools/e2e.py 가 gstatic 주소 대신 이 파일들을 준다
export const initializeApp = (cfg, name) => ({ options: cfg, name: name || '[DEFAULT]' });
export const getApps = () => [];
export const deleteApp = async () => {};
