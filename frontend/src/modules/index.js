import * as coreStorage from './core/storage.jsx';
import * as coreFields from './core/fields.jsx';
import * as coreApproval from './core/approval.jsx';
import * as coreJobLocations from './core/jobLocations.jsx';
import * as coreModules from './core/modules.jsx';
import * as coreNavigation from './core/navigation.js';
import * as coreAuth from './core/auth.js';
import * as coreMasterData from './core/masterData.jsx';
import * as coreShell from './core/shell.jsx';
import * as adminUsers from './admin/users.jsx';
import * as hrAttendance from './hr/attendance.jsx';
import * as hrAttendanceReport from './hr/attendanceReport.jsx';
import * as hrHolidays from './hr/holidays.jsx';
import * as hrPayroll from './hr/payroll.jsx';
import * as hrPayrollSlips from './hr/payrollSlips.jsx';
import * as hrLeave from './hr/leave.jsx';
import * as hrOvertime from './hr/overtime.jsx';
import * as hrLeaveRecords from './hr/leaveRecords.jsx';
import * as hrEmployees from './hr/employees.js';
import * as hrBusinessCard from './hr/businessCard.jsx';
import * as hrEmployeeForm from './hr/employeeForm.jsx';
import * as hrEmployeeList from './hr/employeeList.jsx';
import * as hrEmployeeView from './hr/employeeView.jsx';
import * as hrEmployeeBulk from './hr/employeeBulk.jsx';
import * as crmCustomers from './crm/customers.js';
import * as complianceDocumentChange from './compliance/documentChange.jsx';
import * as crmCustomerList from './crm/customerList.jsx';
import * as crmCustomerImport from './crm/customerImport.jsx';
import * as crmRfqs from './crm/rfqs.jsx';
import * as crmQuotations from './crm/quotations.jsx';
import * as crmQuotationReport from './crm/quotationReport.jsx';
import * as crmQuotationRevisions from './crm/quotationRevisions.jsx';
import * as crmQuotationPdf from './crm/quotationPdf.js';
import * as crmServices from './crm/services.jsx';
import * as coreRecords from './core/records.jsx';
import * as coreSearchSelect from './core/searchSelect.jsx';
import * as coreModuleScreen from './core/moduleScreen.jsx';
import * as coreRecordEditor from './core/recordEditor.jsx';
import * as complianceRisks from './compliance/risks.jsx';
import * as complianceNcr from './compliance/ncr.jsx';
import * as coreRecordModals from './core/recordModals.jsx';
import * as coreAttachments from './core/attachments.jsx';
import * as salesQuotationLines from './sales/quotationLines.jsx';
import * as inspectionContracts from './inspection/contracts.jsx';
import * as inspectionWorkOrderLines from './inspection/workOrderLines.jsx';
import * as procurementPurchaseOrderLines from './procurement/purchaseOrderLines.jsx';
import * as inventoryStockLines from './inventory/stockLines.js';
import * as inventoryStockReport from './inventory/stockReport.js';
import * as inventoryStockTransactionReport from './inventory/stockTransactionReport.jsx';
import * as procurementGoodsReceipt from './procurement/goodsReceipt.jsx';
import * as procurementVendorBill from './procurement/vendorBill.jsx';
import * as inspectionWorkOrderPdf from './inspection/workOrderPdf.js';
import * as procurementPurchaseOrderPdf from './procurement/purchaseOrderPdf.js';
import * as pdfEngine from './pdf/engine.js';
import * as pdfCalibration from './pdf/calibration.jsx';
import * as coreExport from './core/export.js';
import * as accountingLedger from './accounting/ledger.jsx';
import * as accountingTaxes from './accounting/taxes.jsx';
import * as inspectionReportSchemas from './inspection/reportSchemas.jsx';
import * as inspectionReport from './inspection/report.jsx';
import * as inspectionTallySheet from './inspection/tallySheet.jsx';
import * as inspectionReportScreen from './inspection/reportScreen.jsx';
import * as inspectionMpiSheet from './inspection/mpiSheet.jsx';
import * as inspectionFormTemplates from './inspection/formTemplates.jsx';
import * as inspectionDropsPack from './inspection/dropsPack.js';
import * as inspectionEntryCard from './inspection/entryCard.jsx';
import * as inspectionSignatures from './inspection/signatures.jsx';
import * as inspectionFiledDocuments from './inspection/filedDocuments.jsx';
import * as inspectionPrintSheet from './inspection/printSheet.js';
import * as inspectionCriteria from './inspection/criteria.jsx';
import * as inspectionEquipmentPicker from './inspection/equipmentPicker.jsx';
import * as corePhotos from './core/photos.js';
import * as coreOutbox from './core/outbox.js';
import * as coreInstalledApp from './core/installedApp.jsx';
import * as inspectionSpecimens from './inspection/specimens.js';
import * as inspectionWorkOrderFill from './inspection/workOrderFill.js';
import * as inspectionAllocation from './inspection/allocation.jsx';
import * as inspectionSavedReports from './inspection/savedReports.jsx';
import * as homeDashboard from './home/dashboard.js';
import * as coreBackup from './core/backup.js';
import * as coreSync from './core/sync.jsx';
import * as inspectionViewWorkOrders from './inspection/viewWorkOrders.jsx';
import * as coreRouter from './core/router.jsx';
import * as coreStartup from './core/startup.js';
import * as inspectionPrintData from './inspection/printData.js';

