import { engine, engineReady, loadEngine } from '../inspection/engine.js';
import { show } from '../../ui/show.jsx';
import { MODULES } from './modules.jsx';
import { modAdminOnly, route, set_route } from './navigation.js';
import { SESSION, modKey } from './auth.js';
import { canSee, routeGroup } from './masterData.jsx';
import { pageHeroSet } from './shell.jsx';
import { renderIsoAdmin } from '../admin/isoAdmin.jsx';
import { renderUsers } from '../admin/users.jsx';
import { renderLiveAttendance } from '../hr/attendance.jsx';
import { renderAttendanceReport } from '../hr/attendanceReport.jsx';
import { renderHolidays } from '../hr/holidays.jsx';
import { renderPayroll, renderTaxCalc } from '../hr/payroll.jsx';
import { renderPayrollSlips } from '../hr/payrollSlips.jsx';
import { renderLeaveRequests } from '../hr/leave.jsx';
import { renderOvertime } from '../hr/overtime.jsx';
import { renderLeaveRecords } from '../hr/leaveRecords.jsx';
import { renderMyCard } from '../hr/businessCard.jsx';
import { FORM_GUARD } from '../hr/employeeForm.jsx';
import { renderHrEmployees } from '../hr/employeeList.jsx';
import { renderEmpView } from '../hr/employeeView.jsx';
import { renderDcrList } from '../compliance/documentChange.jsx';
import { renderCrmCustomers } from '../crm/customerList.jsx';
import { renderCrmCustomerForm } from '../crm/customerImport.jsx';
import { renderCrmRfqView, renderCrmRfqs } from '../crm/rfqs.jsx';
import { renderCrmQuotationAdd, renderCrmQuotationEdit, renderCrmQuotations } from '../crm/quotations.jsx';
import { renderCrmQtReport } from '../crm/quotationReport.jsx';
import { renderCrmQuotationRecycleBin, renderCrmQuotationView, renderCrmRecycleBin } from '../crm/quotationRevisions.jsx';
import { renderCrmServices } from '../crm/services.jsx';
import { renderModule } from './moduleScreen.jsx';
import { renderNcrHome } from '../compliance/ncr.jsx';
import { renderStockTxnReport } from '../inventory/stockTransactionReport.jsx';
import { glEnsure, renderGlCoa, renderGlCompanies, renderGlFx, renderGlJe } from '../accounting/ledger.jsx';
import { renderGlTaxes } from '../accounting/taxes.jsx';
import { renderWoView } from '../inspection/viewWorkOrders.jsx';
import { renderStockReport } from '../../pages/StockReport.jsx';
import {
  renderGlBs,
  renderGlCons,
  renderGlLedger,
  renderGlPl,
  renderGlRefs,
  renderGlTb,
} from '../../pages/AccountingReports.jsx';
import { renderDashboard } from '../../pages/Dashboard.jsx';
import { renderInspMap } from '../../pages/ContractMap.jsx';

export const TITLES = {
  dashboard: ['Home', 'Dashboard'],
  ncr_home: ['Home', 'NCR / CAPA'],
  my_card: ['Home', 'My Card & Signature'],
  leave_requests: ['Home', 'Leave Requests'],
  overtime: ['Home', 'Remote Work Attendance'],
  crm_customers: ['CRM', 'Customers & Vendors'],
  crm_customer_form: ['CRM', 'Add / Edit Customer or Vendor'],
  crm_services: ['CRM', 'Service Catalogue'],
  crm_rfqs: ['Procurement', 'RFQs'],
  crm_rfq_view: ['Procurement', 'RFQ Detail'],
  crm_recyclebin: ['Procurement', 'Recycle Bin'],
  crm_quotations: ['CRM', 'Quotations'],
  crm_qt_report: ['CRM', 'Quotation Report'],
  crm_quotation_add: ['CRM', 'Add Quotation'],
  crm_quotation_edit: ['CRM', 'Edit Quotation'],
  crm_quotation_view: ['CRM', 'Quotation Detail'],
  crm_quotation_recyclebin: ['CRM', 'Quotations Recycle Bin'],
  hr_employees: ['Human Resources', 'Employees'],
  hr_employee_view: ['Human Resources', 'Employee Detail'],
  hr_attendance: ['Human Resources', 'Live Attendance'],
  hr_report: ['Human Resources', 'Attendance Report'],
  hr_leave_records: ['Human Resources', 'Leave Records'],
  hr_payroll_slips: ['Human Resources', 'Payroll / Slips'],
  gl_companies: ['Accounting', 'Companies'],
  gl_fx: ['Accounting', 'Currencies & FX'],
  gl_coa: ['Accounting', 'Chart of Accounts'],
  gl_je: ['Accounting', 'Journal Entries'],
  gl_ledger: ['Accounting', 'General Ledger'],
  gl_tb: ['Accounting', 'Trial Balance'],
  gl_pl: ['Accounting', 'Profit & Loss'],
  gl_bs: ['Accounting', 'Balance Sheet'],
  gl_cons: ['Accounting', 'Consolidated'],
  gl_taxes: ['Accounting', 'Taxes'],
  gl_refs: ['Accounting', 'Purpose & Bank Codes'],
  insp_report: ['Inspection', 'Detailed Report'],
  insp_list: ['Inspection', 'Saved Reports'],
  insp_wo_view: ['Inspection', 'View Work Orders'],
  insp_map: ['Inspection', 'Contract Map'],
  inv_stock_report: ['Inventory', 'Stock Reports'],
  inv_stock_txn_report: ['Inventory', 'Stock Transaction Report'],
  dcr_list: ['Compliance', 'Document Change Request'],
  users: ['Administration', 'Users & Roles'],
  iso_admin: ['Administration', 'ISO Admin Password'],
};
/* Only ever seen on a first visit: the inspection code is fetched soon
   after signing in and then kept on the machine. */
