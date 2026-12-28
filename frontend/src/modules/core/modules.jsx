import { str } from '../../ui/dom.js';
import {
  ASSET_ITEM_CATS,
  assetDisposalDate,
  assetTaggedQty,
  assetTotalQty,
  esc,
  fmt,
  lsGet,
  lsSet,
  today,
  uid,
} from './storage.jsx';
import {
  A,
  A2,
  AUTOCODE,
  C,
  D,
  FILEF,
  FYAUTOCODE,
  GRN_TYPE,
  LOCF,
  N,
  PR_TYPE,
  R1,
  RECNO,
  REF,
  REFIN,
  S,
  SM,
  SM_TYPES,
  T,
  nextFyAutoCode,
  nextVendorBillNo,
  nextYearCode,
  smDocPrefix,
  smEffectText,
  smType,
  vbStatus,
} from './fields.jsx';
import { APPROVALS, APPR_APPROVED, APPR_INPROC, STOCK_LOCATIONS, apprLabel, apprOf } from './approval.jsx';
import { SESSION } from './auth.js';
import { soApplyQuoteRef } from '../crm/customers.js';
import { coll } from '../crm/services.jsx';
import { applyConditionalFields } from './moduleScreen.jsx';
import { riskTypePill } from '../compliance/risks.jsx';
import {
  ncrDate,
  ncrDeptOf,
  ncrDueCell,
  ncrHot,
  ncrPersonLabel,
  ncrReporterPicked,
  ncrStatusCell,
  ncrTo,
} from '../compliance/ncr.jsx';
import { docKind, docOrder } from './recordModals.jsx';
import { ctrApplyQuote, ctrCompanyPicked, nextContractNo, plRecalc } from '../inspection/contracts.jsx';
import { poApplyPr, prUsedByOtherPo, wlRefresh } from '../procurement/purchaseOrderLines.jsx';
import { smTypeChanged } from '../inventory/stockLines.js';
import { WO_ALLOC_MAX, woAllocNumbers, woAllocWhy } from '../inspection/allocation.jsx';

export let MODULES;
export function C_NET() {
  return {
    k: 'net',
    l: 'Net pay',
    t: 'computed',
    fn: (r) => ((+r.basic || 0) + (+r.allow || 0) + (+r.ot || 0) - (+r.ded || 0)).toFixed(2),
  };
}

/* ---- migration: calibration equipment id field renamed to eqid ----
   Called from the boot sequence, once the store has been read: run while
   this file was parsed it would only see what localStorage happened to
   hold, and stamp an empty eqid onto every other row. */
export function calibMigrate() {
  const rows = lsGet('calibrations', []);
  let changed = false;
  rows.forEach((r) => {
    if (r.eqid === undefined && r.id !== undefined && !/^r[a-z0-9]{9,}$/.test(String(r.id))) {
      r.eqid = r.id;
      r.id = uid();
      changed = true;
    } else if (r.eqid === undefined) {
      r.eqid = '';
    }
  });
  if (changed) lsSet('calibrations', rows);
}

