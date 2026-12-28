import { irRecHeader } from './recordHeader.jsx';
import { str } from '../../ui/dom.js';
import { lsGet, lsSet } from '../core/storage.jsx';
import { SESSION } from '../core/auth.js';
import { collRead } from '../crm/services.jsx';
import { selx } from '../core/searchSelect.jsx';
import { IR, irEmpCode } from './reportSchemas.jsx';
import { signOf } from './signatures.jsx';
import { irSave } from './criteria.jsx';

/* ---- report id ----------------------------------------------------------
   <work order>-<short form code>-<report no>-<employee code>, e.g.
   9888-IR12-1-1739. One work order belongs to one inspector, so the work
   order alone already separates two inspectors' numbering; the employee code
   is carried as well so the author is readable straight off the id.

   Stamped once (irStampDocId) and then left alone — recomputing it later
   would change a report's identity every time the work order was corrected. */
export const IR_TYPE_CODES = {
  'Drilling Tools Crossover PIN \u00d7 PIN': 'PINPIN',
  'Drilling Tools Crossover PIN \u00d7 BOX': 'PINBOX',
  'Drilling Tools Crossover BOX \u00d7 BOX': 'BOXBOX',
  'API RP 4G Annex A \u2014 Cat III/IV Visual Field Inspection (Mast & Substructure)': 'API4GA',
  'API RP 4G Annex B \u2014 Cat III/IV Visual Field Inspection (Derrick)': 'API4GB',
  'API RP 4G Annex C \u2014 Cat III/IV Visual Field Inspection (Mast (Cantilever))': 'API4GC',
  'API RP 4G Annex D \u2014 Cat III/IV Visual Field Inspection (Substructure)': 'API4GD',
  'Drop Object Survey \u2014 Mast': 'DOSMAST',
  'Drop Object Survey \u2014 Monkey Board': 'DOSMB',
  'Handling Tool MPI Report': 'HTMPI', // MPI alone belongs to NDT \u2014 MPI
  'Drop Object Survey (FM-IR-71)': 'DOS71',
  'Certificate Of Calibration Pressure Gauge': 'CALPG',
  'Certificate Of Calibration Digital Multimeter': 'CALDMM',
  'Certificate Of Calibration UT Wall Thickness Gauge': 'CALUT',
  'Certificate Of Calibration AC Yoke': 'CALACY',
  'Certificate Of Calibration Black Light (UV-A Lamp)': 'CALBL',
  'Certificate Of Calibration Drift Mandrel': 'CALDM',
};
export function irTypeCode(type) {
  const t = String(type || '');
  if (IR_TYPE_CODES[t]) return IR_TYPE_CODES[t];
  const fm = /FM-IR-(\d+)/.exec(t); // FM-IR-12 -> IR12
  if (fm) return 'IR' + fm[1];
  const tail = t.split('—').pop().trim(); // "NDT — MPI" -> MPI, not NDT
  if (/^[A-Z0-9]{2,6}$/.test(tail)) return tail;
  const words = t.match(/[A-Za-z]+/g) || [];
  const caps = words.filter((w) => w === w.toUpperCase() && w.length <= 5); // NDT - MPI -> MPI
  if (caps.length) return caps[0];
  return (
    words
      .filter((w) => w.length > 2)
      .map((w) => w[0])
      .join('')
      .slice(0, 4)
      .toUpperCase() || 'RPT'
  );
}
/* The work order lives on each form's own card now, with the old shared
   header kept as a fallback for reports filed before that move. */
export function irWorkOrder() {
  return irRecHeader(IR).wo;
}
export function irDocId() {
  const f = IR.fields || {};
  return [irWorkOrder() || 'NOWO', irTypeCode(IR.type), f.no || irNextReportNo(), irEmpCode() || 'NA'].join('-');
}
export function irStampDocId() {
  if (!IR.fields.docId) IR.fields.docId = irDocId();
}
/* Each form type keeps its own series: MPI may be on 4 while UT is still
   starting at 1. The next number is the lowest one that type isn't using, so
   deleting a report frees its number for the next one written. */
