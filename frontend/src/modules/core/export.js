import { closeModal, openModal } from './storage.jsx';
import { MODULES } from './modules.jsx';
import { route } from './navigation.js';
import { modKey, pbOn, pbRun } from './auth.js';
import { listTableAll } from './recordModals.jsx';
import { PdfDoc } from '../pdf/engine.js';

/* ---- table element -> PDF file ---- */
export function tblRowsFor(tb) {
  const rows = [...tb.rows].map((tr) =>
    [...tr.cells]
      .filter((td) => !td.classList.contains('no-print') && !td.querySelector('button'))
      .map((td) => {
        const inp = td.querySelector('input,select,textarea');
        return (inp ? inp.value : td.innerText).trim();
      }),
  );
  return rows.filter((r) => r.length);
}
export function pdfFromTable(id, name) {
  const tb = tblFrom(id);
  if (!tb) {
    alert('Nothing to export yet \u2014 add records first.');
    return;
  }
  const rows = tblRowsFor(tb);
  if (rows.length < 1) {
    alert('Nothing to export yet.');
    return;
  }
  const heads = rows[0],
    body = rows.slice(1);
  const doc = new PdfDoc({ landscape: heads.length > 6 });
  doc.header(name.replace(/-/g, ' ').toUpperCase(), body.length + ' record(s)');
  doc.table(heads, body);
  doc.out(name);
}

/* ---- universal export: CSV / Excel / PDF ---- */
/* Show a generated PDF on screen instead of downloading it — the bytes go
   into a Blob URL an <iframe> renders, with the download still one click
   away. The URL is revoked on close so the blob doesn't leak. */
export let PDF_PREVIEW_URL = '';
export function pdfPreview(bytes, fname, title) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  if (PDF_PREVIEW_URL) URL.revokeObjectURL(PDF_PREVIEW_URL);
  PDF_PREVIEW_URL = url;
  document.getElementById('pdfmodal-title').textContent = title || 'Preview';
  document.getElementById('pdfmodal-frame').src = url;
  document.getElementById('pdfmodal-dl').onclick = () => dlBlob(bytes, 'application/pdf', fname + '.pdf');
  document.getElementById('pdfmodal').classList.toggle('im-pdf', pbOn()); // full page in Inspection
  openModal('pdfmodal');
}
export function pdfPreviewClose() {
  document.getElementById('pdfmodal-frame').src = 'about:blank';
  if (PDF_PREVIEW_URL) {
    URL.revokeObjectURL(PDF_PREVIEW_URL);
    PDF_PREVIEW_URL = '';
  }
  closeModal('pdfmodal');
}
export function dlBlob(content, mime, fname) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type: mime }));
  a.download = fname;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
/* ---- genuine .xlsx writer (no library — a store-only/uncompressed ZIP of the
   minimal OOXML parts a spreadsheet needs, single sheet, inline strings).
   Used where an actual Excel Workbook file is wanted rather than the
   HTML-table-as-.xls trick expT()/dlBlob() use elsewhere. ---- */