/* Runs once the page is on screen (see src/legacy.js). */
export function setup() {
  MODULES = {
    /* ---------------- CRM ---------------- */
    leads: {
      g: 'CRM',
      ic: '◈',
      name: 'Leads & Opportunities',
      fields: [
        T('name', 'Company / lead'),
        T('contact', 'Contact'),
        T('phone', 'Phone'),
        T('email', 'Email'),
        S('stage', 'Stage', ['New', 'Contacted', 'Qualified', 'Proposal sent', 'Negotiation', 'Won', 'Lost']),
        N('value', 'Est. value'),
        T('owner', 'Owner'),
        D('next', 'Next action date'),
        A('notes', 'Notes'),
      ],
      list: ['name', 'contact', 'stage', 'value', 'owner', 'next'],
      badge: (r) => r.stage,
      kpi: (d) => [
        { n: d.filter((r) => !['Won', 'Lost'].includes(r.stage)).length, l: 'Open opportunities' },
        {
          n: fmt(d.filter((r) => !['Won', 'Lost'].includes(r.stage)).reduce((s, r) => s + (+r.value || 0), 0)),
          l: 'Pipeline value',
        },
      ],
    },
    salesorders: {
      g: 'CRM',
      ic: '▣',
      name: 'Sales Orders',
      onPick: { quote: soApplyQuoteRef },
      fields: [
        FYAUTOCODE('no', 'SO no.', 'salesorders', 'SO'),
        D('date', 'Date'),
        REF('customer', 'Customer', 'customers', 'name'),
        REF('quote', 'Quotation ref', 'quotes', 'no', (r) => r.status !== 'Draft'),
        N('amount', 'Amount'),
        T('cur', 'Currency', 'AED'),
        S('status', 'Status', ['Open', 'In progress', 'Delivered', 'Invoiced', 'Closed', 'Cancelled']),
        A('detail', 'Details'),
      ],
      list: ['no', 'date', 'customer', 'quote', 'amount', 'status'],
      badge: (r) => r.status,
    },
    activities: {
      g: 'CRM',
      ic: '✆',
      name: 'Activities',
      fields: [
        D('date', 'Date'),
        S('type', 'Type', ['Call', 'Meeting', 'Email', 'Site visit', 'Follow-up']),
        REF('customer', 'Customer', 'customers', 'name'),
        T('who', 'By'),
        A('notes', 'Summary / outcome'),
        D('next', 'Next follow-up'),
      ],
      list: ['date', 'type', 'customer', 'who', 'next'],
      badge: (r) => r.type,
    },
    /* ---------------- SALES / AR ---------------- */
    invoices: {
      g: 'Sales & AR',
      ic: '▥',
      name: 'Invoices',
      fields: [
        T('no', 'Invoice no.', 'INV-2026-001'),
        D('date', 'Date'),
        REF('customer', 'Customer', 'customers', 'name'),
        REF('so', 'Sales order', 'salesorders', 'no'),
        T('project', 'Project / WO ref'),
        N('amount', 'Amount (excl. tax)'),
        N('tax', 'Tax'),
        T('cur', 'Currency', 'AED'),
        S('status', 'Status', ['Draft', 'Issued', 'Partially paid', 'Paid', 'Overdue', 'Cancelled']),
        D('due', 'Due date'),
        A('notes', 'Notes'),
      ],
      list: ['no', 'date', 'customer', 'amount', 'tax', 'cur', 'status', 'due'],
      badge: (r) => r.status,
      kpi: (d) => [
        {
          n: fmt(
            d
              .filter((r) => ['Issued', 'Partially paid', 'Overdue'].includes(r.status))
              .reduce((s, r) => s + (+r.amount || 0) + (+r.tax || 0), 0),
          ),
          l: 'Outstanding AR',
        },
        { n: d.filter((r) => r.status === 'Overdue').length, l: 'Overdue invoices', warn: 1 },
      ],
    },
    receipts: {
      g: 'Sales & AR',
      ic: '⬇',
      name: 'Receipts',
      fields: [
        T('no', 'Receipt no.', 'RCT-001'),
        D('date', 'Date'),
        REF('customer', 'Customer', 'customers', 'name'),
        REF('invoice', 'Invoice', 'invoices', 'no'),
        N('amount', 'Amount'),
        T('cur', 'Currency', 'AED'),
        S('method', 'Method', ['Bank transfer', 'Cheque', 'Cash', 'Card']),
        T('bankref', 'Bank ref'),
      ],
      list: ['no', 'date', 'customer', 'invoice', 'amount', 'method'],
      badge: (r) => r.method,
    },
    /* ---------------- INVENTORY ---------------- */
    items: {
      g: 'Inventory',
      ic: '▦',
      name: 'Item Master',
      actionsCol: 1,
      fields: [
        AUTOCODE('code', 'Item code', 'items', 'ITM'),
        T('name', 'Description'),
        T('manuf', 'Manufacturer'),
        T('model', 'Model No.'),
        S('cat', 'Category', ['Consumable', 'Spare part', 'Tool', 'Equipment', 'Chemical', 'PPE', 'Other']),
        S('unit', 'UoM', [
          'EA',
          'Grams',
          'Kilo gram',
          'Packet',
          'Tin',
          'Litre',
          'Box',
          'SquareYard',
          'Micrometer',
          'Inches',
          'PCs',
          'Feet',
          'Year',
          'Week',
          'Day',
          'Quarter',
          'Hours',
          'Length',
          'Weight',
          'End',
          'All Sizes',
          'Seal',
          'Reading',
          'R. Trip',
          'Joint',
          'Tool',
          'Lump Sum',
          'Bucket',
          'AU',
          'Unit',
          'Set',
          'Spot',
          'Kelly',
          'Month',
          'Gauge',
          'Can',
          'Metre',
          'Trip',
        ]),
        N('reorder', 'Reorder level', { nospin: 1 }),
        S('curr', 'Currency', ['AED', 'PKR', 'USD', 'SAR', 'GBP', 'EUR', 'QAR', 'OMR']),
        N('cost', 'Item Price', { nospin: 1 }),
        T('loc', 'Default location'),
        FILEF('file', 'Attachment (image or PDF, optional)'),
        A('notes', 'Notes'),
      ],
      list: ['code', 'name', 'manuf', 'model', 'cat', 'unit', 'reorder', 'cost', 'loc', 'attachment'],
      badge: (r) => r.cat,
    },
    stockmoves: {
      g: 'Inventory',
      ic: '⇄',
      name: 'Stock Transactions',
      smlines: true,
      customView: 'smViewOpen',
      customEdit: 'smEditOpen',
      onPick: {
        type: (p) => {
          applyConditionalFields(MODULES.stockmoves, p);
          smTypeChanged();
        },
      },
      fields: [
        {
          k: 'no',
          l: 'Doc No.',
          t: 'computed',
          auto: 1,
          fn: (r) => r.no || nextFyAutoCode('stockmoves', 'no', smDocPrefix(r.type)),
        },
        { ...D('date', 'Date'), auto: 1, fn: () => today() },
        S('type', 'Type', SM_TYPES),
        {
          ...REF('po', 'PO ref', 'purchaseorders', 'no', (r) => r.status === 'Issued' || r.status === 'Partially received'),
          showIf: { field: 'type', values: [GRN_TYPE] },
        },
        { ...REF('vendor', 'Vendor', 'vendors', 'name'), showIf: { field: 'type', values: [GRN_TYPE] } },
        {
          ...S('from', 'From location', STOCK_LOCATIONS),
          showIf: { field: 'type', values: SM_TYPES.filter((t) => t !== GRN_TYPE) },
        },
        S('to', 'To location', STOCK_LOCATIONS),
        T('ref', 'Reference (PO/WO)'),
        { ...T('who', 'By'), auto: 1, fn: () => (typeof SESSION !== 'undefined' && SESSION ? SESSION.name : ''), locked: true },
        C('itemsSummary', 'Items', (r) => r.itemsSummary || ''),
        C('effect', 'Stock Effect', smEffectText),
      ],
      list: ['no', 'date', 'type', 'itemsSummary', 'effect', 'po', 'from', 'to', 'ref', 'who'],
      badge: (r) => smType(r.type),
    },
    /* ---------------- PROCUREMENT ---------------- */
    purchaseorders: {
      g: 'Procurement',
      ic: '▧',
      name: 'Purchase Orders',
      polines: true,
      rowPdf: 'poPdf',
      onPick: { prno: poApplyPr },
      fields: [
        AUTOCODE('no', 'PO no.', 'purchaseorders', 'PO'),
        D('date', 'Date'),
        REF('prno', 'Requisition No.', 'stockmoves', 'no', (r) => r.type === PR_TYPE && !!r.no && !prUsedByOtherPo(r.no)),
        S('potype', 'PO type', ['PO', 'PO_FA', 'Service PO'], { req: 1 }),
        REF('vendor', 'Vendor', 'vendors', 'name'),
        C('amount', 'Amount', (r) => (r.amount ? fmt(+r.amount) : '')),
        S('cur', 'Currency', ['AED', 'PKR', 'USD', 'SAR', 'GBP', 'EUR', 'QAR', 'OMR']),
        N('taxpct', 'Tax %', { nospin: 1 }),
        S('freight', 'Freight Terms', [
          'CFR',
          'FOB',
          'EXW',
          'FCA',
          'FAS',
          'CIF',
          'CIP',
          'CPT',
          'DAF',
          'DES',
          'DEQ',
          'DDU',
          'DDP',
          'DAT',
          'DAP',
        ]),
        S('payterms', 'Payment Terms', [
          'Term 60 Days',
          'Term 90 Days',
          'BALANCE AFTER DELIVERY AND INSPECTION',
          'BALANCE PAYMENT AFTER DELIVERY',
          'DELIVERY AGAINST PAYMENT',
          'Term 30 Days',
          'Term 15 Days',
          'Advance Payment',
          'Term 45 Days',
          'Term 70 Days',
          'SERVICE AGAINST PAYMENT',
        ]),
        { k: 'status', l: 'Status', t: 'computed', auto: 1, fn: (r) => r.status || 'Draft' },
        D('deldate', 'Required delivery'),
        T('shipto', 'Deliver to'),
        A('terms', 'Terms / notes'),
      ],
      list: ['no', 'date', 'prno', 'vendor', 'amount', 'status', 'deldate'],
      badge: (r) => r.status,
      kpi: (d) => [
        { n: d.filter((r) => ['Issued', 'Acknowledged', 'Partially received'].includes(r.status)).length, l: 'Open POs' },
      ],
    },
    grns: {
      g: 'Procurement',
      ic: '⬈',
      name: 'Goods Receipts',
      hidden: 1,
      grnlines: true,
      rowPdf: 'grnPdf',
      editModal: 'grnEditOpen',
      fields: [
        { k: 'no', l: 'GRN no.', t: 'computed', auto: 1, fn: (r) => r.no || nextYearCode('grns', 'no', 'GRN') },
        { ...D('date', 'Date'), req: 1 },
        {
          ...REF('po', 'PO ref', 'purchaseorders', 'no', (r) => r.status === 'Issued' || r.status === 'Partially received'),
          req: 1,
        },
        REF('vendor', 'Vendor', 'vendors', 'name'),
        A('items', 'Items received'),
        {
          k: 'status',
          l: 'Status',
          t: 'computed',
          auto: 1,
          fn: (r) => (coll('purchaseorders').find((p) => p.no === r.po) || {}).status || 'Draft',
        },
        {
          ...T('who', 'Received by'),
          req: 1,
          auto: 1,
          fn: () => (typeof SESSION !== 'undefined' && SESSION ? SESSION.name : ''),
        },
      ],
      list: ['no', 'date', 'po', 'vendor', 'status', 'who'],
      badge: (r) => r.status,
    },
    vendorbills: {
      g: 'Procurement',
      ic: '▨',
      name: 'Vendor Bills',
      vblines: true,
      fields: [
        {
          k: 'no',
          l: 'Bill no.',
          t: 'computed',
          auto: 1,
          fn: (r) => r.no || (r.po ? nextVendorBillNo((coll('purchaseorders').find((p) => p.no === r.po) || {}).potype) : ''),
        },
        D('date', 'Date'),
        REF('vendor', 'Vendor', 'vendors', 'name'),
        {
          ...REF('po', 'PO ref', 'purchaseorders', 'no', (r) => r.status === 'Received' || r.status === 'Partially received'),
          req: 1,
        },
        N('amount', 'Amount (excl. tax)'),
        N('tax', 'Tax'),
        T('cur', 'Currency', 'AED'),
        { k: 'status', l: 'Status', t: 'computed', auto: 1, fn: vbStatus },
        D('due', 'Due date'),
      ],
      list: ['no', 'date', 'vendor', 'po', 'amount', 'status', 'due'],
      badge: vbStatus,
      kpi: (d) => [{ n: fmt(d.reduce((s, r) => s + (+r.amount || 0) + (+r.tax || 0), 0)), l: 'Total Vendor Bills' }],
    },
    payments: {
      g: 'Procurement',
      ic: '↑',
      name: 'Payment Vouchers',
      fields: [
        T('no', 'Voucher no.', 'PV-2026-001'),
        D('date', 'Date'),
        REF('vendor', 'Payee / vendor', 'vendors', 'name'),
        REF('bill', 'Vendor bill ref', 'vendorbills', 'no'),
        N('amount', 'Amount'),
        T('cur', 'Currency', 'AED'),
        S('method', 'Method', ['Bank transfer', 'Cheque', 'Cash', 'Card']),
        T('bankref', 'Bank / cheque ref'),
        T('approvedby', 'Approved by'),
        A('narr', 'Narration'),
      ],
      list: ['no', 'date', 'vendor', 'bill', 'amount', 'method', 'approvedby'],
      badge: (r) => r.method,
    },
    /* ---------------- MAINTENANCE (group key 'Fixed Assets', shown as "Maintenance" — see GROUP_LABEL) ----------------
   The Asset Register itself is under Inventory. */
    assets: {
      g: 'Inventory',
      ic: '⬢',
      name: 'Asset Register',
      newScreen: 1,
      customView: 'assetViewOpen',
      customEdit: 'assetEditOpen',
      customList: 'assetListHtml',
      customReport: 'assetReportPdf',
      fields: [
        { k: 'code', l: 'Asset code', t: 'computed', auto: 1, fn: (r) => r.code || nextYearCode('assets', 'code', 'FA') },
        REF('item', 'Item (from Item Master)', 'items', 'name', (r) => ASSET_ITEM_CATS.includes(r.cat)),
        { k: 'totalqty', l: 'Total Quantity', t: 'computed', auto: 1, watchOn: 'item', fn: (r) => assetTotalQty(r.item) },
        { k: 'taggedqty', l: 'Tagged Quantity', t: 'computed', auto: 1, watchOn: 'item', fn: (r) => assetTaggedQty(r.item) },
        { ...T('assettag', 'Asset Tag Number'), req: 1 },
        { ...T('name', 'Asset description'), req: 1 },
        {
          ...S('cat', 'Category', [
            'Plant & machinery',
            'Inspection equipment',
            'Vehicles',
            'IT & office',
            'Furniture',
            'Buildings',
            'Other',
          ]),
          req: 1,
        },
        { ...D('acq', 'Acquisition date'), req: 1 },
        N('cost', 'Cost', { nospin: 1 }),
        { ...S('cur', 'Currency', ['AED', 'PKR', 'USD', 'SAR', 'GBP', 'EUR', 'QAR', 'OMR']), req: 1, auto: 1, fn: () => 'PKR' },
        { ...N('life', 'Useful life (years)', { nospin: 1 }), req: 1 },
        N('salvage', 'Salvage value', { nospin: 1 }),
        { ...T('loc', 'Location / custodian'), req: 1 },
        { ...S('status', 'Status', ['In service', 'Under maintenance', 'Idle', 'Disposed', 'Written off']), req: 1 },
        { k: 'disp', l: 'Disposal date', t: 'computed', auto: 1, fn: (r) => assetDisposalDate(r.acq, r.life) },
      ],
      list: ['code', 'assettag', 'name', 'cat', 'acq', 'life', 'disp', 'status'],
      badge: (r) => r.status,
      kpi: (d) => [
        { n: d.filter((r) => r.status === 'In service').length, l: 'Assets in service' },
        { n: fmt(d.filter((r) => r.status !== 'Disposed').reduce((s, r) => s + (+r.cost || 0), 0)), l: 'Gross book value' },
      ],
    },
    maintenance: {
      g: 'Fixed Assets',
      ic: '⚙',
      name: 'Maintenance Log',
      fields: [
        D('date', 'Date'),
        REF('asset', 'Asset', 'assets', 'name'),
        S('type', 'Type', ['Preventive', 'Corrective', 'Calibration', 'Statutory']),
        A('work', 'Work performed'),
        N('cost', 'Cost'),
        T('by', 'By / vendor'),
        D('next', 'Next due'),
      ],
      list: ['date', 'asset', 'type', 'cost', 'by', 'next'],
      badge: (r) => r.type,
    },
    /* ---------------- HR ---------------- */
    /* Where a job actually happened, named once instead of typed again on
   every report. A row is one Location and one Sub Location under it;
   the Location names come from the master list this company shares with
   its ISO system, and a Sub Location is ERP's own - that table has no
   room for one. Work Orders pick from these, and a report picks a Work
   Order, so a site is spelled the same way everywhere it appears. */
    /* Which work order numbers are whose.

   One row is one inspector and one run of numbers. An administrator
   writes it; everybody reads it, because an inspector has to be able to
   see the numbers that are theirs. The writing is held back on the
   server too (ADMIN_MODS in records.js), since hiding a screen does not
   close a route. */
    woalloc: {
      g: 'Inspection',
      ic: '⊞',
      name: 'Allocation Of Work Order',
      admin: 1,
      icons: 1,
      cols: 2,
      fields: [
        /* Every employee, whatever the department, with the designation beside
       the name to tell people apart. Only the name is stored: woAllocMine
       matches it against the name the inspector signs in with. */
        {
          ...REF('insp', 'Inspector Name', 'employees', 'name'),
          req: 1,
          optLabel: (n) => {
            const e = coll('employees').find((x) => x.name === n);
            if (!e) return n;
            return (
              n + (e.jobtitle ? ' \u2014 ' + e.jobtitle : '') + (e.status && e.status !== 'Active' ? ' (' + e.status + ')' : '')
            );
          },
        },
        { ...N('from', 'From Work Order No'), req: 1 },
        /* Left blank, the range is the one number in From. */
        N('to', 'To Work Order No'),
      ],
      /* A range that cannot be read as a range is refused here rather than
     flagged on the table afterwards, so every row in the register is one
     woAllocRange can read. */
      rule: (v) => {
        const from = parseInt(v.from, 10),
          to = parseInt(v.to, 10);
        const toTyped = String(v.to == null ? '' : v.to).trim() !== '';
        if (!(from > 0)) return 'From Work Order No has to be a number.';
        if (toTyped && !(to > 0)) return 'To Work Order No has to be a number, or left blank for a single number.';
        if (toTyped && to < from) return 'To Work Order No (' + to + ') is below From Work Order No (' + from + ').';
        if (toTyped && to - from + 1 > WO_ALLOC_MAX)
          return 'That is ' + (to - from + 1) + ' numbers. Allocate ' + WO_ALLOC_MAX + ' or fewer at a time.';
        return null;
      },
      list: ['insp', 'from', 'to'],
    },
    insplocs: {
      g: 'Inspection',
      ic: '◉',
      name: 'Add Location',
      admin: 1,
      cols: 2,
      /* The register holds the Sub Locations ({loc, subloc}); the screen is its
     own (jobLocMount): the locations list and this register in one form and
     one table. The fields are here for Work Orders and the generic API. */
      fields: [
        { ...T('loc', 'Location'), t: 'locref', req: 1 },
        { ...T('subloc', 'Sub Location', 'Site A'), req: 1 },
      ],
      list: ['loc', 'subloc'],
    },

    contracts: {
      g: 'Inspection',
      ic: '☷',
      name: 'Client Contracts',
      per: 15,
      att: 1,
      icons: 1,
      labels: { client: 'Client name', value: 'Value' },
      plist: true,
      onPick: { company: ctrCompanyPicked, quote: ctrApplyQuote, cur: () => plRecalc() },
      fields: [
        { k: 'no', l: 'Contract no.', t: 'computed', auto: 1, fn: (r) => r.no || nextContractNo(r.company) },
        { k: 'company', l: 'Company', t: 'acctco' },
        REF('client', 'Client', 'customers', 'name'),
        S('ctype', 'Contract type', [
          'Master service agreement',
          'Frame agreement',
          'Call-out contract',
          'Rate agreement',
          'Spot PO',
          'Tender award',
        ]),
        { k: 'quote', l: 'Quotation', t: 'wonqt' },
        A('scope', 'Scope of services'),
        D('start', 'Start date'),
        D('end', 'End date'),
        N('value', 'Contract value'),
        S('cur', 'Currency', ['AED', 'USD', 'PKR', 'SAR', 'QAR', 'KWD', 'BHD', 'OMR', 'EUR', 'GBP']),
        T('rates', 'Client Reference', 'Optional'),
        T('kam', 'Account manager'),
        S('status', 'Status', ['Draft', 'Active', 'Suspended', 'Expired', 'Closed']),
        A('notes', 'Notes'),
      ],
      list: ['no', 'client', 'ctype', 'rates', 'start', 'end', 'value', 'status'],
      badge: (r) => r.status,
      kpi: (d) => [
        { n: d.filter((r) => r.status === 'Active').length, l: 'Active contracts' },
        {
          n: d.filter((r) => r.status === 'Active' && r.end && new Date(r.end) - Date.now() < 45 * 864e5).length,
          l: 'Expiring within 45 days',
          warn: d.some((r) => r.status === 'Active' && r.end && new Date(r.end) - Date.now() < 45 * 864e5),
        },
      ],
    } /* Field-for-field mirror of the printed Premier Tubular work-order form
   (see woPdf() — every field below prints, and nothing prints that isn't
   entered here). `contract`/`status` are the only two ERP-only extras:
   they drive the contract map + KPIs and stay off the printed sheet. */,
    /* nolist: the saved-records table lives on its own screen (View Work
   Orders — renderWoView), so this one only shows the entry form. */
    workorders: {
      g: 'Inspection',
      ic: '✎',
      name: 'Work Orders',
      att: 1,
      wlist: true,
      onPick: { contract: () => wlRefresh() },
      cols: 2,
      nolist: true,
      fields: [
        D('date', 'Work Order Date'),
        LOCF('loc', 'Location'),
        REF('client', 'Bill To Customer', 'customers', 'name'),
        REFIN('subloc', 'Sub Location', 'insplocs', 'subloc', 'loc', 'loc'),
        { ...REFIN('contract', 'Contract No', 'contracts', 'no', 'client', 'client'), narrowNeed: 1 },
        T('attntype', 'Attention Type'),
        S('approval', 'Approval', APPROVALS),
        { ...T('no', 'User wise Work Order No.'), t: 'woalloc', req: 1 },
        A2('remarks', 'Remarks'),
        D('from', 'From Date'),
        D('to', 'To Date'),
        RECNO('workorders'),
      ],
      list: ['recno', 'no', 'date', 'client', 'loc', 'from', 'to', 'approval'],
      badge: (r) => apprLabel(apprOf(r)),
      kpi: (d) => [
        { n: d.filter((r) => apprOf(r) === APPR_INPROC).length, l: 'In process' },
        {
          n: d.filter((r) => apprOf(r) !== APPR_APPROVED && r.to && new Date(r.to) < new Date()).length,
          l: 'Past To Date, not approved',
          warn: d.some((r) => apprOf(r) !== APPR_APPROVED && r.to && new Date(r.to) < new Date()),
        },
      ],
      /* The number has to be one allocated to whoever is filling this in.

     A work order that already exists is the exception, and has to be: its
     number is on paper and it may have been filed long before any of this
     existed, so opening one to fix a date must not be refused. Only a
     number being set or changed is checked. */
      rule: (v, existing) => {
        const no = String(v.no == null ? '' : v.no).trim();
        if (existing && String(existing.no == null ? '' : existing.no).trim() === no) return null;
        if (!no) return 'User wise Work Order No. is required. ' + woAllocWhy();
        if (woAllocNumbers().indexOf(no) >= 0) return null;
        return 'Work order number ' + no + ' is not allocated to you. ' + woAllocWhy();
      },
    },
    /* Course / qualification is a pick: a Course asks for its Credit Hours, a
   Qualification for the Institute (showIf). The title stays in `course` and
   the two dates keep their old keys (date = Start, expiry = End), so records
   saved before this still show their title and dates. */
    trainings: {
      g: 'Human Resources',
      ic: '✎',
      name: 'Training & Competence',
      cols: 2,
      att: 1,
      list_presorted: true,
      fields: [
        REF('emp', 'Employee', 'employees', 'name'),
        S('ctype', 'Course / qualification', ['Course', 'Qualification']),
        T('course', 'Title / name'),
        { ...N('credits', 'Credit hours'), showIf: { field: 'ctype', values: ['Course'] } },
        { ...T('institute', 'Institute'), showIf: { field: 'ctype', values: ['Qualification'] } },
        T('provider', 'Provider'),
        D('date', 'Start date'),
        D('expiry', 'End date'),
        T('certno', 'Certificate no.'),
      ],
      list: ['emp', 'ctype', 'course', 'credits', 'institute', 'provider', 'date', 'expiry'],
      cellHtml: { credits: (r) => (r.credits === '' || r.credits == null ? '' : str(String(+r.credits))) },
      // newest start date first; no date yet goes last
      sort: (a, b) => !a.date - !b.date || String(b.date || '').localeCompare(String(a.date || '')),
      rule: (v) => (v.date && v.expiry && v.expiry < v.date ? 'End date cannot be before the Start date.' : null),
      kpi: (d) => [
        { n: d.length, l: 'Total records' },
        { n: d.filter((r) => r.ctype === 'Course').length, l: 'Courses' },
        { n: d.filter((r) => r.ctype === 'Qualification').length, l: 'Qualifications' },
        {
          n: Math.round(d.filter((r) => r.ctype === 'Course').reduce((t, r) => t + (+r.credits || 0), 0) * 10) / 10,
          l: 'Credit hours (courses)',
        },
      ],
    },
    /* ---------------- COMPLIANCE ---------------- */
    docs: {
      g: 'Compliance',
      ic: '§',
      name: 'Controlled Documents',
      fields: [
        T('docno', 'Doc no.', 'IMS-POL-001'),
        T('title', 'Title'),
        SM('std', 'Standard(s)', [
          'ISO 9001',
          'ISO 14001',
          'ISO 45001',
          'API Q2',
          'ISO 17020',
          'ISO 17025',
          'ISO 27001',
          'Other',
        ]),
        S('dtype', 'Type', ['Manual', 'Procedure', 'Work instruction', 'Form', 'Policy', 'Plan']),
        T('rev', 'Revision', '0'),
        D('effdate', 'Effective date'),
        D('review', 'Next review'),
        T('owner', 'Owner'),
        S('status', 'Status', ['Draft', 'Under review', 'Approved', 'Obsolete']),
      ],
      list: ['sno', 'docno', 'title', 'std', 'dtype', 'rev', 'review', 'status'],
      list_presorted: 1,
      sort: docOrder,
      tabs: [
        { id: 'all', name: 'All' },
        { id: 'pol', name: 'Policy', test: (r) => docKind(r) === 0 },
        { id: 'pro', name: 'Procedure', test: (r) => docKind(r) === 1 },
        { id: 'form', name: 'Forms', test: (r) => docKind(r) === 2 },
      ],
      badge: (r) => r.status,
      kpi: (d) => [{ n: d.filter((r) => r.status === 'Approved').length, l: 'Approved documents' }],
    },
    audits: {
      g: 'Compliance',
      ic: '☑',
      name: 'Audits',
      fields: [
        T('no', 'Audit no.', 'AUD-2026-01'),
        S('atype', 'Type', ['Internal', 'External / CB', 'Client', 'Supplier']),
        SM('std', 'Standard(s)', ['ISO 9001', 'ISO 14001', 'ISO 45001', 'API Q2', 'ISO 17020', 'ISO 17025', 'ISO 27001']),
        D('date', 'Date'),
        T('auditor', 'Auditor(s)'),
        T('scope', 'Scope / area'),
        N('findings', 'Findings count'),
        S('status', 'Status', ['Planned', 'In progress', 'Report issued', 'Closed']),
        A('summary', 'Summary'),
      ],
      list: ['no', 'atype', 'std', 'date', 'auditor', 'findings', 'status'],
      badge: (r) => r.status,
    },
    /* The fields are those of FM-002-01, in its order. The `noform` ones are not
   asked for on the new form: the approver fills them, or the server keeps
   them (backend/routes/ncr.js). They are listed for the modal and the table. */
    ncrs: {
      g: 'Compliance',
      ic: '⚠',
      name: 'NCR / CAPA',
      rowActs: 'ncrActs',
      onPick: { rpname: (p) => ncrReporterPicked(p) },
      fields: [
        {
          ...T('no', 'CAR No.'),
          req: 1,
          head: (
            <>
              <b>SECTION A</b>Reporting Personnel
            </>
          ),
        },
        {
          ...REF('rpname', 'Name of Reporting Personnel', 'employees', 'name'),
          req: 1,
          auto: 1,
          free: 1,
          multi: 1,
          fn: () => (SESSION ? SESSION.name : ''),
          optLabel: (n) => ncrPersonLabel(n),
        },
        {
          ...REF('rpdept', 'Department of Reporting Personnel', 'shared_departments', 'name'),
          req: 1,
          auto: 1,
          free: 1,
          multi: 1,
          fn: () => ncrDeptOf(SESSION ? SESSION.name : ''),
        },
        { ...D('date', 'Reporting Date'), req: 1, auto: 1, fn: () => today() },
        { ...REF('cdept', 'Concerned Department', 'shared_departments', 'name'), req: 1, free: 1, multi: 1 },
        {
          ...REF('cperson', 'Name of Concerned Dept. Personnel', 'employees', 'name'),
          req: 1,
          free: 1,
          multi: 1,
          optLabel: (n) => ncrPersonLabel(n),
        },
        SM('std', 'Standard(s)', ['ISO 9001', 'ISO 14001', 'ISO 45001', 'API Q2', 'ISO 17020', 'ISO 17025', 'ISO 27001', 'N/A']),
        {
          ...R1('nctype', 'Type of Non-Conformance', [
            'a) Service/Product non-conformance',
            'b) Internal Audit',
            'c) Customer Complaint',
            'd) Regulatory Finding',
            'e) System/Process non-conformance',
            'f) Vendor / Sub contracting',
            'g) Others :',
          ]),
          req: 1,
        },
        { ...A('desc', 'Details of Non-Conformity'), req: 1 },
        S('category', 'Category of Non-Conformance', ['Minor', 'Major', 'Needs Improvement']),
        S('qmsres', 'Approval from QMS Team Head', ['Accepted', 'Rejected']),
        { ...REF('qmsby', 'QMS Team Head', 'employees', 'name'), optLabel: (n) => ncrPersonLabel(n) },
        D('qmsdate', 'QMS Approval Date'),
        ...[
          A('rootcause', 'Root Cause'),
          A('correction', 'Correction to be Taken'),
          A('ca', 'Corrective Action'),
          D('due', 'Target Date'),
          A('pa', 'Preventive Action'),
          T('ownerName', 'Raised by'),
          T('approverName', 'Belongs to'),
          T('status', 'Status'),
        ].map((f) => ({ ...f, noform: 1 })),
      ],
      list: ['no', 'date', 'nctype', 'desc', 'ownerName', 'approverName', 'due', 'status'],
      cellHtml: {
        no: (r) => (
          <b style={{ whiteSpace: 'nowrap' }}>
            {ncrHot(r.id) ? (
              <>
                <span className="nc-dot sm" />{' '}
              </>
            ) : null}
            {r.no || ''}
          </b>
        ),
        date: (r) => <span style={{ whiteSpace: 'nowrap' }}>{ncrDate(r.date)}</span>,
        nctype: (r) =>
          r.nctype ? (
            <div className="rk-desc" style={{ minWidth: '110px', maxWidth: '170px' }} title={r.nctype}>
              {r.nctype}
            </div>
          ) : (
            <span className="hint">—</span>
          ),
        desc: (r) =>
          r.desc ? (
            <div className="rk-desc" title={r.desc}>
              {r.desc}
            </div>
          ) : (
            <span className="hint">—</span>
          ),
        approverName: (r) =>
          r.approverId ? (
            <>
              {ncrTo(r)}
              {r.viaOwner === 'outside' ? (
                <div className="nc-sub">Not an employee</div>
              ) : r.viaOwner === 'nologin' ? (
                <div className="nc-sub">No ERP login</div>
              ) : null}
            </>
          ) : (
            <span className="hint">—</span>
          ),
        due: (r) => ncrDueCell(r),
        status: (r) => ncrStatusCell(r),
      },
      badge: (r) => r.status,
      kpi: (d) => [
        { n: d.filter((r) => r.status !== 'Closed').length, l: 'Open NCRs', warn: 1 },
        { n: d.filter((r) => r.approverId && !r.respondedAt && r.status !== 'Closed').length, l: 'Waiting for response' },
        { n: d.filter((r) => r.approverId && r._wait && r._wait.due).length, l: 'Follow-up due', warn: 1 },
      ],
    },
    risks: {
      g: 'Compliance',
      ic: '◮',
      name: 'Risk & Opportunity',
      customView: 'riskViewOpen',
      customEdit: 'riskEditOpen',
      cellHtml: {
        type: (r) => riskTypePill(r.type),
        desc: (r) =>
          r.desc ? (
            <div className="rk-desc" title={r.desc}>
              {r.desc}
            </div>
          ) : (
            <span className="hint">—</span>
          ),
      },
      fields: [
        T('no', 'Risk no.', 'RSK-01'),
        { ...S('type', 'Type', ['Risk', 'Opportunity', 'Risk & Opportunity']), req: 1 },
        S('cat', 'Category', ['Quality', 'Environment', 'OH&S', 'Business', 'Impartiality (17020/17025)', 'Legal']),
        SM('std', 'Standard(s)', ['ISO 9001', 'ISO 14001', 'ISO 45001', 'API Q2', 'ISO 17020', 'ISO 17025', 'ISO 27001']),
        A('desc', 'Description'),
        S('like', 'Likelihood', ['1 - Rare', '2 - Unlikely', '3 - Possible', '4 - Likely', '5 - Almost certain']),
        S('sev', 'Severity', ['1 - Minor', '2 - Moderate', '3 - Serious', '4 - Major', '5 - Critical']),
        A('controls', 'Existing controls'),
        A('actions', 'Planned actions'),
        T('owner', 'Owner'),
        D('review', 'Review date'),
        S('status', 'Status', ['Open', 'Mitigating', 'Accepted', 'Closed']),
      ],
      list: ['no', 'type', 'cat', 'desc', 'std', 'like', 'sev', 'owner', 'review', 'status'],
      badge: (r) => r.status,
    },
    hse: {
      g: 'Compliance',
      ic: '✚',
      name: 'HSE Incidents',
      fields: [
        T('no', 'Incident no.', 'HSE-2026-01'),
        D('date', 'Date'),
        S('itype', 'Type', [
          'Near miss',
          'First aid',
          'Medical treatment',
          'LTI',
          'Property damage',
          'Environmental',
          'Observation',
        ]),
        T('loc', 'Location'),
        A('desc', 'Description'),
        A('cause', 'Immediate cause'),
        A('action', 'Action taken'),
        S('status', 'Status', ['Reported', 'Under investigation', 'Closed']),
      ],
      list: ['no', 'date', 'itype', 'loc', 'status'],
      badge: (r) => r.itype,
      kpi: (d) => [{ n: d.filter((r) => r.itype === 'LTI').length, l: 'LTIs', warn: 1 }],
    },
    mgtreviews: {
      g: 'Compliance',
      ic: '◫',
      name: 'Management Reviews',
      fields: [
        D('date', 'Date'),
        T('ref', 'Reference', 'MR-2026-01'),
        S('std', 'Scope', [
          'Integrated IMS',
          'ISO 9001',
          'ISO 14001',
          'ISO 45001',
          'API Q2',
          'ISO 17020',
          'ISO 17025',
          'ISO 27001',
        ]),
        T('chair', 'Chaired by'),
        A('inputs', 'Key inputs discussed'),
        A('outputs', 'Decisions / actions'),
        D('next', 'Next review'),
      ],
      list: ['date', 'ref', 'std', 'chair', 'next'],
      badge: (r) => r.std,
    },
    calibrations: {
      g: 'Compliance',
      ic: '◎',
      name: 'M&TE / Calibration',
      fields: [
        T('eqid', 'Equipment ID', 'MTE-001'),
        T('name', 'Equipment / instrument'),
        T('make', 'Make / model'),
        T('sn', 'Serial no.'),
        T('certno', 'Cal. cert no.'),
        T('provider', 'Calibrated by'),
        D('caldate', 'Cal. date'),
        D('due', 'Cal. due'),
        T('trace', 'Traceability (NMI/SI route)'),
        S('status', 'Status', ['In service', 'Due soon', 'Overdue', 'Out of service']),
      ],
      list: ['eqid', 'name', 'sn', 'certno', 'caldate', 'due', 'status'],
      badge: (r) => r.status,
      kpi: (d) => [{ n: d.filter((r) => r.status === 'Overdue').length, l: 'Calibration overdue', warn: 1 }],
    },
    apiq2: {
      g: 'Compliance',
      ic: '✦',
      name: 'API Q2 Clause Matrix',
      fields: [
        S('clause', 'API Spec Q2 clause', [
          '4.1 Quality Management System',
          '4.2 Management Responsibility',
          '4.3 Organization Capability',
          '4.4 Documentation Requirements',
          '4.5 Control of Records',
          '5.1 Contract Review',
          '5.2 Planning',
          '5.3 Risk Assessment and Management',
          '5.4 Design and Development',
          '5.5 Contingency Planning',
          '5.6 Purchasing',
          '5.7 Execution of Service',
          '5.7.3 Identification and Traceability',
          '5.7.4 Product Inspection / Testing',
          '5.7.5 Preservation of Product',
          '5.7.6 Customer-Supplied Property',
          '5.8 Control of Testing, Measuring & Monitoring Equipment',
          '5.9 Product Release',
          '5.10 Control of Nonconformities',
          '5.11 Management of Change (MOC)',
          '6.1 Monitoring, Measuring & Improvement — General',
          '6.2.1 Customer Satisfaction',
          '6.2.2 Internal Audit',
          '6.2.3 Process Evaluation',
          '6.3 Analysis of Data',
          '6.4.2 Corrective Action',
          '6.4.3 Preventive Action',
          '6.5 Management Review',
        ]),
        A('req', 'Requirement summary'),
        T('docref', 'Implementing document / procedure', 'QMS-PR-__'),
        T('evidence', 'Evidence / records'),
        T('owner', 'Process owner'),
        S('status', 'Implementation status', ['Implemented', 'Partially implemented', 'Not implemented', 'Not applicable']),
        D('lastaudit', 'Last audited'),
        A('notes', 'Gaps / remarks'),
      ],
      list: ['clause', 'docref', 'owner', 'status', 'lastaudit'],
      badge: (r) => r.status,
      kpi: (d) => [
        { n: d.filter((r) => r.status === 'Implemented').length, l: 'Q2 clauses implemented' },
        {
          n: d.filter((r) => r.status === 'Not implemented' || r.status === 'Partially implemented').length,
          l: 'Q2 gaps open',
          warn: d.some((r) => r.status === 'Not implemented'),
        },
      ],
    },
  };
}