function waitForEngine() {
  const here = () => routeGroup(route) === 'Inspection';
  const el = document.getElementById('content');
  show(
    el,
    <div className="card">
      <div className="card-b">
        <div className="empty">Loading the inspection forms…</div>
      </div>
    </div>,
  );
  loadEngine().then(
    () => {
      if (here()) render();
    },
    () => {
      if (here())
        show(
          el,
          <div className="card">
            <div className="card-b">
              <div className="empty">
                The inspection forms could not be downloaded. Check the connection.
                <br />
                <button className="btn small" style={{ marginTop: '10px' }} onClick={() => render()}>
                  Try again
                </button>
              </div>
            </div>
          </div>,
        );
    },
  );
}
export function render() {
  let crumb, title;
  if (!SESSION) {
    return;
  }
  if (FORM_GUARD) return; // a form with unsaved input is open — see FORM_GUARD above; a foreground Save/Cancel will re-render explicitly
  if (route.startsWith('m_') && (!canSee(routeGroup(route)) || !MODULES[modKey()] || modAdminOnly(modKey()))) {
    set_route('dashboard');
  } // !MODULES[...] guards a stale saved route to a module that's since been removed
  // Accounting (gl_*) isn't built on the generic MODULES/recEnsure system
  // above — it's its own hand-built screens over 3 server-backed modules
  // (glcompanies/glcurrencies/gljournals), so it needs its own sync hook.
  // Dashboard also needs it for the "Net income" KPI tile.
  if ((route.startsWith('gl_') || route === 'dashboard') && canSee('Accounting')) glEnsure();
  const wait = routeGroup(route) === 'Inspection' && !engineReady();
  if (route.startsWith('m_')) {
    const m = MODULES[modKey()];
    crumb = m.g;
    title = m.name;
    if (!wait) renderModule();
  } else {
    const t = TITLES[route] || ['Home', 'Dashboard'];
    crumb = t[0];
    title = t[1];
    if (!wait)
      (
        ({
          dashboard: renderDashboard,
          ncr_home: renderNcrHome,
          my_card: renderMyCard,
          leave_requests: renderLeaveRequests,
          overtime: renderOvertime,
          crm_customers: renderCrmCustomers,
          crm_customer_form: renderCrmCustomerForm,
          crm_services: renderCrmServices,
          crm_rfqs: renderCrmRfqs,
          crm_rfq_view: renderCrmRfqView,
          crm_quotations: renderCrmQuotations,
          crm_qt_report: renderCrmQtReport,
          crm_quotation_add: renderCrmQuotationAdd,
          crm_quotation_edit: renderCrmQuotationEdit,
          crm_quotation_view: renderCrmQuotationView,
          crm_quotation_recyclebin: renderCrmQuotationRecycleBin,
          crm_recyclebin: renderCrmRecycleBin,
          hr_employees: renderHrEmployees,
          hr_employee_view: renderEmpView,
          hr_attendance: renderLiveAttendance,
          hr_report: renderAttendanceReport,
          hr_holidays: renderHolidays,
          hr_payroll: renderPayroll,
          hr_leave_records: renderLeaveRecords,
          hr_payroll_slips: renderPayrollSlips,
          gl_companies: renderGlCompanies,
          gl_fx: renderGlFx,
          gl_coa: renderGlCoa,
          gl_je: renderGlJe,
          gl_ledger: renderGlLedger,
          gl_tb: renderGlTb,
          tax_calc: renderTaxCalc,
          gl_pl: renderGlPl,
          gl_bs: renderGlBs,
          gl_cons: renderGlCons,
          gl_taxes: renderGlTaxes,
          gl_refs: renderGlRefs,
          insp_report: () => engine().renderInspReport(),
          insp_list: () => engine().renderInspList(),
          insp_wo_view: renderWoView,
          insp_map: renderInspMap,
          inv_stock_report: renderStockReport,
          inv_stock_txn_report: renderStockTxnReport,
          dcr_list: renderDcrList,
          users: renderUsers,
          iso_admin: renderIsoAdmin,
        })[route] || renderDashboard
      )();
  }
  if (wait) waitForEngine();
  document.getElementById('crumb').textContent = crumb.toUpperCase();
  document.getElementById('title').textContent = title;
  pageHeroSet(crumb, title);
}
