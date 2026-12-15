// 엑셀 만들기 (vendor/xlsx.mini.min.js 의 전역 XLSX 사용)
// 학생 파일: '학습지' 시트(사람이 읽는 표) + 'data' 시트(합치기용 1행 키 / 2행 값)
// data 시트 형식은 모든 학습지가 같아야 함 → 바꾸지 말 것
import { todayStr, timeStr, toast, pad2 } from './common.js';

const X = () => { if (typeof XLSX === 'undefined') throw new Error('엑셀 도구를 불러오지 못했어요.'); return XLSX; };

export function saveWB(wb, name) {
  try { X().writeFile(wb, name); return true; }
  catch (e) { console.error(e); toast('엑셀 파일을 만들지 못했어요. 다시 눌러 주세요.'); return false; }
}

const scoreText = sc => sc.map(s => `${s.label} ${s.got}/${s.max}`).join(' · ');

export function studentWorkbook(sheet, model, who, A) {
  const x = X(), sc = model.scores(A), rate = model.doneRate(A);
  const rows = [
    [`${sheet.subject} ${sheet.grade}-${sheet.semester} ${sheet.unit} ${sheet.lesson} 「${sheet.title}」`],
    [`${sheet.grade}학년 ${who.cls}반 ${who.num}번 ${who.name}`, '', `저장: ${todayStr()}`],
    [`완성도 ${rate}%${sc.length ? ' · ' + scoreText(sc) : ''}`],
    [],
    ['영역', '문항', '내 답', '정답']
  ];
  model.cols.forEach(c => rows.push([c.sec, c.label, c.val(A), c.mark ? c.mark(A) : '']));
  const ws = x.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 20 }, { wch: 44 }, { wch: 60 }, { wch: 6 }];
  ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 3 } }, { s: { r: 2, c: 0 }, e: { r: 2, c: 3 } }];
  const keys = ['sheetId', 'cls', 'num', 'name', 'done', ...model.cols.map(c => c.id), ...sc.map(s => 'sc_' + s.key)];
  const vals = [sheet.id, who.cls, who.num, who.name, rate + '%', ...model.cols.map(c => c.val(A)), ...sc.map(s => `${s.got}/${s.max}`)];
  const wb = x.utils.book_new();
  x.utils.book_append_sheet(wb, ws, '학습지');
  x.utils.book_append_sheet(wb, x.utils.aoa_to_sheet([keys, vals]), 'data');
  return wb;
}
export const studentFileName = (sheet, who) => `${sheet.lesson}_${sheet.title}_${who.cls}반${pad2(who.num)}번_${who.name}.xlsx`.replace(/[\\/:*?"<>|]/g, '');

/* 반 전체: recs = [{cls,num,name,count,lastAt,done,answers:{id:val}, scores:{key:'x/y'}}] */
export function classWorkbook(sheet, model, recs, scoreDefs) {
  const x = X();
  recs = recs.slice().sort((a, b) => (a.cls - b.cls) || (a.num - b.num));
  const sumH = ['반', '번호', '이름', '제출 횟수', '마지막 제출', '완성도', ...scoreDefs.map(s => s.label)];
  const s1 = x.utils.aoa_to_sheet([sumH, ...recs.map(r => [r.cls, r.num, r.name, r.count ?? '', r.lastAt ? timeStr(r.lastAt) : '', r.done || '', ...scoreDefs.map(s => (r.scores || {})[s.key] || '')])]);
  s1['!cols'] = sumH.map((h, i) => ({ wch: i === 2 ? 10 : i < 2 ? 5 : 13 }));
  const allH = ['반', '번호', '이름', ...model.cols.map(c => `[${c.sec}] ${c.label}`)];
  const s2 = x.utils.aoa_to_sheet([allH, ...recs.map(r => [r.cls, r.num, r.name, ...model.cols.map(c => (r.answers || {})[c.id] ?? '')])]);
  s2['!cols'] = allH.map((h, i) => ({ wch: i < 3 ? 6 : 28 }));
  const wb = x.utils.book_new();
  x.utils.book_append_sheet(wb, s1, '채점 요약');
  x.utils.book_append_sheet(wb, s2, '전체 답');
  // 편지 블록이 있으면 따로 모아 보기
  model.blocks.filter(v => v.b.type === 'letter').forEach(({ b }, i) => {
    const ids = ['_to', '_hello', '_body', '_bye'].map(s => b.id + s);
    const post = model.blocks.find(v => v.b.type === 'postit');
    const pids = post ? [post.b.id + '_char', post.b.id + '_body'] : [];
    const h = ['반', '번호', '이름', '받는 인물', '첫인사', '하고 싶은 말', '끝인사', ...(post ? ['답장 인물', '포스트잇 답장'] : [])];
    const s = x.utils.aoa_to_sheet([h, ...recs.map(r => [r.cls, r.num, r.name, ...[...ids, ...pids].map(k => (r.answers || {})[k] ?? '')])]);
    s['!cols'] = [{ wch: 5 }, { wch: 5 }, { wch: 10 }, { wch: 12 }, { wch: 24 }, { wch: 60 }, { wch: 20 }, { wch: 12 }, { wch: 40 }];
    x.utils.book_append_sheet(wb, s, i ? `편지 모음${i + 1}` : '편지 모음');
  });
  return wb;
}

/* 학생 xlsx 여러 개 → recs */
export async function readStudentFiles(files, sheetId) {
  const x = X(), recs = [], bad = [];
  for (const f of files) {
    try {
      const wb = x.read(await f.arrayBuffer(), { type: 'array' });
      const s = wb.Sheets.data; if (!s) { bad.push(f.name); continue; }
      const [k, v] = x.utils.sheet_to_json(s, { header: 1, defval: '' });
      const o = {}; k.forEach((key, i) => o[key] = v ? v[i] : '');
      if (sheetId && o.sheetId && o.sheetId !== sheetId) { bad.push(f.name + '(다른 학습지)'); continue; }
      const scores = {}; Object.keys(o).filter(key => key.startsWith('sc_')).forEach(key => scores[key.slice(3)] = o[key]);
      recs.push({ cls: +o.cls || 0, num: +o.num || 0, name: String(o.name || ''), done: o.done, answers: o, scores, sheetId: o.sheetId });
    } catch (e) { bad.push(f.name); }
  }
  return { recs, bad };
}