export const all = [
  coreStorage,
  coreFields,
  coreApproval,
  coreJobLocations,
  coreModules,
  coreNavigation,
  coreAuth,
  coreMasterData,
  coreShell,
  adminUsers,
  hrAttendance,
  hrAttendanceReport,
  hrHolidays,
  hrPayroll,
  hrPayrollSlips,
  hrLeave,
  hrOvertime,
  hrLeaveRecords,
  hrEmployees,
  hrBusinessCard,
  hrEmployeeForm,
  hrEmployeeList,
  hrEmployeeView,
  hrEmployeeBulk,
  crmCustomers,
  complianceDocumentChange,
  crmCustomerList,
  crmCustomerImport,
  crmRfqs,
  crmQuotations,
  crmQuotationReport,
  crmQuotationRevisions,
  crmQuotationPdf,
  crmServices,
  coreRecords,
  coreSearchSelect,
  coreModuleScreen,
  coreRecordEditor,
  complianceRisks,
  complianceNcr,
  coreRecordModals,
  coreAttachments,
  salesQuotationLines,
  inspectionContracts,
  inspectionWorkOrderLines,
  procurementPurchaseOrderLines,
  inventoryStockLines,
  inventoryStockReport,
  inventoryStockTransactionReport,
  procurementGoodsReceipt,
  procurementVendorBill,
  inspectionWorkOrderPdf,
  procurementPurchaseOrderPdf,
  pdfEngine,
  pdfCalibration,
  coreExport,
  accountingLedger,
  accountingTaxes,
  inspectionReportSchemas,
  inspectionReport,
  inspectionTallySheet,
  inspectionReportScreen,
  inspectionMpiSheet,
  inspectionFormTemplates,
  inspectionDropsPack,
  inspectionEntryCard,
  inspectionSignatures,
  inspectionFiledDocuments,
  inspectionPrintSheet,
  inspectionCriteria,
  inspectionEquipmentPicker,
  corePhotos,
  coreOutbox,
  coreInstalledApp,
  inspectionSpecimens,
  inspectionWorkOrderFill,
  inspectionAllocation,
  inspectionSavedReports,
  homeDashboard,
  coreBackup,
  coreSync,
  inspectionViewWorkOrders,
  coreRouter,
  coreStartup,
  inspectionPrintData,
];

/* In the order the old page ran them. */
export function setupAll() {
  coreStorage.setup();
  coreModules.setup();
  coreNavigation.setup();
  coreAuth.setup();
  coreShell.setup();
  adminUsers.setup();
  hrOvertime.setup();
  hrLeaveRecords.setup();
  hrEmployees.setup();
  hrBusinessCard.setup();
  coreSearchSelect.setup();
  coreRecordEditor.setup();
  salesQuotationLines.setup();
  procurementPurchaseOrderLines.setup();
  inventoryStockLines.setup();
  inventoryStockTransactionReport.setup();
  procurementGoodsReceipt.setup();
  pdfCalibration.setup();
  inspectionReportSchemas.setup();
  inspectionEntryCard.setup();
  inspectionSignatures.setup();
  coreSync.setup();
  coreStartup.setup();
}