export function irNextReportNo(type) {
  const t = type || IR.type,
    used = {};
  lsGet('ir_library', []).forEach((r) => {
    if (r.type !== t) return;
    const n = +(r.fields || {}).no;
    if (n > 0) used[n] = 1;
  });
  let n = 1;
  while (used[n]) n++;
  return n;
}
/* Reviewed by is picked from HR, and from the whole of it. It was the
   Operations department alone, on the reasoning that nobody else
   countersigns a certificate; that is the company's call and not this
   file's, and a reviewer sitting in QA or management had no way to be
   named. Inspector is not picked at all; see irStaffField. */
export function irRevStaff() {
  return [
    ...new Set(
      collRead('employees')
        .map((e) => String(e.name || '').trim())
        .filter(Boolean),
    ),
  ].sort((a, b) => a.localeCompare(b));
}
/* The name that goes on the certificate as the inspector: whoever is
   signed in. Shown rather than offered, because the person filling a
   report in is the person who did the inspection, and the one thing a
   picker there could do that typing cannot is put somebody else's name
   on your own work. */
export function irInspName() {
  return typeof SESSION !== 'undefined' && SESSION && SESSION.name ? String(SESSION.name).trim() : '';
}
export function irStaffField(f) {
  const k = f[0];
  if (k === 'insp') {
    /* What the report already says, if it says anything: a report filed
       by somebody else keeps their name when an administrator opens it.
       Only a blank box falls back to this session, and irStampEmp is
       what writes it down. */
    const v = IR.fields.insp || irInspName();
    return (
      <div className={`field${v ? ' autofill' : ''}`}>
        <label>{f[1]}</label>
        <input id="ir-insp" defaultValue={str(v)} readOnly title="The id you signed in with" />
        {v ? null : (
          <div className="hint" style={{ marginTop: '4px' }}>
            This session has no name on it — sign in again.
          </div>
        )}
      </div>
    );
  }
  const cur = IR.fields[k] || '',
    opts = irRevStaff();
  /* Nothing is said when the signature is there - it just prints, which
     the printed sheet shows better than a line of text would. What is
     still said is the other case: a name picked here whose signature is
     missing comes out as a certificate nobody signed, and that is worth
     knowing before it is printed rather than after. */
  const stamped = cur ? !!signOf(cur) : false;
  return (
    <div className="field">
      <label>{f[1]}</label>
      {selx(
        'ir-' + k,
        cur,
        opts,
        (v) => {
          IR.fields[k] = v;
          irSave();
        },
        '\u2014 choose \u2014',
      )}
      {opts.length ? null : <div className="hint">No employees yet — add them under Human Resources.</div>}
      {cur && !stamped ? (
        <div className="hint" style={{ marginTop: '4px' }}>
          {'No signature on file for '}
          {cur}
          {' — it is added on their employee record, under Human Resources › Photo & Documents.'}
        </div>
      ) : null}
    </div>
  );
}
/* The shared header carries only what every report type needs. Customer,
   location, rig, dates and standards differ form to form, so each form's own
   card owns them (see dpCardHtml / mpiCardHtml) — that keeps the header short
   and stops the same thing being typed in two places. */
export const IR_FIELDS = [
  ['no', 'Report no.', ''],
  ['rev', 'Revision', '0'],
  ['po', 'PO / contract', ''],
  ['insp', 'Inspector', ''],
  ['rev_by', 'Reviewed by', ''],
];
/* Reports written during the short spell when the number carried the
   inspector's code ("1739-1") are rewritten to the plain number the
   certificate expects, with the code moved to where it belongs — out of
   sight, on empCode. */
export function irFixReportNo(f) {
  if (!f) return f;
  const m = /^(\d+)-(\d+)$/.exec(String(f.no || ''));
  if (m) {
    if (!f.empCode) f.empCode = m[1];
    f.no = +m[2];
  }
  return f;
}
export function irMigrateReportNos() {
  irFixReportNo(IR.fields);
  const lib = lsGet('ir_library', []);
  let touched = false;
  lib.forEach((r) => {
    const before = (r.fields || {}).no;
    irFixReportNo(r.fields);
    if ((r.fields || {}).no !== before) touched = true;
  });
  if (touched) lsSet('ir_library', lib);
}
