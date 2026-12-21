// 엑셀 만들기 (vendor/xlsx.mini.min.js 의 전역 XLSX 사용)
// 학생 파일: '학습지' 시트(사람이 읽는 표) + 'data' 시트(합치기용 1행 키 / 2행 값)
// data 시트 형식은 모든 학습지가 같아야 함 → 바꾸지 말 것
import { todayStr, timeStr, toast, pad2 } from './common.js';
import { zipSync, unzipSync, strToU8, strFromU8 } from '../vendor/fflate.js';
import { sheetVideos } from './blocks.js';

const X = () => { if (typeof XLSX === 'undefined') throw new Error('엑셀 도구를 불러오지 못했어요.'); return XLSX; };

export function saveWB(wb, name) {
  try { X().writeFile(wb, name); return true; }
  catch (e) { console.error(e); toast('엑셀 파일을 만들지 못했어요. 다시 눌러 주세요.'); return false; }
}

const scoreText = sc => sc.map(s => `${s.label} ${s.got}/${s.max}`).join(' · ');

export function studentWorkbook(sheet, model, who, A) {
  return studentWBCore(sheet, model, who, { vals: model.cols.map(c => c.val(A)), marks: model.cols.map(c => c.mark ? c.mark(A) : ''), rate: model.doneRate(A), sc: model.scores(A) });
}
// 현황판용: 제출된 답(r.answers, r.scores)으로 같은 모양의 학생 파일
export function studentWorkbookFromSub(sheet, model, r) {
  const ans = r.answers || {}, vals = model.cols.map(c => ans[c.id] ?? '');
  const sc = model.scores({}).map(d => { const [g, m] = String((r.scores || {})[d.key] || '0/0').split('/').map(Number); return { ...d, got: g || 0, max: m || 0 }; });
  return studentWBCore(sheet, model, r, { vals, marks: model.cols.map((c, i) => c.mark && !c.filled && vals[i] ? c.mark(ans) : ''), rate: parseInt(r.done, 10) || 0, sc });
}
function studentWBCore(sheet, model, who, { vals, marks, rate, sc }, tableName = '학습지') {
  const x = X();
  const rows = [
    [`${sheet.subject} ${sheet.grade}-${sheet.semester} ${sheet.unit} ${sheet.lesson} 「${sheet.title}」`],
    [`${sheet.grade}학년 ${who.cls}반 ${who.num}번 ${who.name}`, '', `저장: ${todayStr()}`],
    [`완성도 ${rate}%${sc.length ? ' · ' + scoreText(sc) : ''}`],
    [],
    ['영역', '문항', '내 답', '정답']
  ];
  model.cols.forEach((c, i) => rows.push([c.sec, c.label, vals[i], marks[i] || '']));
  // 수업 영상 링크 (넘버스·엑셀에서 눌러 열기)
  const vids = sheetVideos(sheet), vStart = rows.length + 1;
  if (vids.length) { rows.push([]); vids.forEach(v => rows.push(['수업 영상', v.title + (v.range ? ` (${v.range})` : ''), v.link])); }
  const ws = x.utils.aoa_to_sheet(rows);
  vids.forEach((v, i) => { const a = x.utils.encode_cell({ r: vStart + i, c: 2 }); if (ws[a]) ws[a].l = { Target: v.link, Tooltip: '유튜브에서 열기' }; });
  ws['!cols'] = [{ wch: 20 }, { wch: 44 }, { wch: 60 }, { wch: 6 }];
  ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 3 } }, { s: { r: 2, c: 0 }, e: { r: 2, c: 3 } }];
  const keys = ['sheetId', 'cls', 'num', 'name', 'done', ...model.cols.map(c => c.id), ...sc.map(s => 'sc_' + s.key)];
  const dv = [sheet.id, who.cls, who.num, who.name, rate + '%', ...vals, ...sc.map(s => `${s.got}/${s.max}`)];
  const wb = x.utils.book_new();
  x.utils.book_append_sheet(wb, ws, tableName);
  x.utils.book_append_sheet(wb, x.utils.aoa_to_sheet([keys, dv]), 'data');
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


