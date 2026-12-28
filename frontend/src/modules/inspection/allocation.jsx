import { SESSION } from '../core/auth.js';
import { collRead } from '../crm/services.jsx';

/* ================================================================
   ALLOCATION OF WORK ORDER

   An administrator allocates a run of work order numbers to an
   inspector; the inspector's Work Orders form then offers those
   numbers instead of an empty box to type one into.
   ================================================================ */
/* A range wide enough to be a mistake is not expanded into a list.
   Somebody who means 9000 to 9005 and types 9000 to 90050 should get
   told, not handed ninety thousand options. */
export const WO_ALLOC_MAX = 2000;

/* The numbers one row covers. A row that cannot be read as a range gives
   none: a To below its From is a typo, and guessing which of the two was
   meant would hand somebody numbers nobody allocated.

   MODULES.woalloc.rule refuses such a row at the save, so this should not
   meet one written here. It still guards, because a row can arrive from
   another machine, or from before that rule existed. */
export function woAllocRange(r) {
  const from = parseInt(r && r.from, 10),
    to = parseInt(r && r.to, 10);
  if (!(from > 0)) return [];
  if (to > 0 && to < from) return [];
  const last = to > 0 ? to : from;
  if (last - from + 1 > WO_ALLOC_MAX) return [];
  const out = [];
  for (let n = from; n <= last; n++) out.push(String(n));
  return out;
}
/* The rows addressed to whoever is signed in. An allocation names its
   inspector by name, the way every other form on here names a person,
   so that is what is matched - against the name this session signed in
   with. */
export function woAllocMine() {
  const me = String((typeof SESSION !== 'undefined' && SESSION && SESSION.name) || '')
    .trim()
    .toLowerCase();
  if (!me) return [];
  return collRead('woalloc').filter(
    (r) =>
      String(r.insp || '')
        .trim()
        .toLowerCase() === me,
  );
}
/* Every number allocated to this person, in order and without repeats -
   two overlapping allocations are one number, not two. */
export function woAllocNumbers() {
  const seen = new Set();
  woAllocMine().forEach((r) => woAllocRange(r).forEach((n) => seen.add(n)));
  return [...seen].sort((a, b) => +a - +b);
}
/* Why the number cannot just be typed, in words that say whose job it is
   to fix it. An inspector cannot allocate to themselves, so telling them
   to would be no help at all. */
export function woAllocWhy() {
  return woAllocNumbers().length
    ? 'Pick one of the numbers allocated to you.'
    : 'No work order numbers are allocated to you \u2014 an administrator sets ' +
        'these under Inspection \u203a Allocation Of Work Order.';
}
/* What is left to use, plus whatever this record is already filed under.

   A number already on a work order is not offered again, or the list
   would quietly invite two work orders with the same number. The record
   being edited is the exception: without it, opening an old work order
   to correct a date would show its number as blank and save it away. */
export function woAllocFree(cur) {
  const used = new Set(
    collRead('workorders')
      .map((w) => String(w.no || '').trim())
      .filter(Boolean),
  );
  const mine = String(cur == null ? '' : cur).trim();
  const opts = woAllocNumbers().filter((n) => n === mine || !used.has(n));
  if (mine && opts.indexOf(mine) < 0) opts.unshift(mine);
  return opts;
}
