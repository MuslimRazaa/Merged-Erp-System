/* Everything the inspection forms are made of (see engine.js). */
import { shareWithPage } from '../../ui/shareWithPage.js';
import * as inspectionWorkOrderPdf from './workOrderPdf.js';
import * as pdfCalibration from '../pdf/calibration.jsx';
import * as inspectionReportSchemas from './reportSchemas.jsx';
import * as inspectionReport from './report.jsx';
import * as inspectionTallySheet from './tallySheet.jsx';
import * as inspectionReportScreen from './reportScreen.jsx';
import * as inspectionMpiSheet from './mpiSheet.jsx';
import * as inspectionFormTemplates from './formTemplates.jsx';
import * as inspectionDropsPack from './dropsPack.js';
import * as inspectionEntryCard from './entryCard.jsx';
import * as inspectionSignatures from './signatures.jsx';
import * as inspectionFiledDocuments from './filedDocuments.jsx';
import * as inspectionPrintSheet from './printSheet.js';
import * as inspectionCriteria from './criteria.jsx';
import * as inspectionEquipmentPicker from './equipmentPicker.jsx';
import * as inspectionSpecimens from './specimens.js';
import * as inspectionWorkOrderFill from './workOrderFill.js';
import * as inspectionSavedReports from './savedReports.jsx';
import * as inspectionPrintData from './printData.js';
import * as inspectionRecordHeader from './recordHeader.jsx';

const all = [
  inspectionWorkOrderPdf,
  pdfCalibration,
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
  inspectionSpecimens,
  inspectionWorkOrderFill,
  inspectionSavedReports,
  inspectionPrintData,
  inspectionRecordHeader,
];

export const parts = Object.assign({}, ...all);

export async function start() {
  await inspectionPrintData.loadPrintData();
  shareWithPage(all);
  pdfCalibration.setup();
  inspectionReportSchemas.setup();
  inspectionEntryCard.setup();
  inspectionSignatures.setup();
  /* A reload starts a fresh report rather than reopening what was in the
     editor: a report filed yesterday sitting in the editor this morning is
     how one gets filed twice. */
  inspectionCriteria.irFormLeave();
  inspectionReport.irMigrateReportNos();
  inspectionPrintData.loadDrawings().catch(() => {}); // not waited for: only a PDF needs them
}