export function _crc32(buf) {
  if (!_crc32.table) {
    const t = [];
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    _crc32.table = t;
  }
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) crc = (crc >>> 8) ^ _crc32.table[(crc ^ buf[i]) & 0xff];
  return (crc ^ 0xffffffff) >>> 0;
}
export function _zipStore(files) {
  // files: [{name, data:Uint8Array}] -> Blob (application/zip, store method)
  const le16 = (n) => [n & 0xff, (n >> 8) & 0xff];
  const le32 = (n) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >> 24) & 0xff];
  const chunks = [];
  const central = [];
  let offset = 0;
  files.forEach((f) => {
    const nameBytes = new TextEncoder().encode(f.name);
    const data = f.data;
    const crc = _crc32(data);
    const local = new Uint8Array([
      0x50,
      0x4b,
      0x03,
      0x04,
      20,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      ...le32(crc),
      ...le32(data.length),
      ...le32(data.length),
      ...le16(nameBytes.length),
      0,
      0,
    ]);
    chunks.push(local, nameBytes, data);
    central.push({ nameBytes, crc, size: data.length, offset });
    offset += local.length + nameBytes.length + data.length;
  });
  const centralStart = offset;
  central.forEach((c) => {
    const ch = new Uint8Array([
      0x50,
      0x4b,
      0x01,
      0x02,
      20,
      0,
      20,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      ...le32(c.crc),
      ...le32(c.size),
      ...le32(c.size),
      ...le16(c.nameBytes.length),
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      ...le32(0),
      ...le32(c.offset),
    ]);
    chunks.push(ch, c.nameBytes);
    offset += ch.length + c.nameBytes.length;
  });
  const centralSize = offset - centralStart;
  chunks.push(
    new Uint8Array([
      0x50,
      0x4b,
      0x05,
      0x06,
      0,
      0,
      0,
      0,
      ...le16(central.length),
      ...le16(central.length),
      ...le32(centralSize),
      ...le32(centralStart),
      0,
      0,
    ]),
  );
  return new Blob(chunks, { type: 'application/zip' });
}
export function _xmlEsc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
export function _colLetter(n) {
  let s = '';
  n++;
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}
// A cell written as a real JS number becomes a genuine Excel NUMBER cell
// (t="n", style s="1" -> the "0.00" numFmt below) instead of inline text —
// so SUM()/sort/number-alignment all work, and every numeric column reads
// as exactly 2 decimal places regardless of how many the value actually
// carries. A string stays exactly that: plain text, no reformatting,
// no risk of Excel "helpfully" stripping a leading zero from something
// like an employee code or account number that was deliberately kept as
// a string by the caller.
export function buildXlsxBlob(rows2D) {
  let sheetXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>';
  rows2D.forEach((row, ri) => {
    sheetXml += '<row r="' + (ri + 1) + '">';
    row.forEach((cell, ci) => {
      const ref = _colLetter(ci) + (ri + 1);
      if (typeof cell === 'number' && Number.isFinite(cell)) {
        sheetXml += '<c r="' + ref + '" s="1"><v>' + Math.round(cell * 100) / 100 + '</v></c>';
      } else {
        sheetXml += '<c r="' + ref + '" t="inlineStr"><is><t xml:space="preserve">' + _xmlEsc(cell) + '</t></is></c>';
      }
    });
    sheetXml += '</row>';
  });
  sheetXml += '</sheetData></worksheet>';
  const stylesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<numFmts count="1"><numFmt numFmtId="164" formatCode="0.00"/></numFmts>' +
    '<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>' +
    '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="2">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
    '</cellXfs>' +
    '</styleSheet>';
  const contentTypes =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>';
  const rootRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  const workbookXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>';
  const workbookRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
  const enc = (s) => new TextEncoder().encode(s);
  return _zipStore([
    { name: '[Content_Types].xml', data: enc(contentTypes) },
    { name: '_rels/.rels', data: enc(rootRels) },
    { name: 'xl/workbook.xml', data: enc(workbookXml) },
    { name: 'xl/_rels/workbook.xml.rels', data: enc(workbookRels) },
    { name: 'xl/styles.xml', data: enc(stylesXml) },
    { name: 'xl/worksheets/sheet1.xml', data: enc(sheetXml) },
  ]);
}
export function dlXlsx(blob, fname) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = fname;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
export function tblFrom(id) {
  const m = id === 'list-zone' && route.startsWith('m_') && MODULES[modKey()];
  if (m && m.per && !m.customList) return listTableAll(m, modKey());
  const el = document.getElementById(id);
  return el ? el.querySelector('table') : null;
}
export function tblCsv(tb) {
  return [...tb.rows]
    .map((tr) =>
      [...tr.cells]
        .filter((td) => !td.classList.contains('no-print') && !td.querySelector('button'))
        .map((td) => {
          const inp = td.querySelector('input,select,textarea');
          const v = inp ? inp.value : td.innerText;
          return '"' + String(v).trim().replace(/"/g, '""') + '"';
        })
        .join(','),
    )
    .join('\n');
}
export function tblHtml(tb) {
  const cl = tb.cloneNode(true);
  cl.querySelectorAll('.no-print').forEach((x) => x.remove());
  cl.querySelectorAll('input,select,textarea').forEach((x) => {
    const td = x.closest('td,th');
    if (td) td.textContent = x.value;
  });
  cl.querySelectorAll('button').forEach((x) => {
    const td = x.closest('td,th');
    if (td) td.remove();
    else x.remove();
  });
  return cl.outerHTML;
}
export function expT(id, name, kind) {
  return pbRun('Preparing the file…', () => expTNow(id, name, kind));
}
export function expTNow(id, name, kind) {
  const tb = tblFrom(id);
  if (!tb) {
    alert('Nothing to export yet — add records first.');
    return;
  }
  if (kind === 'csv') return dlBlob('\ufeff' + tblCsv(tb), 'text/csv;charset=utf-8', name + '.csv');
  const html =
    '<html><head><meta charset="utf-8"><title>' +
    name +
    '</title><style>body{font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#111}table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:5px 7px;text-align:left;vertical-align:top}th{background:#EEF1F5}h2{font-size:15px;margin:0 0 10px}</style></head><body><h2>' +
    name.replace(/-/g, ' ').toUpperCase() +
    '</h2>' +
    tblHtml(tb) +
    '<p style="color:#888;font-size:10px">Generated ' +
    new Date().toLocaleString() +
    ' — Premier ERP</p></body></html>';
  if (kind === 'xls') return dlBlob(html, 'application/vnd.ms-excel', name + '.xls');
  if (kind === 'pdf') return pdfFromTable(id, name);
  const w = window.open('', '_blank');
  if (!w) {
    alert('Allow pop-ups to print.');
    return;
  }
  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 350);
}