/* ---------- 이미지 엑셀: 맨 앞 '학습지' 시트에 학습지 사진(탭마다 1장)을 세로로 붙임 ----------
   SheetJS 무료판은 그림을 못 넣어서, SheetJS로 만든 xlsx(zip)를 fflate로 열어
   drawing·media 파일을 직접 끼워 넣음. 'data' 시트는 그대로 → 파일 합치기 그대로 됨 */
const EMU = 9525, SHOW_W = 760, ROW_PX = 20;
const xe = s => String(s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
export async function imageWorkbookBytes(wb, title, images, links = []) {
  const x = X();
  // 값 시트 이름 바꾸고, 맨 앞에 그림 시트
  const old = wb.SheetNames.indexOf('학습지');
  if (old >= 0) { wb.SheetNames[old] = '답 정리'; wb.Sheets['답 정리'] = wb.Sheets['학습지']; delete wb.Sheets['학습지']; }
  const ws = x.utils.aoa_to_sheet([[title], ...links.map(v => ['▶ ' + v.title + (v.range ? ` (${v.range})` : ''), '', '', '', '', '', v.link])]);
  links.forEach((v, i) => ['A', 'G'].forEach(col => { const c = ws[`${col}${i + 2}`]; if (c) c.l = { Target: v.link, Tooltip: '유튜브에서 열기' }; }));
  ws['!cols'] = [{ wch: 12 }];
  wb.SheetNames.unshift('학습지'); wb.Sheets['학습지'] = ws;
  const files = unzipSync(new Uint8Array(x.write(wb, { type: 'array', bookType: 'xlsx' })));
  // 첫 시트 파일 찾기 (workbook.xml → rels)
  const wbx = strFromU8(files['xl/workbook.xml']), rels = strFromU8(files['xl/_rels/workbook.xml.rels']);
  const rid = (wbx.match(/<sheet [^>]*r:id="([^"]+)"/) || [])[1];
  const target = (rels.match(new RegExp(`<Relationship [^>]*Id="${rid}"[^>]*Target="([^"]+)"`)) || rels.match(new RegExp(`<Relationship [^>]*Target="([^"]+)"[^>]*Id="${rid}"`)) || [])[1];
  const sheetPath = 'xl/' + String(target || 'worksheets/sheet1.xml').replace(/^\/?xl\//, '').replace(/^\//, '');
  const sheetName = sheetPath.split('/').pop(), sheetRels = `xl/worksheets/_rels/${sheetName}.rels`;
  // 그림 파일 + drawing.xml
  let row = 2 + links.length + (links.length ? 1 : 0), anchors = '', drels = '';
  for (let i = 0; i < images.length; i++) {
    const im = images[i], n = i + 1, w = SHOW_W, h = Math.round(SHOW_W * im.h / im.w);
    files[`xl/media/ws_image${n}.jpeg`] = [new Uint8Array(await im.blob.arrayBuffer()), { level: 0 }];
    drels += `<Relationship Id="rIdImg${n}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/ws_image${n}.jpeg"/>`;
    anchors += `<xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${row}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:ext cx="${w * EMU}" cy="${h * EMU}"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${n + 1}" name="학습지 ${n}" descr="${xe(im.name)}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rIdImg${n}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${w * EMU}" cy="${h * EMU}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`;
    row += Math.ceil(h / ROW_PX) + 2;
  }
  files['xl/drawings/ws_drawing1.xml'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${anchors}</xdr:wsDr>`);
  files['xl/drawings/_rels/ws_drawing1.xml.rels'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${drels}</Relationships>`);
  // 시트 → drawing 연결
  const relLine = '<Relationship Id="rIdWsDraw" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/ws_drawing1.xml"/>';
  files[sheetRels] = strToU8(files[sheetRels] ? strFromU8(files[sheetRels]).replace('</Relationships>', relLine + '</Relationships>')
    : `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relLine}</Relationships>`);
  let sx = strFromU8(files[sheetPath]);
  if (!/xmlns:r=/.test(sx.slice(0, sx.indexOf('>', sx.indexOf('<worksheet'))))) sx = sx.replace('<worksheet', '<worksheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"');
  const tag = '<drawing r:id="rIdWsDraw"/>';
  sx = /<(legacyDrawing|tableParts|extLst)[ >]/.test(sx) ? sx.replace(/<(legacyDrawing|tableParts|extLst)([ >])/, tag + '<$1$2') : sx.replace('</worksheet>', tag + '</worksheet>');
  files[sheetPath] = strToU8(sx);
  // 콘텐츠 종류
  let ct = strFromU8(files['[Content_Types].xml']);
  if (!/Extension="jpeg"/i.test(ct)) ct = ct.replace('<Override', '<Default Extension="jpeg" ContentType="image/jpeg"/><Override');
  ct = ct.replace('</Types>', '<Override PartName="/xl/drawings/ws_drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>');
  files['[Content_Types].xml'] = strToU8(ct);
  return zipSync(files, { level: 6 });
}

export function saveBytes(bytes, name, type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') {
  try {
    const url = URL.createObjectURL(new Blob([bytes], { type }));
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return true;
  } catch (e) { console.error(e); toast('파일을 만들지 못했어요. 다시 눌러 주세요.'); return false; }
}
export const zipFiles = entries => zipSync(Object.fromEntries(entries.map(([n, b]) => [n, [b, { level: 0 }]])));

/* ---------- 📚 묶어 받기 (2026-12-19): 여러 차시를 한 엑셀로 — 차시마다 시트 하나, 그 안에 쪽 사진 ----------
   parts = [{ tab: 시트 이름(≤31자), title: 맨 위 한 줄, note?: 둘째 줄, images: [{blob,w,h,name}] }]
   layout 'v' = 쪽을 세로로 이어 붙임 · 'h' = 가로로 나란히(넘버스·엑셀에서 옆으로 넘겨 보기) */
const COLW = 10, COLPX = Math.floor(COLW * 7 + 5);   // 열 너비(글자 10칸 = 75px) — 가로로 놓을 때 자리 계산
/* 묶음 엑셀 (2026-12-19, 2026-12-21 넘버스에서 쓰기 옵션)
   parts: [{ tab, title, note, images:[{name,blob,w,h}], qs?: [[문항 글…] 쪽마다] }]
   opt.layout 'v' 세로로 이어서 · 'h' 가로로 나란히
   opt.split  'lesson' 차시마다 시트 · 'page' 쪽마다 시트 · 'one' 한 시트에 모두
   opt.table  true 면 쪽마다 '답 쓰는 칸' 표(번호·문항·답)를 사진 옆(세로)·아래(가로)에 넣는다 — 넘버스에서 바로 써 넣기 */
export async function bundleWorkbookBytes(parts, layout = 'v', opt = {}) {
  if (typeof layout === 'object') { opt = layout; layout = opt.layout || 'v'; }
  const split = opt.split || 'lesson', table = !!opt.table;
  const x = X(), wb = x.utils.book_new(), used = new Set();
  const safe = s => { let t = String(s || '학습지').replace(/[\\/?*\[\]:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 28) || '학습지', n = 2, b = t; while (used.has(t)) t = (b.slice(0, 25) + ' ' + n++); used.add(t); return t; };
  // 시트 계획: { name, items:[{ head?:[제목, 안내], im, qs }] }
  const plan = [];
  if (split === 'one') plan.push({ name: parts.length === 1 ? parts[0].tab : '학습지 모음', items: parts.flatMap(p => p.images.map((im, k) => ({ head: k === 0 ? [p.title, p.note] : null, im, qs: (p.qs || [])[k] || [] }))) });
  else if (split === 'page') parts.forEach(p => p.images.forEach((im, k) => plan.push({ name: `${String(p.tab).slice(0, 20).trim()} ${k + 1}쪽`, items: [{ head: [`${p.title} · ${im.name || (k + 1) + '쪽'}`, p.note], im, qs: (p.qs || [])[k] || [] }] })));
  else parts.forEach(p => plan.push({ name: p.tab, items: p.images.map((im, k) => ({ head: k === 0 ? [p.title, p.note] : null, im, qs: (p.qs || [])[k] || [] })) }));
  const gapCols = Math.ceil((SHOW_W + 30) / COLPX), TW = 11;   // 사진 한 장 = 열 gapCols 개, 답 표 = 열 11개(번호 1 + 문항 5 + 답 5)
  const names = plan.map(pl => safe(pl.name)), pos = [];
  plan.forEach((pl, i) => {
    const aoa = [], merges = [], rowsH = [], P = [];
    const put = (r, c, v) => { while (aoa.length <= r) aoa.push([]); aoa[r][c] = v; };
    let row = 0, colBase = 0;
    pl.items.forEach((it, k) => {
      const h = Math.round(SHOW_W * it.im.h / it.im.w), hr = Math.ceil(h / ROW_PX);
      if (layout === 'h') {
        const c0 = k * (gapCols + (table ? 0 : 0));
        if (it.head) { put(0, c0, it.head[0] || ''); put(1, c0, it.head[1] || ''); }
        P.push({ col: c0, row: 3 });
        if (table && it.qs.length) {
          let r = 3 + hr + 1;
          put(r, c0, '번호'); put(r, c0 + 1, '문항'); put(r, c0 + 6, '답 (여기에 써요)'); merges.push({ s: { r, c: c0 + 1 }, e: { r, c: c0 + 5 } }, { s: { r, c: c0 + 6 }, e: { r, c: Math.min(c0 + gapCols - 1, c0 + 10) } });
          it.qs.forEach((q, j) => { r++; put(r, c0, j + 1); put(r, c0 + 1, q); put(r, c0 + 6, ''); merges.push({ s: { r, c: c0 + 1 }, e: { r, c: c0 + 5 } }, { s: { r, c: c0 + 6 }, e: { r, c: Math.min(c0 + gapCols - 1, c0 + 10) } }); rowsH[r] = { hpx: 34 }; });
        }
      } else {
        if (it.head) { put(row, 0, it.head[0] || ''); put(row + 1, 0, it.head[1] || ''); row += 3; }
        P.push({ col: 0, row });
        if (table && it.qs.length) {
          const c0 = gapCols; let r = row;
          put(r, c0, '번호'); put(r, c0 + 1, '문항'); put(r, c0 + 6, '답 (여기에 써요)'); merges.push({ s: { r, c: c0 + 1 }, e: { r, c: c0 + 5 } }, { s: { r, c: c0 + 6 }, e: { r, c: c0 + 10 } });
          it.qs.forEach((q, j) => { r++; put(r, c0, j + 1); put(r, c0 + 1, q); put(r, c0 + 6, ''); merges.push({ s: { r, c: c0 + 1 }, e: { r, c: c0 + 5 } }, { s: { r, c: c0 + 6 }, e: { r, c: c0 + 10 } }); rowsH[r] = { hpx: 34 }; });
        }
        row += hr + 2;
      }
    });
    if (!aoa.length) aoa.push(['']);
    const ws = x.utils.aoa_to_sheet(aoa.map(r => Array.from(r, v => v === undefined ? null : v)));
    const ncol = layout === 'h' ? gapCols * Math.max(1, pl.items.length) : (table ? gapCols + TW : 12);
    ws['!cols'] = Array.from({ length: ncol }, () => ({ wch: COLW }));
    if (merges.length) ws['!merges'] = merges;
    if (rowsH.length) ws['!rows'] = Array.from(rowsH, v => v || undefined);
    x.utils.book_append_sheet(wb, ws, names[i]);
    pos.push(P);
  });
  const files = unzipSync(new Uint8Array(x.write(wb, { type: 'array', bookType: 'xlsx' })));
  const wbx = strFromU8(files['xl/workbook.xml']), rels = strFromU8(files['xl/_rels/workbook.xml.rels']);
  const rids = [...wbx.matchAll(/<sheet [^>]*r:id="([^"]+)"/g)].map(m => m[1]);
  let ct = strFromU8(files['[Content_Types].xml']), img = 0;
  if (!/Extension="jpeg"/i.test(ct)) ct = ct.replace('<Override', '<Default Extension="jpeg" ContentType="image/jpeg"/><Override');
  for (let s = 0; s < plan.length; s++) {
    const rid = rids[s];
    const target = (rels.match(new RegExp(`<Relationship [^>]*Id="${rid}"[^>]*Target="([^"]+)"`)) || rels.match(new RegExp(`<Relationship [^>]*Target="([^"]+)"[^>]*Id="${rid}"`)) || [])[1];
    const sheetPath = 'xl/' + String(target || `worksheets/sheet${s + 1}.xml`).replace(/^\/?xl\//, '').replace(/^\//, '');
    const sheetFile = sheetPath.split('/').pop(), sheetRels = `xl/worksheets/_rels/${sheetFile}.rels`, dn = s + 1;
    let anchors = '', drels = '';
    for (let k = 0; k < plan[s].items.length; k++) {
      const im = plan[s].items[k].im; img++;
      const w = SHOW_W, h = Math.round(SHOW_W * im.h / im.w), { col, row: r0 } = pos[s][k];
      files[`xl/media/ws_b${img}.jpeg`] = [new Uint8Array(await im.blob.arrayBuffer()), { level: 0 }];
      drels += `<Relationship Id="rIdB${k + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/ws_b${img}.jpeg"/>`;
      anchors += `<xdr:oneCellAnchor><xdr:from><xdr:col>${col}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${r0}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:ext cx="${w * EMU}" cy="${h * EMU}"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${k + 2}" name="${xe(names[s])} ${k + 1}" descr="${xe(im.name || '')}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rIdB${k + 1}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${w * EMU}" cy="${h * EMU}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`;
    }
    if (!anchors) continue;
    files[`xl/drawings/ws_bdraw${dn}.xml`] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${anchors}</xdr:wsDr>`);
    files[`xl/drawings/_rels/ws_bdraw${dn}.xml.rels`] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${drels}</Relationships>`);
    const relLine = `<Relationship Id="rIdWsDraw" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/ws_bdraw${dn}.xml"/>`;
    files[sheetRels] = strToU8(files[sheetRels] ? strFromU8(files[sheetRels]).replace('</Relationships>', relLine + '</Relationships>')
      : `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relLine}</Relationships>`);
    let sx = strFromU8(files[sheetPath]);
    if (!/xmlns:r=/.test(sx.slice(0, sx.indexOf('>', sx.indexOf('<worksheet'))))) sx = sx.replace('<worksheet', '<worksheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"');
    const tag = '<drawing r:id="rIdWsDraw"/>';
    sx = /<(legacyDrawing|tableParts|extLst)[ >]/.test(sx) ? sx.replace(/<(legacyDrawing|tableParts|extLst)([ >])/, tag + '<$1$2') : sx.replace('</worksheet>', tag + '</worksheet>');
    files[sheetPath] = strToU8(sx);
    ct = ct.replace('</Types>', `<Override PartName="/xl/drawings/ws_bdraw${dn}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>`);
  }
  files['[Content_Types].xml'] = strToU8(ct);
  return zipSync(files, { level: 6 });
}
