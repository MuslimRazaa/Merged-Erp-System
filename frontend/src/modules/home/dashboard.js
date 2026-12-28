/* ================================================================
   DASHBOARD
   ================================================================ */

// A record's Standard(s) field holds one or several standards, comma-joined
// ("ISO 9001, ISO 14001"); it counts once under every standard it names.
export function stdList(r) {
  return String(r.std || '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
}
