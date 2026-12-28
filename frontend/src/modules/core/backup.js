import { MEM, kvGet, kvSet, today } from './storage.jsx';

/* ================================================================
   BACKUP / RESTORE (all collections)
   ================================================================ */
export function allKeys() {
  return [...MEM.keys()];
}
export function backup() {
  const o = { _app: 'premier-erp', _at: new Date().toISOString(), data: {} };
  allKeys().forEach((k) => {
    o.data[k] = kvGet(k);
  });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(o)], { type: 'application/json' }));
  a.download = 'premier-erp-backup-' + today() + '.json';
  a.click();
}
export function restoreFile(ev) {
  const f = ev.target.files[0];
  if (!f) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const o = JSON.parse(r.result);
      if (!o.data) {
        alert('Not a valid backup file.');
        return;
      }
      if (!confirm('Restore backup from ' + (o._at || 'unknown date') + '? Current data with the same keys will be overwritten.'))
        return;
      Object.entries(o.data).forEach(([k, v]) => kvSet(k, v));
      location.reload();
    } catch (e) {
      alert('Restore failed: ' + e.message);
    }
  };
  r.readAsText(f);
}
