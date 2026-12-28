import { collRead } from '../crm/services.jsx';
import { calF, calOf, calOn } from '../pdf/calibration.jsx';
import { IR } from './reportSchemas.jsx';
import { DP_TALLY_TYPE, dpF } from './tallySheet.jsx';
import { MPI_TYPE, mpiF } from './mpiSheet.jsx';
import { UT_TYPE, utF } from './formTemplates.jsx';
import { dropsF, dropsOn, dropsSync } from './dropsPack.js';
import { irtF, irtFor } from './signatures.jsx';
import { irSave } from './criteria.jsx';

/* ================================================================
   A WORK ORDER FILLS IN WHERE THE JOB WAS

   Who the customer is, where the work happened, which sub location, which
   rig or well: all four are already written down once, on the work order.
   They were then typed again on every report, on eighty-odd formats, each
   of which keeps them under its own key in its own bag - and a site spelled
   two ways is a site the Saved Reports search cannot find.

   irRecHeader already knows where every format READS these from. This is
   the same knowledge pointing the other way, and the two are deliberately
   written next to each other: a format added to one and forgotten in the
   other is the bug this pairing exists to make obvious.

   The keys per concept, as the formats actually spell them:

     customer      client, jobCustomer, customer
     location      location, loc, usedAt, jobLocation, siteLocation
     sub location  subLocation, subloc
     rig / well    rigWell, rigNo, projectRig, rig
     work order    wo, workOrderNum

   On a certified sheet only the keys that sheet declares are written. The
   bag is what gets printed, and putting a key in it that the blank has no
   box for would be writing into a drawer nobody opens.
   ================================================================ */
export const WOF_KEYS = {
  client: ['client', 'jobCustomer', 'customer'],
  loc: ['location', 'loc', 'usedAt', 'jobLocation', 'siteLocation'],
  subloc: ['subLocation', 'subloc'],
  rigwell: ['rigWell', 'rigNo', 'projectRig', 'rig'],
  wo: ['wo', 'workOrderNum'],
};
/* The work order behind a number, as the Work Orders screen holds it. */
export function wofFind(no) {
  const n = String(no == null ? '' : no).trim();
  if (!n) return null;
  return collRead('workorders').find((w) => String(w.no || '').trim() === n) || null;
}
/* Every work order number there is to pick from, newest first - an
   inspector is nearly always filing against one of the last few. */
export function wofNumbers() {
  return [
    ...new Set(
      collRead('workorders')
        .map((w) => String(w.no || '').trim())
        .filter(Boolean),
    ),
  ].reverse();
}
/* What a work order says about the job. */
export function wofValues(no) {
  const w = wofFind(no);
  if (!w) return null;
  /* A sheet that rules a Rig / Well No. box is asking the same question
     as one that rules a Sub Location box, so both are answered from the
     one value the work order carries. The UT sheet rules both, and
     prints the same answer in each. */
  return {
    client: w.client || '',
    loc: w.loc || '',
    subloc: w.subloc || '',
    rigwell: w.subloc || '',
    wo: String(w.no || '').trim(),
  };
}
/* Write one concept into whichever keys the open report keeps it under.
   `only` limits a certified sheet to the keys its own descriptor declares. */
export function wofPut(bag, concept, val, only) {
  if (!bag) return 0;
  let n = 0;
  WOF_KEYS[concept].forEach((k) => {
    if (only && !only.has(k)) return;
    if (bag[k] === val) return;
    bag[k] = val;
    n++;
  });
  return n;
}
/* Fill the open report in from a work order. Returns how many boxes moved,
   so the person is told something happened rather than left guessing. */
export function wofApply(no) {
  const v = wofValues(no);
  if (!v) return 0;
  if (!IR.fields) IR.fields = {};
  let n = 0;
  // the shared header
  n += wofPut(IR.fields, 'client', v.client);
  n += wofPut(IR.fields, 'loc', v.loc);
  n += wofPut(IR.fields, 'wo', v.wo);
  // the three sheets that carry their own card
  if (IR.type === MPI_TYPE) {
    const m = mpiF();
    m.client = v.client;
    m.location = v.loc;
    m.rigWell = v.rigwell;
    m.wo = v.wo;
    n += 4;
  }
  if (IR.type === UT_TYPE) {
    const u = utF();
    u.client = v.client;
    u.location = v.loc;
    u.subLocation = v.subloc;
    u.rigWell = v.rigwell;
    u.wo = v.wo;
    n += 5;
  }
  if (IR.type === DP_TALLY_TYPE) {
    const d = dpF();
    d.customer = v.client;
    d.location = v.loc;
    d.rigWell = v.rigwell;
    d.workOrderNum = v.wo;
    n += 4;
  }
  /* The DROPS pack. Its header is asked once and lives in IR.drops, not
     in a sheet's bag, so it is filled here by hand; the certified-sheet
     branch below cannot do it, because irtFor() answers nothing for a
     report type that is a pack of four sheets rather than one of them.
     dropsSync then carries the header into whichever of those four
     sheets rules a box for each key. */
  /* a calibration certificate: who it is for, and the work order where it
     asks for one */
  if (calOn()) {
    const c = calF().f,
      T = calOf(IR.type);
    c.customer = v.client;
    n++;
    if (T.idKey === 'wo') {
      c.wo = v.wo;
      n++;
    }
  }
  if (dropsOn()) {
    const d = dropsF().f;
    d.client = v.client;
    d.rigNo = v.rigwell;
    d.wo = v.wo;
    n += 3;
    dropsSync();
  }
  // and a certified sheet, in the keys its own blank rules boxes for
  const t = irtFor();
  if (t) {
    const b = irtF(t);
    const only = new Set((t.fields || []).map((f) => f[0]));
    n += wofPut(b.f, 'client', v.client, only);
    n += wofPut(b.f, 'loc', v.loc, only);
    n += wofPut(b.f, 'subloc', v.subloc, only);
    n += wofPut(b.f, 'rigwell', v.rigwell, only);
    n += wofPut(b.f, 'wo', v.wo, only);
  }
  irSave();
  return n;
}
