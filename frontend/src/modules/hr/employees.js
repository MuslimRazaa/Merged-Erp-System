import { GROUPS } from '../core/navigation.js';

/* ---------- Employees (HR) — full sectioned profile, ERP/ISO access, salary ---------- */
export let EMP_MOD_GROUPS;
export const EMP_ISO_GROUPS = [
  { k: 'lmsAccess', l: 'LMS' },
  { k: 'portalAccess', l: 'Portal' },
  { k: 'cvsAccess', l: 'CVS' },
  { k: 'reportsAccess', l: 'Reports' },
  { k: 'testingAccess', l: 'Testing' },
  { k: 'testingAdminAccess', l: 'Testing — Admin' },
  { k: 'isoFormsAccess', l: 'ISO Forms' },
  { k: 'isoFormsAdminAccess', l: 'ISO Forms — Admin' },
  { k: 'jlrOperationsAccess', l: 'JLR — Operations' },
  { k: 'jlrQhseAccess', l: 'JLR — QHSE' },
  { k: 'jlrInventoryAccess', l: 'JLR — Inventory' },
  { k: 'jlrAccountsAccess', l: 'JLR — Accounts' },
  { k: 'jlrItAccess', l: 'JLR — IT' },
  { k: 'jlrFullAccess', l: 'JLR — Full access' },
  { k: 'jlrReferenceAccess', l: 'JLR — Reference only' },
];
export const EMP_PHONE_COUNTRIES = [
  { c: 'PK', flag: '🇵🇰', code: '+92', l: 'Pakistan' },
  { c: 'SA', flag: '🇸🇦', code: '+966', l: 'Saudi Arabia' },
  { c: 'AE', flag: '🇦🇪', code: '+971', l: 'UAE' },
  { c: 'IN', flag: '🇮🇳', code: '+91', l: 'India' },
  { c: 'GB', flag: '🇬🇧', code: '+44', l: 'UK' },
  { c: 'US', flag: '🇺🇸', code: '+1', l: 'USA' },
  { c: 'QA', flag: '🇶🇦', code: '+974', l: 'Qatar' },
  { c: 'OM', flag: '🇴🇲', code: '+968', l: 'Oman' },
  { c: 'BH', flag: '🇧🇭', code: '+973', l: 'Bahrain' },
  { c: 'KW', flag: '🇰🇼', code: '+965', l: 'Kuwait' },
  { c: 'OTHER', flag: '🌐', code: '', l: 'Other' },
];

/* Runs once the page is on screen (see src/legacy.js). */
export function setup() {
  EMP_MOD_GROUPS = GROUPS.filter((g) => g !== 'Home');
}
