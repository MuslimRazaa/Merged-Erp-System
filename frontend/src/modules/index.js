import * as coreStorage from './core/storage.js';
import * as coreFields from './core/fields.js';
import * as coreApproval from './core/approval.js';
import * as coreJobLocations from './core/jobLocations.js';
import * as coreModules from './core/modules.js';
import * as coreNavigation from './core/navigation.js';
import * as coreAuth from './core/auth.js';
import * as coreMasterData from './core/masterData.js';
import * as coreShell from './core/shell.js';
import * as adminUsers from './admin/users.js';
import * as hrAttendance from './hr/attendance.js';
import * as hrAttendanceReport from './hr/attendanceReport.js';
import * as hrHolidays from './hr/holidays.js';
import * as hrPayroll from './hr/payroll.js';
import * as hrPayrollSlips from './hr/payrollSlips.js';
import * as hrLeave from './hr/leave.js';
import * as hrOvertime from './hr/overtime.js';
import * as hrLeaveRecords from './hr/leaveRecords.js';
import * as hrEmployees from './hr/employees.js';
import * as hrBusinessCard from './hr/businessCard.js';
import * as hrEmployeeForm from './hr/employeeForm.js';
import * as hrEmployeeList from './hr/employeeList.js';
import * as hrEmployeeView from './hr/employeeView.js';
import * as hrEmployeeBulk from './hr/employeeBulk.js';
import * as crmCustomers from './crm/customers.js';
import * as complianceDocumentChange from './compliance/documentChange.js';
import * as crmCustomerList from './crm/customerList.js';
import * as crmCustomerImport from './crm/customerImport.js';
import * as crmRfqs from './crm/rfqs.js';
import * as crmQuotations from './crm/quotations.js';
import * as crmQuotationReport from './crm/quotationReport.js';
import * as crmQuotationRevisions from './crm/quotationRevisions.js';
import * as crmQuotationPdf from './crm/quotationPdf.js';
import * as crmServices from './crm/services.js';
import * as coreRecords from './core/records.js';
import * as coreSearchSelect from './core/searchSelect.js';
import * as coreModuleScreen from './core/moduleScreen.js';
import * as coreRecordEditor from './core/recordEditor.js';
import * as complianceRisks from './compliance/risks.js';
import * as complianceNcr from './compliance/ncr.js';
import * as coreRecordModals from './core/recordModals.js';
import * as coreAttachments from './core/attachments.js';
import * as salesQuotationLines from './sales/quotationLines.js';
import * as inspectionContracts from './inspection/contracts.js';
import * as inspectionWorkOrderLines from './inspection/workOrderLines.js';
import * as procurementPurchaseOrderLines from './procurement/purchaseOrderLines.js';
import * as inventoryStockLines from './inventory/stockLines.js';
import * as inventoryStockReport from './inventory/stockReport.js';
import * as inventoryStockTransactionReport from './inventory/stockTransactionReport.js';
import * as procurementGoodsReceipt from './procurement/goodsReceipt.js';
import * as procurementVendorBill from './procurement/vendorBill.js';
import * as inspectionWorkOrderPdf from './inspection/workOrderPdf.js';
import * as procurementPurchaseOrderPdf from './procurement/purchaseOrderPdf.js';
import * as pdfEngine from './pdf/engine.js';
import * as pdfCalibration from './pdf/calibration.js';
import * as coreExport from './core/export.js';
import * as accountingLedger from './accounting/ledger.js';
import * as accountingTaxes from './accounting/taxes.js';
import * as inspectionReportSchemas from './inspection/reportSchemas.js';
import * as inspectionReport from './inspection/report.js';
import * as inspectionTallySheet from './inspection/tallySheet.js';
import * as inspectionReportScreen from './inspection/reportScreen.js';
import * as inspectionMpiSheet from './inspection/mpiSheet.js';
import * as inspectionFormTemplates from './inspection/formTemplates.js';
import * as inspectionDropsPack from './inspection/dropsPack.js';
import * as inspectionEntryCard from './inspection/entryCard.js';
import * as inspectionSignatures from './inspection/signatures.js';
import * as inspectionFiledDocuments from './inspection/filedDocuments.js';
import * as inspectionPrintSheet from './inspection/printSheet.js';
import * as inspectionCriteria from './inspection/criteria.js';
import * as inspectionEquipmentPicker from './inspection/equipmentPicker.js';
import * as corePhotos from './core/photos.js';
import * as coreOutbox from './core/outbox.js';
import * as coreInstalledApp from './core/installedApp.js';
import * as inspectionSpecimens from './inspection/specimens.js';
import * as inspectionWorkOrderFill from './inspection/workOrderFill.js';
import * as inspectionAllocation from './inspection/allocation.js';
import * as inspectionSavedReports from './inspection/savedReports.js';
import * as homeDashboard from './home/dashboard.js';
import * as coreBackup from './core/backup.js';
import * as coreSync from './core/sync.js';
import * as inspectionViewWorkOrders from './inspection/viewWorkOrders.js';
import * as inspectionContractMap from './inspection/contractMap.js';
import * as coreRouter from './core/router.js';
import * as coreStartup from './core/startup.js';
import * as inspectionPrintData from './inspection/printData.js';

export const all=[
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
  inspectionContractMap,
  coreRouter,
  coreStartup,
  inspectionPrintData
];

/* In the order the old page ran them. */
export function setupAll(){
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
