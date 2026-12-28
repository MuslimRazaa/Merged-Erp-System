import { SESSION } from '../core/auth.js';
import { CAL_TYPES, CAL_TYPE_LIST } from '../pdf/calibration.jsx';
import { irInspName } from './report.jsx';

/* ================================================================
   INSPECTION REPORTING — detailed reports with dimensional schemas
   ================================================================ */
export const ID_COLS = [
  { k: 'serial', l: 'Serial / ID' },
  { k: 'desc', l: 'Description' },
  { k: 'conn', l: 'Connection' },
];
export const SCHEMAS = {
  'NDT — MPI': {
    hint: 'Magnetic particle inspection findings per ASTM E709 / DS-1\u00AE.',
    groups: [
      {
        g: 'MPI',
        cols: [
          { k: 'ndt_area', l: 'Area inspected' },
          { k: 'ndt_tech', l: 'Technique' },
          { k: 'ndt_ind', l: 'Indication / finding' },
          { k: 'ndt_loc', l: 'Location' },
        ],
      },
    ],
  },
  'NDT — UT': {
    hint: 'Ultrasonic wall thickness survey per ASTM E797.',
    groups: [
      {
        g: 'UT READINGS',
        cols: [
          { k: 'ut_nom', l: 'Nominal wall' },
          { k: 'ut_min', l: 'Min reading' },
          { k: 'ut_max', l: 'Max reading' },
          { k: 'ut_avg', l: 'Avg' },
          { k: 'ut_rw', l: 'Rem. wall %' },
          { k: 'ut_loc', l: 'Location' },
        ],
      },
    ],
  },
  'NDT — EMI': {
    hint: 'Electromagnetic inspection results, one row per joint.',
    groups: [
      {
        g: 'EMI',
        cols: [
          { k: 'emi_wl', l: 'Wall loss %' },
          { k: 'emi_def', l: 'Defect type' },
          { k: 'emi_loc', l: 'Location' },
          { k: 'emi_class', l: 'Class' },
        ],
      },
    ],
  },
  'Rig Inspection (API 4G)': {
    hint: 'Rig / mast structure inspection per API RP 4G.',
    groups: [
      {
        g: 'COMPONENT',
        cols: [
          { k: 'rig_comp', l: 'Component' },
          { k: 'rig_cat', l: 'Category (I-IV)' },
          { k: 'rig_cond', l: 'Condition' },
          { k: 'rig_find', l: 'Finding' },
        ],
      },
    ],
  },
  'Lifting Gear Survey': {
    hint: 'Lifting equipment survey per LOLER / API RP 8B.',
    groups: [
      {
        g: 'LIFTING GEAR',
        cols: [
          { k: 'lg_swl', l: 'SWL / WLL' },
          { k: 'lg_proof', l: 'Proof load cert' },
          { k: 'lg_cond', l: 'Condition' },
          { k: 'lg_nextdue', l: 'Next due' },
        ],
      },
    ],
  },
  'Calibration Report': {
    hint: 'Calibration results per ISO/IEC 17025, one row per parameter / point.',
    groups: [
      {
        g: 'CALIBRATION',
        cols: [
          { k: 'cal_param', l: 'Parameter' },
          { k: 'cal_nom', l: 'Nominal' },
          { k: 'cal_found', l: 'As found' },
          { k: 'cal_left', l: 'As left' },
          { k: 'cal_tol', l: 'Tolerance' },
          { k: 'cal_unc', l: 'Uncertainty' },
        ],
      },
    ],
  },
  'Calibration — Pressure Gauge': {
    hint: 'Pressure gauge calibration per ASME B40.100 — one row per test point, rising & falling readings.',
    groups: [
      {
        g: 'TEST POINT',
        cols: [
          { k: 'cal_pct', l: '% of span' },
          { k: 'cal_applied', l: 'Applied pressure' },
          { k: 'cal_up', l: 'Reading (rising)' },
          { k: 'cal_dn', l: 'Reading (falling)' },
        ],
      },
      {
        g: 'EVALUATION',
        cols: [
          { k: 'cal_err', l: 'Error' },
          { k: 'cal_hyst', l: 'Hysteresis' },
          { k: 'cal_tol', l: 'Tolerance (±% FS)' },
          { k: 'cal_unc', l: 'Uncertainty' },
        ],
      },
    ],
  },
  'Calibration — Torque Equipment': {
    hint: 'Torque wrench / gauge calibration per ISO 6789 — one row per set point with three repeat readings.',
    groups: [
      {
        g: 'SET POINT',
        cols: [
          { k: 'cal_nom', l: 'Nominal torque' },
          { k: 'cal_r1', l: 'Reading 1' },
          { k: 'cal_r2', l: 'Reading 2' },
          { k: 'cal_r3', l: 'Reading 3' },
          { k: 'cal_mean', l: 'Mean' },
        ],
      },
      {
        g: 'EVALUATION',
        cols: [
          { k: 'cal_dev', l: 'Deviation %' },
          { k: 'cal_tol', l: 'Tolerance (±%)' },
          { k: 'cal_unc', l: 'Uncertainty' },
        ],
      },
    ],
  },
  'Calibration — Dimensional Instruments': {
    hint: 'Caliper / micrometer / dial gauge calibration against reference gauge blocks per ISO/IEC 17025 — one row per check point.',
    groups: [
      {
        g: 'CHECK POINT',
        cols: [
          { k: 'cal_ref', l: 'Reference value' },
          { k: 'cal_found', l: 'As found' },
          { k: 'cal_left', l: 'As left' },
        ],
      },
      {
        g: 'EVALUATION',
        cols: [
          { k: 'cal_err', l: 'Error' },
          { k: 'cal_tol', l: 'Permissible error' },
          { k: 'cal_unc', l: 'Uncertainty' },
        ],
      },
    ],
  },
  'Calibration — Load / Tension Equipment': {
    hint: 'Load cell / line-pull / weight indicator calibration per ASTM E4 — one row per applied load step.',
    groups: [
      {
        g: 'LOAD STEP',
        cols: [
          { k: 'cal_applied', l: 'Applied load' },
          { k: 'cal_ind', l: 'Indicated reading' },
          { k: 'cal_err', l: 'Error %' },
        ],
      },
      {
        g: 'EVALUATION',
        cols: [
          { k: 'cal_tol', l: 'Tolerance (±%)' },
          { k: 'cal_unc', l: 'Uncertainty' },
          { k: 'cal_class', l: 'Class / grade' },
        ],
      },
    ],
  },
  'Specialty Tools': {
    hint: 'Specialty / fishing tool dimensional record. Actuals in inches.',
    groups: [
      {
        g: 'DIMENSIONS',
        cols: [
          { k: 'dim_od', l: 'OD' },
          { k: 'dim_id', l: 'ID' },
          { k: 'dim_fn', l: 'Fishneck OD' },
          { k: 'dim_fnlen', l: 'Fishneck length' },
          { k: 'dim_len', l: 'Overall length' },
        ],
      },
      {
        g: 'CONNECTIONS',
        cols: [
          { k: 'dim_topconn', l: 'Top conn.' },
          { k: 'dim_btmconn', l: 'Bottom conn.' },
        ],
      },
    ],
  },
};
/* ==== Master.xlsx report formats (78 formats, auto-extracted) ==== */
export const MASTER_SCHEMAS = {
  'Drill Collar Inspection (FM-IR-06, DS-1 / RP 7G-2)': {
    hint: 'Per Premier form FM-IR-06 — Drill Collar Inspection Report per API RP 7G-2 & DS-1 (Master.xlsx).',
    groups: [
      {
        g: 'PIN',
        cols: [
          { k: 'x_pin_conn', l: 'Pin conn.' },
          { k: 'dim_pin_od', l: 'Pin OD' },
          { k: 'dim_pin_id', l: 'Pin ID' },
          { k: 'dim_pin_tong_space', l: 'Pin tong space' },
          { k: 'dim_pin_bevel_dia', l: 'Pin bevel dia' },
          { k: 'dim_srg_dia', l: 'SRG dia' },
          { k: 'dim_srg_width', l: 'SRG width' },
        ],
      },
      {
        g: 'BOX',
        cols: [
          { k: 'x_box_conn', l: 'Box conn.' },
          { k: 'dim_box_od', l: 'Box OD' },
          { k: 'dim_box_tong_space', l: 'Box tong space' },
          { k: 'dim_box_bevel_dia', l: 'Box bevel dia' },
          { k: 'dim_c_bore_dia', l: 'C.Bore dia' },
          { k: 'dim_c_bore_depth', l: 'C.Bore depth' },
          { k: 'x_b_b', l: 'B.B' },
        ],
      },
      {
        g: 'FEATURES',
        cols: [
          { k: 'x_elevator_groove_recess', l: 'Elevator groove recess' },
          { k: 'x_slip_groove_recess', l: 'Slip groove recess' },
        ],
      },
      {
        g: 'CONDITION',
        cols: [
          { k: 'x_pin_condition', l: 'Pin condition' },
          { k: 'x_box_condition', l: 'Box condition' },
          { k: 'x_blacklight_pin', l: 'Blacklight pin' },
          { k: 'x_blacklight_box', l: 'Blacklight box' },
        ],
      },
    ],
  },
  'Non-Magnetic Drilling Tools Inspection (FM-IR-70)': {
    hint: 'Per Premier form FM-IR-70 — Non-Magnetic Drilling Tools Inspection Report per API RP 7G-2 & DS-1 (Master.xlsx).',
    groups: [
      {
        g: 'PIN',
        cols: [
          { k: 'x_pin_conn', l: 'Pin conn.' },
          { k: 'dim_pin_od', l: 'Pin OD' },
          { k: 'dim_pin_id', l: 'Pin ID' },
          { k: 'dim_pin_tong_space', l: 'Pin tong space' },
          { k: 'dim_pin_bevel_dia', l: 'Pin bevel dia' },
          { k: 'dim_srg_dia', l: 'SRG dia' },
          { k: 'dim_srg_width', l: 'SRG width' },
        ],
      },
      {
        g: 'BOX',
        cols: [
          { k: 'x_box_conn', l: 'Box conn.' },
          { k: 'dim_box_od', l: 'Box OD' },
          { k: 'dim_box_tong_space', l: 'Box tong space' },
          { k: 'dim_box_bevel_dia', l: 'Box bevel dia' },
          { k: 'dim_c_bore_dia', l: 'C.Bore dia' },
          { k: 'dim_c_bore_depth', l: 'C.Bore depth' },
          { k: 'x_b_b', l: 'B.B' },
        ],
      },
      {
        g: 'MATERIAL',
        cols: [
          { k: 'x_hardness_hb', l: 'Hardness (HB)' },
          { k: 'x_pmi_material', l: 'PMI / material' },
          { k: 'x_corrosion_check', l: 'Corrosion check' },
        ],
      },
      {
        g: 'CONDITION',
        cols: [
          { k: 'x_pin_condition', l: 'Pin condition' },
          { k: 'x_box_condition', l: 'Box condition' },
        ],
      },
    ],
  },
  'Drill Pipe / PTISCOPE Tally Inspection (FM-IR-7)': {
    hint: 'Per Premier form FM-IR-07 — Drill Pipe / PTISCOPE Tally Inspection Report per DS-1 & API RP 7G-2. Columns match the certified FM-IR-07 template exactly.',
    groups: [
      {
        g: 'PIN DIMENSION (INCHES)',
        cols: [
          { k: 'dim_pin_od', l: 'Pin OD' },
          { k: 'dim_pin_id', l: 'Pin ID' },
          { k: 'dim_pin_necklth', l: 'Pin neck lth' },
          { k: 'dim_pin_shoulwidth', l: 'Pin shoul width' },
          { k: 'dim_pin_bevel', l: 'Bevel dia (pin)' },
          { k: 'dim_pin_tongspace', l: 'Pin tong space' },
        ],
      },
      {
        g: 'BOX DIMENSION (INCHES)',
        cols: [
          { k: 'dim_box_od', l: 'Box OD' },
          { k: 'dim_box_shoulwidth', l: 'Box shoul width' },
          { k: 'dim_box_bevel', l: 'Bevel dia (box)' },
          { k: 'dim_box_cboredia', l: 'Box C.Bore dia' },
          { k: 'dim_box_cborewidth', l: 'Box C.Bore width' },
          { k: 'dim_box_tongspace', l: 'Box tong space' },
        ],
      },
      {
        g: 'MPI / HEAT CHECKING OF SLIP/UPSET',
        cols: [
          { k: 'x_mpi_pin', l: 'Pin tool joint' },
          { k: 'x_mpi_box', l: 'Box tool joint' },
        ],
      },
      {
        g: 'UT SLIP/UPSET',
        cols: [
          { k: 'x_ut_pin', l: 'Pin tool joint' },
          { k: 'x_ut_box', l: 'Box tool joint' },
        ],
      },
      {
        g: 'VISUAL CONNECTION INSPECTION',
        cols: [
          { k: 'x_visual_pin', l: 'Pin tool joint' },
          { k: 'x_visual_box', l: 'Box tool joint' },
        ],
      },
      {
        g: 'BLACK LIGHT CONNECTION INSPECTION',
        cols: [
          { k: 'x_bl_pin', l: 'Pin tool joint' },
          { k: 'x_bl_box', l: 'Box tool joint' },
        ],
      },
      {
        g: 'VISUAL TUBE INTERNAL/EXTERNAL CONDITION',
        cols: [
          { k: 'x_ipc', l: 'Internal plastic coating' },
          { k: 'x_pt_int_clean', l: 'P/T internal cleaning' },
          { k: 'x_pt_ext_clean', l: 'P/T external cleaning' },
          { k: 'x_body_cond', l: 'Body condition' },
        ],
      },
      {
        g: 'GAUGE / WALL / SCOPE',
        cols: [
          { k: 'dim_od_gage', l: 'OD gage' },
          { k: 'dim_avg_wall', l: 'Avg pipe wall thic.' },
          { k: 'x_ptiscope_emi', l: 'PTI scope / EMI' },
        ],
      },
    ],
  },
  'Heavy-Weight Drill Pipe Inspection (FM-IR-11)': {
    hint: 'Per Premier form FM-IR-11 — Heavy-Weight Drill Pipe Inspection Report per DS-1 & API RP 7G-2, with pictures (Master.xlsx).',
    groups: [
      {
        g: 'TUBE',
        cols: [
          { k: 'dim_tube_od', l: 'Tube OD' },
          { k: 'dim_tube_id', l: 'Tube ID' },
          { k: 'dim_wall_min', l: 'Wall (min)' },
          { k: 'dim_center_upset_od', l: 'Center upset OD' },
          { k: 'dim_tally_length', l: 'Tally length' },
        ],
      },
      {
        g: 'PIN',
        cols: [
          { k: 'x_pin_conn', l: 'Pin conn.' },
          { k: 'dim_pin_od', l: 'Pin OD' },
          { k: 'dim_pin_id', l: 'Pin ID' },
          { k: 'dim_pin_tong_space', l: 'Pin tong space' },
          { k: 'dim_pin_bevel_dia', l: 'Pin bevel dia' },
          { k: 'dim_pin_srg_width', l: 'Pin SRG width' },
        ],
      },
      {
        g: 'BOX',
        cols: [
          { k: 'x_box_conn', l: 'Box conn.' },
          { k: 'dim_box_od', l: 'Box OD' },
          { k: 'dim_box_tong_space', l: 'Box tong space' },
          { k: 'dim_box_bevel_dia', l: 'Box bevel dia' },
          { k: 'dim_box_srg_width', l: 'Box SRG width' },
        ],
      },
      {
        g: 'NDT / CONDITION',
        cols: [
          { k: 'x_visual_conn', l: 'Visual conn.' },
          { k: 'x_blacklight_conn', l: 'Blacklight conn.' },
          { k: 'dim_mpi_body', l: 'MPI body' },
          { k: 'x_hardband_condition', l: 'Hardband condition' },
        ],
      },
    ],
  },
  'Tubing / PTI Scope (EMI) Tally Inspection (FM-IR-19)': {
    hint: 'Per Premier form FM-IR-19 — Tubing / PTI Scope (EMI) Tally Inspection Report (Master.xlsx).',
    groups: [
      {
        g: 'TALLY',
        cols: [
          { k: 'dim_tally_length', l: 'Tally length' },
          { k: 'dim_od', l: 'OD' },
          { k: 'x_weight_ft', l: 'Weight/ft' },
          { k: 'x_grade', l: 'Grade' },
        ],
      },
      {
        g: 'EMI / NDT',
        cols: [
          { k: 'dim_emi_wall_loss', l: 'EMI wall loss %' },
          { k: 'x_defect_type', l: 'Defect type' },
          { k: 'x_defect_location', l: 'Defect location' },
          { k: 'x_drift', l: 'Drift' },
          { k: 'x_thread_condition_pin', l: 'Thread condition (pin)' },
          { k: 'x_thread_condition_box', l: 'Thread condition (box)' },
          { k: 'x_coupling_condition', l: 'Coupling condition' },
        ],
      },
      { g: 'CLASS', cols: [{ k: 'x_final_class', l: 'Final class' }] },
    ],
  },
  'Casing / Tubing Inspection Summary': {
    hint: 'Casing / Tubing Inspection Summary per Master.xlsx format.',
    groups: [
      {
        g: 'SUMMARY',
        cols: [
          { k: 'x_size_weight_grade', l: 'Size / weight / grade' },
          { k: 'x_qty_inspected', l: 'Qty inspected' },
          { k: 'x_accepted', l: 'Accepted' },
          { k: 'x_rejected', l: 'Rejected' },
          { k: 'x_repairable', l: 'Repairable' },
          { k: 'x_reject_reasons', l: 'Reject reasons' },
          { k: 'x_disposition', l: 'Disposition' },
        ],
      },
    ],
  },
  'Casing / Tubing Inspection Tally Report': {
    hint: 'Casing / Tubing Inspection Tally Report per Master.xlsx format.',
    groups: [
      {
        g: 'TALLY',
        cols: [
          { k: 'dim_tally_length', l: 'Tally length' },
          { k: 'dim_od', l: 'OD' },
          { k: 'dim_wall_min', l: 'Wall (min)' },
          { k: 'x_drift', l: 'Drift' },
          { k: 'dim_visual_body', l: 'Visual body' },
          { k: 'x_thread_condition_pin', l: 'Thread condition (pin)' },
          { k: 'x_thread_condition_box', l: 'Thread condition (box)' },
          { k: 'dim_coupling_od', l: 'Coupling OD' },
          { k: 'x_class_result', l: 'Class / result' },
        ],
      },
    ],
  },
  'Drilling Tools Crossover PIN × PIN (FM-IR-16)': {
    hint: 'Per Premier crossover format FM-IR-16 — one row per crossover sub; dimensions in inches (Master.xlsx).',
    groups: [
      {
        g: 'PIN END 1',
        cols: [
          { k: 'x_pin_conn', l: 'Pin conn.' },
          { k: 'dim_pin_od', l: 'Pin OD' },
          { k: 'dim_pin_id', l: 'Pin ID' },
          { k: 'dim_pin_tong_space', l: 'Pin Tong space' },
          { k: 'dim_pin_bevel_dia', l: 'Pin Bevel dia' },
          { k: 'dim_pin_srg_dia', l: 'Pin SRG dia' },
          { k: 'dim_pin_srg_width', l: 'Pin SRG width' },
        ],
      },
      {
        g: 'PIN END 2',
        cols: [
          { k: 'x_pin_2_conn', l: 'Pin 2 conn.' },
          { k: 'dim_pin_2_od', l: 'Pin 2 OD' },
          { k: 'dim_pin_2_id', l: 'Pin 2 ID' },
          { k: 'dim_pin_2_tong_space', l: 'Pin 2 Tong space' },
          { k: 'dim_pin_2_bevel_dia', l: 'Pin 2 Bevel dia' },
          { k: 'dim_pin_2_srg_dia', l: 'Pin 2 SRG dia' },
          { k: 'dim_pin_2_srg_width', l: 'Pin 2 SRG width' },
        ],
      },
      {
        g: 'GENERAL',
        cols: [
          { k: 'dim_tally_length', l: 'Tally length' },
          { k: 'x_vti', l: 'VTI' },
          { k: 'x_mpi_connection', l: 'MPI connection' },
        ],
      },
    ],
  },
  'Drilling Tools Crossover BOX × BOX (FM-IR-17)': {
    hint: 'Per Premier crossover format FM-IR-17 — one row per crossover sub; dimensions in inches (Master.xlsx).',
    groups: [
      {
        g: 'BOX END 1',
        cols: [
          { k: 'x_box_conn', l: 'Box conn.' },
          { k: 'dim_box_od', l: 'Box OD' },
          { k: 'dim_box_tong_space', l: 'Box Tong space' },
          { k: 'dim_box_bevel_dia', l: 'Box Bevel dia' },
          { k: 'dim_box_c_bore_dia', l: 'Box C.Bore dia' },
          { k: 'dim_box_c_bore_depth', l: 'Box C.Bore depth' },
          { k: 'x_box_b_b', l: 'Box B.B' },
        ],
      },
      {
        g: 'BOX END 2',
        cols: [
          { k: 'x_box_2_conn', l: 'Box 2 conn.' },
          { k: 'dim_box_2_od', l: 'Box 2 OD' },
          { k: 'dim_box_2_tong_space', l: 'Box 2 Tong space' },
          { k: 'dim_box_2_bevel_dia', l: 'Box 2 Bevel dia' },
          { k: 'dim_box_2_c_bore_dia', l: 'Box 2 C.Bore dia' },
          { k: 'dim_box_2_c_bore_depth', l: 'Box 2 C.Bore depth' },
          { k: 'x_box_2_b_b', l: 'Box 2 B.B' },
        ],
      },
      {
        g: 'GENERAL',
        cols: [
          { k: 'dim_tally_length', l: 'Tally length' },
          { k: 'x_vti', l: 'VTI' },
          { k: 'x_mpi_connection', l: 'MPI connection' },
        ],
      },
    ],
  },
  'Drilling Tools Crossover PIN × BOX (FM-IR-60)': {
    hint: 'Per Premier crossover format FM-IR-60 — one row per crossover sub; dimensions in inches (Master.xlsx).',
    groups: [
      {
        g: 'PIN END',
        cols: [
          { k: 'x_pin_conn', l: 'Pin conn.' },
          { k: 'dim_pin_od', l: 'Pin OD' },
          { k: 'dim_pin_id', l: 'Pin ID' },
          { k: 'dim_pin_tong_space', l: 'Pin Tong space' },
          { k: 'dim_pin_bevel_dia', l: 'Pin Bevel dia' },
          { k: 'dim_pin_srg_dia', l: 'Pin SRG dia' },
          { k: 'dim_pin_srg_width', l: 'Pin SRG width' },
        ],
      },
      {
        g: 'BOX END',
        cols: [
          { k: 'x_box_conn', l: 'Box conn.' },
          { k: 'dim_box_od', l: 'Box OD' },
          { k: 'dim_box_tong_space', l: 'Box Tong space' },
          { k: 'dim_box_bevel_dia', l: 'Box Bevel dia' },
          { k: 'dim_box_c_bore_dia', l: 'Box C.Bore dia' },
          { k: 'dim_box_c_bore_depth', l: 'Box C.Bore depth' },
          { k: 'x_box_b_b', l: 'Box B.B' },
        ],
      },
      {
        g: 'GENERAL',
        cols: [
          { k: 'dim_tally_length', l: 'Tally length' },
          { k: 'x_vti', l: 'VTI' },
          { k: 'x_mpi_connection', l: 'MPI connection' },
        ],
      },
    ],
  },
  'Overshot Series 70 Inspection (FM-IR-21)': {
    hint: 'Per Premier form FM-IR-21 — Overshot Series 70 Inspection (FM-IR-21) (Master.xlsx). One row per tool; record actuals against tolerance.',
    groups: [
      {
        g: 'BOX CONNECTION',
        cols: [
          { k: 'dim_f_box_od', l: 'F - BOX OD' },
          { k: 'dim_g_box_bevel_dia', l: 'G - BOX bevel dia' },
          { k: 'dim_h_box_counterbore_qc_dia', l: 'H -BOX Counterbore (QC) dia' },
          { k: 'dim_i_box_counterbore_qc_depth', l: 'I - BOX Counterbore (QC) depth' },
          { k: 'dim_j1_boreback_cylinder_dia', l: 'J1 - Boreback Cylinder dia' },
          { k: 'dim_j2_boreback_cylinder_lengt', l: 'J2 - Boreback Cylinder Length' },
        ],
      },
      {
        g: 'BODY DIMENSIONS',
        cols: [
          { k: 'dim_a_fishing_neck_od', l: 'A - Fishing Neck OD' },
          { k: 'dim_b_top_sub_id', l: 'B - Top Sub ID' },
          { k: 'dim_c_body_od', l: 'C - Body OD' },
          { k: 'dim_d_fishing_neck_length', l: 'D - Fishing neck length' },
          { k: 'dim_e_top_sub_length', l: 'E - Top Sub Length' },
          { k: 'dim_f_overall_length', l: 'F - Overall Length' },
        ],
      },
    ],
  },
  'Cutter Outside (External) Mechanical Inspection (FM-IR-22)': {
    hint: 'Per Premier form FM-IR-22 — Cutter Outside (External) Mechanical Inspection (FM-IR-22) (Master.xlsx). One row per tool; record actuals against tolerance.',
    groups: [
      {
        g: 'BOX CONNECTION',
        cols: [
          { k: 'dim_f_box_od', l: 'F - BOX OD' },
          { k: 'dim_g_box_bevel_dia', l: 'G - BOX bevel dia.' },
          { k: 'dim_h_box_counterbore_qc_dia', l: 'H -BOX Counterbore (QC) dia.' },
          { k: 'dim_i_box_counterbore_qc_depth', l: 'I - BOX Counterbore (QC) depth.' },
          { k: 'dim_j1_boreback_cylinder_dia', l: 'J1 - Boreback Cylinder dia.' },
          { k: 'dim_j2_boreback_cylinder_lengt', l: 'J2 - Boreback Cylinder Length' },
        ],
      },
      {
        g: 'BODY DIMENSIONS',
        cols: [
          { k: 'dim_l_tong_space', l: 'L - Tong space' },
          { k: 'dim_m_make_up_length', l: 'M - Make up length' },
          { k: 'dim_n_body_od', l: 'N - Body OD' },
          { k: 'dim_o_body_id', l: 'O - Body ID' },
        ],
      },
    ],
  },
  'Overshot Series 150 Inspection (FM-IR-23)': {
    hint: 'Per Premier form FM-IR-23 — Overshot Series 150 Inspection (FM-IR-23) (Master.xlsx). One row per tool; record actuals against tolerance.',
    groups: [
      {
        g: 'PIN CONNECTION',
        cols: [
          { k: 'dim_a_pin_od', l: 'A - PIN OD' },
          { k: 'dim_b_pin_id', l: 'B - PIN ID' },
          { k: 'dim_c1_pin_relief_groove_srg_d', l: 'C1 - PIN Relief Groove (SRG) dia.' },
          { k: 'dim_c2_pin_relief_srg_width', l: 'C2 - PIN Relief (SRG) Width' },
          { k: 'dim_d_pin_bevel_dia', l: 'D - PIN bevel dia.' },
          { k: 'dim_e_pin_length', l: 'E - PIN Length' },
        ],
      },
      {
        g: 'BOX CONNECTION',
        cols: [
          { k: 'dim_f_box_od', l: 'F - BOX OD' },
          { k: 'dim_g_box_bevel_dia', l: 'G - BOX bevel dia.' },
          { k: 'dim_h_box_counterbore_qc_dia', l: 'H -BOX Counterbore (QC) dia.' },
          { k: 'dim_i_box_counterbore_qc_depth', l: 'I - BOX Counterbore (QC) depth.' },
          { k: 'dim_j1_boreback_cylinder_dia', l: 'J1 - Boreback Cylinder dia.' },
          { k: 'dim_j2_boreback_cylinder_lengt', l: 'J2 - Boreback Cylinder Length' },
        ],
      },
      {
        g: 'BODY DIMENSIONS',
        cols: [
          { k: 'dim_k_fishing_neck_length', l: 'K - Fishing neck length' },
          { k: 'dim_m_make_up_length', l: 'M - Make up length' },
          { k: 'dim_n_body_od', l: 'N - Body OD' },
          { k: 'dim_o_top_sub_id', l: 'O - Top Sub ID' },
          { k: 'dim_p_os_guide_id', l: 'P - OS Guide ID' },
          { k: 'dim_q_top_sub_length', l: 'Q - Top Sub length' },
          { k: 'dim_r_bowl_length', l: 'R - Bowl length' },
          { k: 'dim_s_guide_lendth', l: 'S - Guide lendth' },
        ],
      },
    ],
  },
  'Junk Basket Boot / Welded Sleeve Style Inspection (FM-IR-24)': {
    hint: 'Per Premier form FM-IR-24 — Junk Basket Boot / Welded Sleeve Style Inspection (FM-IR-24) (Master.xlsx). One row per tool; record actuals against tolerance.',
    groups: [
      {
        g: 'PIN CONNECTION',
        cols: [
          { k: 'dim_a_pin_od', l: 'A - PIN OD' },
          { k: 'dim_b_pin_id', l: 'B - PIN ID' },
          { k: 'dim_c1_pin_relief_groove_srg_d', l: 'C1 - PIN Relief Groove (SRG) dia' },
          { k: 'dim_c2_pin_relief_srg_width', l: 'C2 - PIN Relief (SRG) Width' },
          { k: 'dim_d_pin_bevel_dia', l: 'D - PIN bevel dia.' },
          { k: 'dim_e_pin_length', l: 'E - PIN Length' },
        ],
      },
      {
        g: 'BOX CONNECTION',
        cols: [
          { k: 'dim_f_box_od', l: 'F - BOX OD' },
          { k: 'dim_g_box_bevel_dia', l: 'G - BOX bevel dia' },
          { k: 'dim_h_box_counterbore_qc_dia', l: 'H -BOX Counterbore (QC) dia' },
          { k: 'dim_i_box_counterbore_qc_depth', l: 'I - BOX Counterbore (QC) depth.' },
          { k: 'dim_j1_boreback_cylinder_dia', l: 'J1 - Boreback Cylinder dia.' },
          { k: 'dim_j2_boreback_cylinder_lengt', l: 'J2 - Boreback Cylinder Length' },
        ],
      },
      {
        g: 'BODY DIMENSIONS',
        cols: [
          { k: 'dim_k_fishing_neck_length', l: 'K - Fishing neck length' },
          { k: 'dim_l_tong_space', l: 'L - Tong space' },
          { k: 'dim_m_make_up_length', l: 'M - Make up length' },
          { k: 'dim_n_body_od', l: 'N - Body OD' },
        ],
      },
    ],
  },
  'Reverse Circulation Junk Basket (RCJB) Inspection (FM-IR-25)': {
    hint: 'Per Premier form FM-IR-25 — Reverse Circulation Junk Basket (RCJB) Inspection (FM-IR-25) (Master.xlsx). One row per tool; record actuals against tolerance.',
    groups: [
      {
        g: 'PIN CONNECTION',
        cols: [
          { k: 'dim_a_pin_od', l: 'A - PIN OD' },
          { k: 'dim_b_pin_id', l: 'B - PIN ID' },
          { k: 'dim_c1_pin_relief_groove_srg_d', l: 'C1 - PIN Relief Groove (SRG) dia' },
          { k: 'dim_c2_pin_relief_srg_width', l: 'C2 - PIN Relief (SRG) Width' },
          { k: 'dim_d_pin_bevel_dia', l: 'D - PIN bevel dia.' },
          { k: 'dim_e_pin_length', l: 'E - PIN Length' },
        ],
      },
      {
        g: 'BOX CONNECTION',
        cols: [
          { k: 'dim_f_box_od', l: 'F - BOX OD' },
          { k: 'dim_g_box_bevel_dia', l: 'G - BOX bevel dia.' },
          { k: 'dim_h_box_counterbore_qc_dia', l: 'H -BOX Counterbore (QC) dia.' },
          { k: 'dim_i_box_counterbore_qc_depth', l: 'I - BOX Counterbore (QC) depth' },
          { k: 'dim_j1_boreback_cylinder_dia', l: 'J1 - Boreback Cylinder dia' },
          { k: 'dim_j2_boreback_cylinder_lengt', l: 'J2 - Boreback Cylinder Length' },
        ],
      },
      {
        g: 'BODY DIMENSIONS',
        cols: [
          { k: 'dim_k_fishing_neck_length', l: 'K - Fishing neck length' },
          { k: 'dim_l_tong_space', l: 'L - Tong space' },
          { k: 'dim_m_make_up_length', l: 'M - Make up length' },
          { k: 'dim_n_body_od', l: 'N - Body OD' },
          { k: 'dim_o_body_id', l: 'O - Body ID' },
          { k: 'dim_p_top_sub_od', l: 'P - Top Sub OD' },
          { k: 'dim_q_milling_od', l: 'Q - Milling OD' },
        ],
      },
    ],
  },
  'Magnet Fishing Inspection (FM-IR-26)': {
    hint: 'Per Premier form FM-IR-26 — Magnet Fishing Inspection (FM-IR-26) (Master.xlsx). One row per tool; record actuals against tolerance.',
    groups: [
      {
        g: 'PIN CONNECTION',
        cols: [
          { k: 'dim_a_pin_od', l: 'A - PIN OD' },
          { k: 'dim_b_pin_id', l: 'B - PIN ID' },
          { k: 'dim_c1_pin_relief_groove_srg_d', l: 'C1 - PIN Relief Groove (SRG) dia' },
          { k: 'dim_c2_pin_relief_srg_width', l: 'C2 - PIN Relief (SRG) Width' },
          { k: 'dim_d_pin_bevel_dia', l: 'D - PIN bevel dia' },
          { k: 'dim_e_pin_length', l: 'E - PIN Length' },
        ],
      },
      {
        g: 'BOX CONNECTION',
        cols: [
          { k: 'dim_f_box_od', l: 'F - BOX OD' },
          { k: 'dim_g_box_bevel_dia', l: 'G - BOX bevel dia' },
          { k: 'dim_h_box_counterbore_qc_dia', l: 'H -BOX Counterbore (QC) dia' },
          { k: 'dim_i_box_counterbore_qc_depth', l: 'I - BOX Counterbore (QC) depth' },
          { k: 'dim_j1_boreback_cylinder_dia', l: 'J1 - Boreback Cylinder dia' },
          { k: 'dim_j2_boreback_cylinder_lengt', l: 'J2 - Boreback Cylinder Length' },
        ],
      },
      {
        g: 'BODY DIMENSIONS',
        cols: [
          { k: 'dim_k_fishing_neck_length', l: 'K - Fishing neck length' },
          { k: 'dim_l_tong_space', l: 'L - Tong space' },
          { k: 'dim_m_make_up_length', l: 'M - Make up length' },
          { k: 'dim_n_body_od', l: 'N - Body OD' },
        ],
      },
    ],
  },
  'Magnet Fishing Guide Cutlip Inspection (FM-IR-27)': {
    hint: 'Per Premier form FM-IR-27 — Magnet Fishing Guide Cutlip Inspection (FM-IR-27) (Master.xlsx). One row per tool; record actuals against tolerance.',
    groups: [
      {
        g: 'PIN CONNECTION',
        cols: [
          { k: 'dim_a_pin_od', l: 'A - PIN OD' },
          { k: 'dim_b_pin_id', l: 'B - PIN ID' },
          { k: 'dim_c1_pin_relief_groove_srg_d', l: 'C1 - PIN Relief Groove (SRG) dia' },
          { k: 'dim_c2_pin_relief_srg_width', l: 'C2 - PIN Relief (SRG) Width' },
          { k: 'dim_d_pin_bevel_dia', l: 'D - PIN bevel dia' },
          { k: 'dim_e_pin_length', l: 'E - PIN Length' },
        ],
      },
      {
        g: 'BOX CONNECTION',
        cols: [
          { k: 'dim_f_box_od', l: 'F - BOX OD' },
          { k: 'dim_g_box_bevel_dia', l: 'G - BOX bevel dia' },
          { k: 'dim_h_box_counterbore_qc_dia', l: 'H -BOX Counterbore (QC) dia' },
          { k: 'dim_i_box_counterbore_qc_depth', l: 'I - BOX Counterbore (QC) depth' },
          { k: 'dim_j1_boreback_cylinder_dia', l: 'J1 - Boreback Cylinder dia' },
          { k: 'dim_j2_boreback_cylinder_lengt', l: 'J2 - Boreback Cylinder Length' },
        ],
      },
      {
        g: 'BODY DIMENSIONS',
        cols: [
          { k: 'dim_k_fishing_neck_length', l: 'K - Fishing neck length' },
          { k: 'dim_l_tong_space', l: 'L - Tong space' },
          { k: 'dim_m_make_up_length', l: 'M - Make up length' },
          { k: 'dim_n_body_od', l: 'N - Body OD' },
          { k: 'dim_o_body_id', l: 'O - Body ID' },
        ],
      },
    ],
  },
  'Magnet Fishing Guide Cutlip Inspection (FM-IR-28)': {
    hint: 'Per Premier form FM-IR-28 — Magnet Fishing Guide Cutlip Inspection (FM-IR-28) (Master.xlsx). One row per tool; record actuals against tolerance.',
    groups: [
      {
        g: 'PIN CONNECTION',
        cols: [
          { k: 'dim_a_pin_od', l: 'A - PIN OD' },
          { k: 'dim_b_pin_id', l: 'B - PIN ID' },
          { k: 'dim_c1_pin_relief_groove_srg_d', l: 'C1 - PIN Relief Groove (SRG) dia' },
          { k: 'dim_c2_pin_relief_srg_width', l: 'C2 - PIN Relief (SRG) Width' },
          { k: 'dim_d_pin_bevel_dia', l: 'D - PIN bevel dia' },
          { k: 'dim_e_pin_length', l: 'E - PIN Length' },
        ],
      },
      {
        g: 'BOX CONNECTION',
        cols: [
          { k: 'dim_f_box_od', l: 'F - BOX OD' },
          { k: 'dim_g_box_bevel_dia', l: 'G - BOX bevel dia' },
          { k: 'dim_h_box_counterbore_qc_dia', l: 'H -BOX Counterbore (QC) dia' },
          { k: 'dim_i_box_counterbore_qc_depth', l: 'I - BOX Counterbore (QC) depth' },
          { k: 'dim_j1_boreback_cylinder_dia', l: 'J1 - Boreback Cylinder dia' },
          { k: 'dim_j2_boreback_cylinder_lengt', l: 'J2 - Boreback Cylinder Length' },
        ],
      },
      {
        g: 'BODY DIMENSIONS',
        cols: [
          { k: 'dim_k_fishing_neck_length', l: 'K - Fishing neck length' },
          { k: 'dim_l_tong_space', l: 'L - Tong space' },
          { k: 'dim_m_make_up_length', l: 'M - Make up length' },
          { k: 'dim_n_body_od', l: 'N - Body OD' },
        ],
      },
    ],
  },
  'Safety Joint, Rotary Type Inspection (FM-IR-29)': {
    hint: 'Per Premier form FM-IR-29 — Safety Joint, Rotary Type Inspection (FM-IR-29) (Master.xlsx). One row per tool; record actuals against tolerance.',
    groups: [
      {
        g: 'PIN CONNECTION',
        cols: [
          { k: 'dim_a_pin_od', l: 'A - PIN OD' },
          { k: 'dim_b_pin_id', l: 'B - PIN ID' },
          { k: 'dim_c1_pin_relief_groove_srg_d', l: 'C1 - PIN Relief Groove (SRG) dia' },
          { k: 'dim_c2_pin_relief_srg_width', l: 'C2 - PIN Relief (SRG) Width' },
          { k: 'dim_d_pin_bevel_dia', l: 'D - PIN bevel dia' },
          { k: 'dim_e_pin_length', l: 'E - PIN Length' },
        ],
      },
      {
        g: 'BOX CONNECTION',
        cols: [
          { k: 'dim_f_box_od', l: 'F - BOX OD' },
          { k: 'dim_g_box_bevel_dia', l: 'G - BOX bevel dia' },
          { k: 'dim_h_box_counterbore_qc_dia', l: 'H -BOX Counterbore (QC) dia' },
          { k: 'dim_i_box_counterbore_qc_depth', l: 'I - BOX Counterbore (QC) depth' },
          { k: 'dim_j1_boreback_cylinder_dia', l: 'J1 - Boreback Cylinder dia' },
          { k: 'dim_j2_boreback_cylinder_lengt', l: 'J2 - Boreback Cylinder Length' },
        ],
      },
      {
        g: 'BODY DIMENSIONS',
        cols: [
          { k: 'dim_k_pin_section_length', l: 'K -Pin Section length' },
          { k: 'dim_l_tong_space', l: 'L - Tong space' },
          { k: 'dim_m_make_up_length', l: 'M - Make up length' },
          { k: 'dim_n_body_od', l: 'N - Body OD' },
          { k: 'dim_o_body_id', l: 'O - Body ID' },
          { k: 'dim_p_box_section_length', l: 'P - Box Section length' },
        ],
      },
    ],
  },
  'Mill Bladed Junk Inspection (FM-IR-30)': {
    hint: 'Per Premier form FM-IR-3O — Mill Bladed Junk Inspection (FM-IR-30) (Master.xlsx). One row per tool; record actuals against tolerance.',
    groups: [
      {
        g: 'PIN CONNECTION',
        cols: [
          { k: 'dim_a_pin_od', l: 'A - PIN OD' },
          { k: 'dim_b_pin_id', l: 'B - PIN ID' },
          { k: 'dim_c1_pin_relief_groove_srg_d', l: 'C1 - PIN Relief Groove (SRG) dia' },
          { k: 'dim_c2_pin_relief_srg_width', l: 'C2 - PIN Relief (SRG) Width' },
          { k: 'dim_d_pin_bevel_dia', l: 'D - PIN bevel dia' },
          { k: 'dim_e_pin_length', l: 'E - PIN Length' },
        ],
      },
      {
        g: 'BOX CONNECTION',
        cols: [
          { k: 'dim_f_box_od', l: 'F - BOX OD' },
          { k: 'dim_g_box_bevel_dia', l: 'G - BOX bevel dia' },
          { k: 'dim_h_box_counterbore_qc_dia', l: 'H -BOX Counterbore (QC) dia' },
          { k: 'dim_i_box_counterbore_qc_depth', l: 'I - BOX Counterbore (QC) depth' },
          { k: 'dim_j1_boreback_cylinder_dia', l: 'J1 - Boreback Cylinder dia' },
          { k: 'dim_j2_boreback_cylinder_lengt', l: 'J2 - Boreback Cylinder Length' },
        ],
      },
      {
        g: 'BODY DIMENSIONS',
        cols: [
          { k: 'dim_k_fishing_neck_length', l: 'K - Fishing neck length' },
          { k: 'dim_l_tong_space', l: 'L - Tong space' },
          { k: 'dim_m_make_up_length', l: 'M - Make up length' },
          { k: 'dim_n_mill_od', l: 'N - Mill OD' },
          { k: 'dim_o_body_od', l: 'O - Body OD' },
        ],
      },
    ],
  },
  'Overshot Guide Oversized Inspection (FM-IR-31)': {
    hint: 'Per Premier form FM-IR-31 — Overshot Guide Oversized Inspection (FM-IR-31) (Master.xlsx). One row per tool; record actuals against tolerance.',
    groups: [
      {
        g: 'PIN CONNECTION',
        cols: [
          { k: 'dim_a_pin_od', l: 'A - PIN OD' },
          { k: 'dim_b_pin_id', l: 'B - PIN ID' },
          { k: 'dim_c1_pin_relief_groove_srg_d', l: 'C1 - PIN Relief Groove (SRG) dia' },
          { k: 'dim_c2_pin_relief_srg_width', l: 'C2 - PIN Relief (SRG) Width' },
          { k: 'dim_d_pin_bevel_dia', l: 'D - PIN bevel dia' },
          { k: 'dim_e_pin_length', l: 'E - PIN Length' },
        ],
      },
      {
        g: 'BOX CONNECTION',
        cols: [
          { k: 'dim_f_box_od', l: 'F - BOX OD' },
          { k: 'dim_g_box_bevel_dia', l: 'G - BOX bevel dia' },
          { k: 'dim_h_box_counterbore_qc_dia', l: 'H -BOX Counterbore (QC) dia' },
          { k: 'dim_i_box_counterbore_qc_depth', l: 'I - BOX Counterbore (QC) depth' },
          { k: 'dim_j1_boreback_cylinder_dia', l: 'J1 - Boreback Cylinder dia' },
          { k: 'dim_j2_boreback_cylinder_lengt', l: 'J2 - Boreback Cylinder Length' },
        ],
      },
      {
        g: 'BODY DIMENSIONS',
        cols: [
          { k: 'dim_k_fishing_neck_length', l: 'K - Fishing neck length' },
          { k: 'dim_l_tong_space', l: 'L - Tong space' },
          { k: 'dim_m_make_up_length', l: 'M - Make up length' },
          { k: 'dim_n_body_od', l: 'N - Body OD' },
          { k: 'dim_o_body_od', l: 'O - Body OD' },
          { k: 'x_p', l: 'P-' },
          { k: 'x_q', l: 'Q-' },
        ],
      },
    ],
  },
  'Magnetic Fishing Inspection (FM-IR-32)': {
    hint: 'Per Premier form FM-IR-32 — Magnetic Fishing Inspection (FM-IR-32) (Master.xlsx). One row per tool; record actuals against tolerance.',
    groups: [
      {
        g: 'PIN CONNECTION',
        cols: [
          { k: 'dim_a_pin_od', l: 'A - PIN OD' },
          { k: 'dim_b_pin_id', l: 'B - PIN ID' },
          { k: 'dim_c1_pin_relief_groove_srg_d', l: 'C1 - PIN Relief Groove (SRG) dia' },
          { k: 'dim_c2_pin_relief_srg_width', l: 'C2 - PIN Relief (SRG) Width' },
          { k: 'dim_d_pin_bevel_dia', l: 'D - PIN bevel dia' },
          { k: 'dim_e_pin_length', l: 'E - PIN Length' },
        ],
      },
      {
        g: 'BOX CONNECTION',
        cols: [
          { k: 'dim_f_box_od', l: 'F - BOX OD' },
          { k: 'dim_g_box_bevel_dia', l: 'G - BOX bevel dia' },
          { k: 'dim_h_box_counterbore_qc_dia', l: 'H -BOX Counterbore (QC) dia' },
          { k: 'dim_i_box_counterbore_qc_depth', l: 'I - BOX Counterbore (QC) depth' },
          { k: 'dim_j1_boreback_cylinder_dia', l: 'J1 - Boreback Cylinder dia' },
          { k: 'dim_j2_boreback_cylinder_lengt', l: 'J2 - Boreback Cylinder Length' },
        ],
      },
      {
        g: 'BODY DIMENSIONS',
        cols: [
          { k: 'dim_k_fishing_neck_length', l: 'K - Fishing neck length' },
          { k: 'dim_l_tong_space', l: 'L - Tong space' },
          { k: 'dim_m_make_up_length', l: 'M - Make up length' },
          { k: 'dim_n_body_od', l: 'N - Body OD' },
          { k: 'x_magnetic_strength_gauss', l: 'Magnetic Strength (Gauss)' },
        ],
      },
    ],
  },
  'Grapple, Segment Type ITCO Spear Inspection (FM-IR-33)': {
    hint: 'Per Premier form FM-IR-33 — Grapple, Segment Type ITCO Spear Inspection (FM-IR-33) (Master.xlsx). One row per tool; record actuals against tolerance.',
    groups: [
      {
        g: 'DIMENSIONS',
        cols: [
          { k: 'x_carrier', l: 'Carrier' },
          { k: 'dim_a_oal_height', l: 'A - OAL/Height' },
          { k: 'x_b_control_tab_straightness', l: 'B - Control Tab Straightness' },
          { k: 'x_c_connectivity', l: 'C - Connectivity' },
          { k: 'x_d_gap', l: 'D - Gap' },
          { k: 'x_retainer_rings', l: 'Retainer Rings' },
          { k: 'x_f_concentricity', l: 'F - Concentricity' },
          { k: 'x_grapple_segment', l: 'Grapple Segment' },
          { k: 'x_g_wicker_sharpness', l: 'G - Wicker Sharpness' },
          { k: 'x_h_segment_marking', l: 'H - Segment Marking' },
          { k: 'x_numbered_1_to_8', l: 'Numbered 1 to 8' },
          { k: 'x_segment_retainer_ring_scre', l: 'Segment & Retainer Ring Screws' },
          { k: 'x_i_thread_condition', l: 'I - Thread Condition' },
          { k: 'x_j_socket_condition', l: 'J - Socket Condition' },
          { k: 'x_ndt_inspection_result', l: 'NDT Inspection Result' },
          { k: 'x_grapple_carrier', l: 'Grapple Carrier' },
          { k: 'x_retainer_rings_2', l: 'Retainer Rings' },
          { k: 'x_grapple_segment_2', l: 'Grapple Segment' },
        ],
      },
    ],
  },
  'Grapple, One Piece Type ITCO Spear Inspection (FM-IR-34)': {
    hint: 'Per Premier form FM-IR-34 — Grapple, One Piece Type ITCO Spear Inspection (FM-IR-34) (Master.xlsx). One row per tool; record actuals against tolerance.',
    groups: [
      {
        g: 'DIMENSIONS',
        cols: [
          { k: 'x_grapple', l: 'Grapple' },
          { k: 'dim_a_oal_height', l: 'A - OAL / Height' },
          { k: 'x_b_control_tab_straightness', l: 'B - Control Tab Straightness' },
          { k: 'x_c_concentricity', l: 'C - Concentricity' },
          { k: 'x_d_gap', l: 'D - Gap' },
          { k: 'x_g_wicker_sharpness', l: 'G - Wicker Sharpness' },
          { k: 'x_h_segment_marking', l: 'H - Segment Marking' },
          { k: 'x_nominal_catch_size', l: 'Nominal Catch Size' },
        ],
      },
    ],
  },
  'Magnet Fishing Guide Cutlip Inspection (FM-IR-45)': {
    hint: 'Per Premier form FM-IR-45 — Magnet Fishing Guide Cutlip Inspection (FM-IR-45) (Master.xlsx). One row per tool; record actuals against tolerance.',
    groups: [
      {
        g: 'PIN CONNECTION',
        cols: [
          { k: 'dim_a_pin_od', l: 'A - PIN OD' },
          { k: 'dim_b_pin_id', l: 'B - PIN ID' },
          { k: 'dim_c1_pin_relief_groove_srg_d', l: 'C1 - PIN Relief Groove (SRG) dia.' },
          { k: 'dim_c2_pin_relief_srg_width', l: 'C2 - PIN Relief (SRG) Width' },
          { k: 'dim_d_pin_bevel_dia', l: 'D - PIN bevel dia.' },
          { k: 'dim_e_pin_length', l: 'E - PIN Length' },
        ],
      },
      {
        g: 'BOX CONNECTION',
        cols: [
          { k: 'dim_f_box_od', l: 'F - BOX OD' },
          { k: 'dim_g_box_bevel_dia', l: 'G - BOX bevel dia.' },
          { k: 'dim_h_box_counterbore_qc_dia', l: 'H -BOX Counterbore (QC) dia.' },
          { k: 'dim_i_box_counterbore_qc_depth', l: 'I - BOX Counterbore (QC) depth.' },
          { k: 'dim_j1_boreback_cylinder_dia', l: 'J1 - Boreback Cylinder dia.' },
          { k: 'dim_j2_boreback_cylinder_lengt', l: 'J2 - Boreback Cylinder Length' },
        ],
      },
      {
        g: 'BODY DIMENSIONS',
        cols: [
          { k: 'dim_k_fishing_neck_length', l: 'K - Fishing neck length' },
          { k: 'dim_l_tong_space', l: 'L - Tong space' },
          { k: 'dim_m_make_up_length', l: 'M - Make up length' },
          { k: 'dim_n_body_od', l: 'N - Body OD' },
          { k: 'dim_o_body_id', l: 'O - Body ID' },
        ],
      },
    ],
  },
  'Mill Pilot Custom Cut w/ Bottom Connection Inspection (FM-IR-46)': {
    hint: 'Per Premier form FM-IR-46 — Mill Pilot Custom Cut w/ Bottom Connection Inspection (FM-IR-46) (Master.xlsx). One row per tool; record actuals against tolerance.',
    groups: [
      {
        g: 'PIN CONNECTION',
        cols: [
          { k: 'dim_a_pin_od', l: 'A - PIN OD' },
          { k: 'dim_b_pin_id', l: 'B - PIN ID' },
          { k: 'dim_c1_pin_relief_groove_srg_d', l: 'C1 - PIN Relief Groove (SRG) dia.' },
          { k: 'dim_c2_pin_relief_srg_width', l: 'C2 - PIN Relief (SRG) Width' },
          { k: 'dim_d_pin_bevel_dia', l: 'D - PIN bevel dia.' },
          { k: 'dim_e_pin_length', l: 'E - PIN Length' },
        ],
      },
      {
        g: 'BOX CONNECTION',
        cols: [
          { k: 'dim_f_box_od', l: 'F - BOX OD' },
          { k: 'dim_g_box_bevel_dia', l: 'G - BOX bevel dia.' },
          { k: 'dim_h_box_counterbore_qc_dia', l: 'H -BOX Counterbore (QC) dia.' },
          { k: 'dim_i_box_counterbore_qc_depth', l: 'I - BOX Counterbore (QC) depth.' },
          { k: 'dim_j1_boreback_cylinder_dia', l: 'J1 - Boreback Cylinder dia.' },
          { k: 'dim_j2_boreback_cylinder_lengt', l: 'J2 - Boreback Cylinder Length' },
        ],
      },
      {
        g: 'BODY DIMENSIONS',
        cols: [
          { k: 'dim_k_fishing_neck_length', l: 'K - Fishing neck length' },
          { k: 'dim_l_tong_space', l: 'L - Tong space' },
          { k: 'dim_m_make_up_length', l: 'M - Make up length' },
          { k: 'dim_n_mill_od', l: 'N - Mill OD' },
          { k: 'dim_o_body_od1', l: 'O - Body OD1' },
          { k: 'dim_p_body_od2', l: 'P - Body OD2' },
          { k: 'dim_q_gage_blade_length', l: 'Q -Gage Blade Length' },
        ],
      },
    ],
  },
  'Overshot Extension Inspection (FM-IR-47)': {
    hint: 'Per Premier form FM-IR-47 — Overshot Extension Inspection (FM-IR-47) (Master.xlsx). One row per tool; record actuals against tolerance.',
    groups: [
      {
        g: 'PIN CONNECTION',
        cols: [
          { k: 'dim_a_pin_od', l: 'A - PIN OD' },
          { k: 'dim_b_pin_id', l: 'B - PIN ID' },
          { k: 'dim_c1_pin_relief_groove_srg_d', l: 'C1 - PIN Relief Groove (SRG) dia.' },
          { k: 'dim_c2_pin_relief_srg_width', l: 'C2 - PIN Relief (SRG) Width' },
          { k: 'dim_d_pin_bevel_dia', l: 'D - PIN bevel dia.' },
          { k: 'dim_e_pin_length', l: 'E - PIN Length' },
        ],
      },
      {
        g: 'BOX CONNECTION',
        cols: [
          { k: 'dim_f_box_od', l: 'F - BOX OD' },
          { k: 'dim_g_box_bevel_dia', l: 'G - BOX bevel dia.' },
          { k: 'dim_h_box_counterbore_qc_dia', l: 'H -BOX Counterbore (QC) dia.' },
          { k: 'dim_i_box_counterbore_qc_depth', l: 'I - BOX Counterbore (QC) depth.' },
          { k: 'dim_j1_boreback_cylinder_dia', l: 'J1 - Boreback Cylinder dia.' },
          { k: 'dim_j2_boreback_cylinder_lengt', l: 'J2 - Boreback Cylinder Length' },
        ],
      },
      {
        g: 'BODY DIMENSIONS',
        cols: [
          { k: 'dim_k_fishing_neck_length', l: 'K - Fishing neck length' },
          { k: 'dim_l_tong_space', l: 'L - Tong space' },
          { k: 'dim_m_make_up_length', l: 'M - Make up length' },
          { k: 'dim_n_body_od', l: 'N - Body OD' },
          { k: 'dim_o_body_id', l: 'O - Body ID' },
        ],
      },
    ],
  },
  'Overshot Hollow Mill Insert Inspection (FM-IR-48)': {
    hint: 'Per Premier form FM-IR-48 — Overshot Hollow Mill Insert Inspection (FM-IR-48) (Master.xlsx). One row per tool; record actuals against tolerance.',
    groups: [
      {
        g: 'PIN CONNECTION',
        cols: [
          { k: 'dim_a_pin_od', l: 'A - PIN OD' },
          { k: 'dim_b_pin_id', l: 'B - PIN ID' },
          { k: 'dim_c1_pin_relief_groove_srg_d', l: 'C1 - PIN Relief Groove (SRG) dia.' },
          { k: 'dim_c2_pin_relief_srg_width', l: 'C2 - PIN Relief (SRG) Width' },
          { k: 'dim_d_pin_bevel_dia', l: 'D - PIN bevel dia.' },
          { k: 'dim_e_pin_length', l: 'E - PIN Length' },
        ],
      },
      {
        g: 'BOX CONNECTION',
        cols: [
          { k: 'dim_f_box_od', l: 'F - BOX OD' },
          { k: 'dim_g_box_bevel_dia', l: 'G - BOX bevel dia.' },
          { k: 'dim_h_box_counterbore_qc_dia', l: 'H -BOX Counterbore (QC) dia.' },
          { k: 'dim_i_box_counterbore_qc_depth', l: 'I - BOX Counterbore (QC) depth.' },
          { k: 'dim_j1_boreback_cylinder_dia', l: 'J1 - Boreback Cylinder dia.' },
          { k: 'dim_j2_boreback_cylinder_lengt', l: 'J2 - Boreback Cylinder Length' },
        ],
      },
      {
        g: 'BODY DIMENSIONS',
        cols: [
          { k: 'dim_k_fishing_neck_length', l: 'K - Fishing neck length' },
          { k: 'dim_l_tong_space', l: 'L - Tong space' },
          { k: 'dim_m_make_up_length', l: 'M - Make up length' },
          { k: 'dim_n_body_od', l: 'N - Body OD' },
          { k: 'dim_o_body_id', l: 'O - Body ID' },
          { k: 'x_p', l: 'P' },
          { k: 'x_q', l: 'Q' },
          { k: 'x_r', l: 'R' },
        ],
      },
    ],
  },
  'Shoe Washover, Type A–K Inspection (FM-IR-49)': {
    hint: 'Per Premier form FM-IR-49 — Shoe Washover, Type A–K Inspection (FM-IR-49) (Master.xlsx). One row per tool; record actuals against tolerance.',
    groups: [
      {
        g: 'PIN CONNECTION',
        cols: [
          { k: 'dim_a_pin_od', l: 'A - PIN OD' },
          { k: 'dim_b_pin_id', l: 'B - PIN ID' },
          { k: 'dim_c1_pin_relief_groove_srg_d', l: 'C1 - PIN Relief Groove (SRG) dia.' },
          { k: 'dim_c2_pin_relief_srg_width', l: 'C2 - PIN Relief (SRG) Width' },
          { k: 'dim_d_pin_bevel_dia', l: 'D - PIN bevel dia.' },
          { k: 'dim_e_pin_length', l: 'E - PIN Length' },
        ],
      },
      {
        g: 'BOX CONNECTION',
        cols: [
          { k: 'dim_f_box_od', l: 'F - BOX OD' },
          { k: 'dim_g_box_bevel_dia', l: 'G - BOX bevel dia.' },
          { k: 'dim_h_box_counterbore_qc_dia', l: 'H -BOX Counterbore (QC) dia.' },
          { k: 'dim_i_box_counterbore_qc_depth', l: 'I - BOX Counterbore (QC) depth.' },
          { k: 'dim_j1_boreback_cylinder_dia', l: 'J1 - Boreback Cylinder dia.' },
          { k: 'dim_j2_boreback_cylinder_lengt', l: 'J2 - Boreback Cylinder Length' },
        ],
      },
      {
        g: 'BODY DIMENSIONS',
        cols: [
          { k: 'dim_k_fishing_neck_length', l: 'K - Fishing neck length' },
          { k: 'dim_l_tong_space', l: 'L - Tong space' },
          { k: 'dim_m_make_up_length', l: 'M - Make up length' },
          { k: 'dim_n_body_od', l: 'N - Body OD' },
          { k: 'dim_o_mill_od', l: 'O - Mill OD' },
          { k: 'dim_p_mill_id', l: 'P - Mill ID' },
        ],
      },
    ],
  },
  'Rope Spear, Crankshaft Type Inspection (FM-IR-50)': {
    hint: 'Per Premier form FM-IR-50 — Rope Spear, Crankshaft Type Inspection (FM-IR-50) (Master.xlsx). One row per tool; record actuals against tolerance.',
    groups: [
      {
        g: 'PIN CONNECTION',
        cols: [
          { k: 'dim_a_pin_od', l: 'A - PIN OD' },
          { k: 'dim_b_pin_id', l: 'B - PIN ID' },
          { k: 'dim_c1_pin_relief_groove_srg_d', l: 'C1 - PIN Relief Groove (SRG) dia.' },
          { k: 'dim_c2_pin_relief_srg_width', l: 'C2 - PIN Relief (SRG) Width' },
          { k: 'dim_d_pin_bevel_dia', l: 'D - PIN bevel dia.' },
          { k: 'dim_e_pin_length', l: 'E - PIN Length' },
        ],
      },
      {
        g: 'BOX CONNECTION',
        cols: [
          { k: 'dim_f_box_od', l: 'F - BOX OD' },
          { k: 'dim_g_box_bevel_dia', l: 'G - BOX bevel dia.' },
          { k: 'dim_h_box_counterbore_qc_dia', l: 'H -BOX Counterbore (QC) dia.' },
          { k: 'dim_i_box_counterbore_qc_depth', l: 'I - BOX Counterbore (QC) depth.' },
          { k: 'dim_j1_boreback_cylinder_dia', l: 'J1 - Boreback Cylinder dia.' },
          { k: 'dim_j2_boreback_cylinder_lengt', l: 'J2 - Boreback Cylinder Length' },
        ],
      },
      {
        g: 'BODY DIMENSIONS',
        cols: [
          { k: 'dim_k_fishing_neck_length', l: 'K - Fishing neck length' },
          { k: 'dim_l_tong_space', l: 'L - Tong space' },
          { k: 'dim_m_make_up_length', l: 'M - Make up length' },
          { k: 'dim_n_body_od', l: 'N - Body OD' },
          { k: 'x_o', l: 'O' },
        ],
      },
    ],
  },
  'Rope Spear, Straight Type Inspection (FM-IR-51)': {
    hint: 'Per Premier form FM-IR-51 — Rope Spear, Straight Type Inspection (FM-IR-51) (Master.xlsx). One row per tool; record actuals against tolerance.',
    groups: [
      {
        g: 'PIN CONNECTION',
        cols: [
          { k: 'dim_a_pin_od', l: 'A - PIN OD' },
          { k: 'dim_b_pin_id', l: 'B - PIN ID' },
          { k: 'dim_c1_pin_relief_groove_srg_d', l: 'C1 - PIN Relief Groove (SRG) dia.' },
          { k: 'dim_c2_pin_relief_srg_width', l: 'C2 - PIN Relief (SRG) Width' },
          { k: 'dim_d_pin_bevel_dia', l: 'D - PIN bevel dia.' },
          { k: 'dim_e_pin_length', l: 'E - PIN Length' },
        ],
      },
      {
        g: 'BOX CONNECTION',
        cols: [
          { k: 'dim_f_box_od', l: 'F - BOX OD' },
          { k: 'dim_g_box_bevel_dia', l: 'G - BOX bevel dia.' },
          { k: 'dim_h_box_counterbore_qc_dia', l: 'H -BOX Counterbore (QC) dia.' },
          { k: 'dim_i_box_counterbore_qc_depth', l: 'I - BOX Counterbore (QC) depth.' },
          { k: 'dim_j1_boreback_cylinder_dia', l: 'J1 - Boreback Cylinder dia.' },
          { k: 'dim_j2_boreback_cylinder_lengt', l: 'J2 - Boreback Cylinder Length' },
        ],
      },
      {
        g: 'BODY DIMENSIONS',
        cols: [
          { k: 'dim_k_fishing_neck_length', l: 'K - Fishing neck length' },
          { k: 'dim_l_tong_space', l: 'L - Tong space' },
          { k: 'dim_m_make_up_length', l: 'M - Make up length' },
          { k: 'dim_n_body_od', l: 'N - Body OD' },
          { k: 'x_o', l: 'O' },
        ],
      },
    ],
  },
  'Spear ITCO Style Flush Mandrel Inspection (FM-IR-52)': {
    hint: 'Per Premier form FM-IR-52 — Spear ITCO Style Flush Mandrel Inspection (FM-IR-52) (Master.xlsx). One row per tool; record actuals against tolerance.',
    groups: [
      {
        g: 'PIN CONNECTION',
        cols: [
          { k: 'dim_a_pin_od', l: 'A - PIN OD' },
          { k: 'dim_b_pin_id', l: 'B - PIN ID' },
          { k: 'dim_c1_pin_relief_groove_srg_d', l: 'C1 - PIN Relief Groove (SRG) dia.' },
          { k: 'dim_c2_pin_relief_srg_width', l: 'C2 - PIN Relief (SRG) Width' },
          { k: 'dim_d_pin_bevel_dia', l: 'D - PIN bevel dia.' },
          { k: 'dim_e_pin_length', l: 'E - PIN Length' },
        ],
      },
      {
        g: 'BOX CONNECTION',
        cols: [
          { k: 'dim_f_box_od', l: 'F - BOX OD' },
          { k: 'dim_g_box_bevel_dia', l: 'G - BOX bevel dia.' },
          { k: 'dim_h_box_counterbore_qc_dia', l: 'H -BOX Counterbore (QC) dia.' },
          { k: 'dim_i_box_counterbore_qc_depth', l: 'I - BOX Counterbore (QC) depth.' },
          { k: 'dim_j1_boreback_cylinder_dia', l: 'J1 - Boreback Cylinder dia.' },
          { k: 'dim_j2_boreback_cylinder_lengt', l: 'J2 - Boreback Cylinder Length' },
        ],
      },
      {
        g: 'BODY DIMENSIONS',
        cols: [
          { k: 'dim_k_fishing_neck_length', l: 'K - Fishing neck length' },
          { k: 'dim_l_tong_space', l: 'L - Tong space' },
          { k: 'dim_m_make_up_length', l: 'M - Make up length' },
          { k: 'dim_n_upper_od', l: 'N - Upper OD' },
          { k: 'dim_o_upper_id', l: 'O - Upper ID' },
          { k: 'dim_p_lower_od', l: 'P - Lower OD' },
          { k: 'dim_q_lower_id', l: 'Q - Lower ID' },
          { k: 'dim_r_nut_length', l: 'R - Nut length' },
        ],
      },
    ],
  },
  'Spear Packoff Assembly Inspection (FM-IR-53)': {
    hint: 'Per Premier form FM-IR-53 — Spear Packoff Assembly Inspection (FM-IR-53) (Master.xlsx). One row per tool; record actuals against tolerance.',
    groups: [
      {
        g: 'PIN CONNECTION',
        cols: [
          { k: 'dim_a_pin_od', l: 'A - PIN OD' },
          { k: 'dim_b_pin_id', l: 'B - PIN ID' },
          { k: 'dim_c1_pin_relief_groove_srg_d', l: 'C1 - PIN Relief Groove (SRG) dia.' },
          { k: 'dim_c2_pin_relief_srg_width', l: 'C2 - PIN Relief (SRG) Width' },
          { k: 'dim_d_pin_bevel_dia', l: 'D - PIN bevel dia.' },
          { k: 'dim_e_pin_length', l: 'E - PIN Length' },
        ],
      },
      {
        g: 'BOX CONNECTION',
        cols: [
          { k: 'dim_f_box_od', l: 'F - BOX OD' },
          { k: 'dim_g_box_bevel_dia', l: 'G - BOX bevel dia.' },
          { k: 'dim_h_box_counterbore_qc_dia', l: 'H -BOX Counterbore (QC) dia.' },
          { k: 'dim_i_box_counterbore_qc_depth', l: 'I - BOX Counterbore (QC) depth.' },
          { k: 'dim_j1_boreback_cylinder_dia', l: 'J1 - Boreback Cylinder dia.' },
          { k: 'dim_j2_boreback_cylinder_lengt', l: 'J2 - Boreback Cylinder Length' },
        ],
      },
      {
        g: 'BODY DIMENSIONS',
        cols: [
          { k: 'dim_k_fishing_neck_length', l: 'K - Fishing neck length' },
          { k: 'dim_l_tong_space', l: 'L - Tong space' },
          { k: 'dim_m_make_up_length', l: 'M - Make up length' },
          { k: 'dim_n_top_sub_od', l: 'N - Top Sub OD' },
          { k: 'dim_o_top_sub_id', l: 'O - Top Sub ID' },
          { k: 'dim_p_thimble_od', l: 'P - Thimble OD' },
          { k: 'dim_q_cup_packoff_od', l: 'Q - Cup Packoff OD' },
          { k: 'dim_r_stabilizer_od', l: 'R - Stabilizer OD' },
          { k: 'dim_s_body_od', l: 'S - Body OD' },
          { k: 'dim_t_body_id', l: 'T- Body ID' },
          { k: 'dim_u_mandrel_length', l: 'U - Mandrel length' },
        ],
      },
    ],
  },
  'Sub Drive Triple Bushing Connector (Canfield) Inspection (FM-IR-54)': {
    hint: 'Per Premier form FM-IR-54 — Sub Drive Triple Bushing Connector (Canfield) Inspection (FM-IR-54) (Master.xlsx). One row per tool; record actuals against tolerance.',
    groups: [
      {
        g: 'BOX CONNECTION 1',
        cols: [
          { k: 'dim_f_box_od', l: 'F - BOX OD' },
          { k: 'dim_g_box_bevel_dia', l: 'G - BOX bevel dia.' },
          { k: 'dim_h_box_counterbore_qc_dia', l: 'H -BOX Counterbore (QC) dia.' },
          { k: 'dim_i_box_counterbore_qc_depth', l: 'I - BOX Counterbore (QC) depth.' },
          { k: 'dim_j1_boreback_cylinder_dia', l: 'J1 - Boreback Cylinder dia.' },
          { k: 'dim_j2_boreback_cylinder_lengt', l: 'J2 - Boreback Cylinder Length' },
        ],
      },
      {
        g: 'BOX CONNECTION 2',
        cols: [
          { k: 'dim_f_box_od_2', l: 'F - BOX OD' },
          { k: 'dim_g_box_bevel_dia_2', l: 'G - BOX bevel dia.' },
          { k: 'dim_h_box_counterbore_qc_dia_2', l: 'H -BOX Counterbore (QC) dia.' },
          { k: 'dim_i_box_counterbore_qc_depth_2', l: 'I - BOX Counterbore (QC) depth.' },
          { k: 'dim_j1_boreback_cylinder_dia_2', l: 'J1 - Boreback Cylinder dia.' },
          { k: 'dim_j2_boreback_cylinder_lengt_2', l: 'J2 - Boreback Cylinder Length' },
        ],
      },
      {
        g: 'BODY DIMENSIONS',
        cols: [
          { k: 'dim_k_fishing_neck_length', l: 'K - Fishing neck length' },
          { k: 'dim_l_tong_space', l: 'L - Tong space' },
          { k: 'dim_m_make_up_length', l: 'M - Make up length' },
          { k: 'dim_n_body_od', l: 'N - Body OD' },
          { k: 'dim_o_body_od', l: 'O - Body OD' },
          { k: 'dim_p_body_id', l: 'P - Body ID' },
        ],
      },
    ],
  },
  'Sub Drive Washover Top Sub Inspection (FM-IR-55)': {
    hint: 'Per Premier form FM-IR-55 — Sub Drive Washover Top Sub Inspection (FM-IR-55) (Master.xlsx). One row per tool; record actuals against tolerance.',
    groups: [
      {
        g: 'PIN CONNECTION',
        cols: [
          { k: 'dim_a_pin_od', l: 'A - PIN OD' },
          { k: 'dim_b_pin_id', l: 'B - PIN ID' },
          { k: 'dim_c1_pin_relief_groove_srg_d', l: 'C1 - PIN Relief Groove (SRG) dia.' },
          { k: 'dim_c2_pin_relief_srg_width', l: 'C2 - PIN Relief (SRG) Width' },
          { k: 'dim_d_pin_bevel_dia', l: 'D - PIN bevel dia.' },
          { k: 'dim_e_pin_length', l: 'E - PIN Length' },
        ],
      },
      {
        g: 'BOX CONNECTION',
        cols: [
          { k: 'dim_f_box_od', l: 'F - BOX OD' },
          { k: 'dim_g_box_bevel_dia', l: 'G - BOX bevel dia.' },
          { k: 'dim_h_box_counterbore_qc_dia', l: 'H -BOX Counterbore (QC) dia.' },
          { k: 'dim_i_box_counterbore_qc_depth', l: 'I - BOX Counterbore (QC) depth.' },
          { k: 'dim_j1_boreback_cylinder_dia', l: 'J1 - Boreback Cylinder dia.' },
          { k: 'dim_j2_boreback_cylinder_lengt', l: 'J2 - Boreback Cylinder Length' },
        ],
      },
      {
        g: 'BODY DIMENSIONS',
        cols: [
          { k: 'dim_k_fishing_neck_length', l: 'K - Fishing neck length' },
          { k: 'dim_l_tong_space', l: 'L - Tong space' },
          { k: 'dim_m_make_up_length', l: 'M - Make up length' },
          { k: 'dim_n_body_od', l: 'N - Body OD' },
          { k: 'dim_o_body_id', l: 'O - Body ID' },
          { k: 'dim_p_body_od2', l: 'P - Body OD2' },
        ],
      },
    ],
  },
  'Block Lead Impression Style Inspection (FM-IR-56)': {
    hint: 'Per Premier form FM-IR-56 — Block Lead Impression Style Inspection (FM-IR-56) (Master.xlsx). One row per tool; record actuals against tolerance.',
    groups: [
      {
        g: 'PIN CONNECTION',
        cols: [
          { k: 'dim_a_pin_od', l: 'A - PIN OD' },
          { k: 'dim_b_pin_id', l: 'B - PIN ID' },
          { k: 'dim_c1_pin_relief_groove_srg_d', l: 'C1 - PIN Relief Groove (SRG) dia.' },
          { k: 'dim_c2_pin_relief_srg_width', l: 'C2 - PIN Relief (SRG) Width' },
          { k: 'dim_d_pin_bevel_dia', l: 'D - PIN bevel dia.' },
          { k: 'dim_e_pin_length', l: 'E - PIN Length' },
        ],
      },
      {
        g: 'BOX CONNECTION',
        cols: [
          { k: 'dim_f_box_od', l: 'F - BOX OD' },
          { k: 'dim_g_box_bevel_dia', l: 'G - BOX bevel dia.' },
          { k: 'dim_h_box_counterbore_qc_dia', l: 'H -BOX Counterbore (QC) dia.' },
          { k: 'dim_i_box_counterbore_qc_depth', l: 'I - BOX Counterbore (QC) depth.' },
          { k: 'dim_j1_boreback_cylinder_dia', l: 'J1 - Boreback Cylinder dia.' },
          { k: 'dim_j2_boreback_cylinder_lengt', l: 'J2 - Boreback Cylinder Length' },
        ],
      },
      {
        g: 'BODY DIMENSIONS',
        cols: [
          { k: 'dim_k_fishing_neck_length', l: 'K - Fishing neck length' },
          { k: 'dim_l_tong_space', l: 'L - Tong space' },
          { k: 'dim_m_make_up_length', l: 'M - Make up length' },
          { k: 'dim_n_body_od', l: 'N - Body OD' },
        ],
      },
    ],
  },
  'Shoe Washover, Poor Boy Style Inspection (FM-IR-57)': {
    hint: 'Per Premier form FM-IR-57 — Shoe Washover, Poor Boy Style Inspection (FM-IR-57) (Master.xlsx). One row per tool; record actuals against tolerance.',
    groups: [
      {
        g: 'PIN CONNECTION',
        cols: [
          { k: 'dim_a_pin_od', l: 'A - PIN OD' },
          { k: 'dim_b_pin_id', l: 'B - PIN ID' },
          { k: 'dim_c1_pin_relief_groove_srg_d', l: 'C1 - PIN Relief Groove (SRG) dia.' },
          { k: 'dim_c2_pin_relief_srg_width', l: 'C2 - PIN Relief (SRG) Width' },
          { k: 'dim_d_pin_bevel_dia', l: 'D - PIN bevel dia.' },
          { k: 'dim_e_pin_length', l: 'E - PIN Length' },
        ],
      },
      {
        g: 'BOX CONNECTION',
        cols: [
          { k: 'dim_f_box_od', l: 'F - BOX OD' },
          { k: 'dim_g_box_bevel_dia', l: 'G - BOX bevel dia.' },
          { k: 'dim_h_box_counterbore_qc_dia', l: 'H -BOX Counterbore (QC) dia.' },
          { k: 'dim_i_box_counterbore_qc_depth', l: 'I - BOX Counterbore (QC) depth.' },
          { k: 'dim_j1_boreback_cylinder_dia', l: 'J1 - Boreback Cylinder dia.' },
          { k: 'dim_j2_boreback_cylinder_lengt', l: 'J2 - Boreback Cylinder Length' },
        ],
      },
      {
        g: 'BODY DIMENSIONS',
        cols: [
          { k: 'dim_k_fishing_neck_length', l: 'K - Fishing neck length' },
          { k: 'dim_l_tong_space', l: 'L - Tong space' },
          { k: 'dim_m_make_up_length', l: 'M - Make up length' },
          { k: 'dim_n_body_od', l: 'N - Body OD' },
          { k: 'dim_o_body_id', l: 'O - Body ID' },
        ],
      },
    ],
  },
  'Sub Crossover Box × Box API Inspection (FM-IR-58)': {
    hint: 'Per Premier form FM-IR-58 — Sub Crossover Box × Box API Inspection (FM-IR-58) (Master.xlsx). One row per tool; record actuals against tolerance.',
    groups: [
      {
        g: 'PIN CONNECTION',
        cols: [
          { k: 'dim_a_pin_od', l: 'A - PIN OD' },
          { k: 'dim_b_pin_id', l: 'B - PIN ID' },
          { k: 'dim_c1_pin_relief_groove_srg_d', l: 'C1 - PIN Relief Groove (SRG) dia.' },
          { k: 'dim_c2_pin_relief_srg_width', l: 'C2 - PIN Relief (SRG) Width' },
          { k: 'dim_d_pin_bevel_dia', l: 'D - PIN bevel dia.' },
          { k: 'dim_e_pin_length', l: 'E - PIN Length' },
        ],
      },
      {
        g: 'BOX CONNECTION',
        cols: [
          { k: 'dim_f_box_od', l: 'F - BOX OD' },
          { k: 'dim_g_box_bevel_dia', l: 'G - BOX bevel dia.' },
          { k: 'dim_h_box_counterbore_qc_dia', l: 'H -BOX Counterbore (QC) dia.' },
          { k: 'dim_i_box_counterbore_qc_depth', l: 'I - BOX Counterbore (QC) depth.' },
          { k: 'dim_j1_boreback_cylinder_dia', l: 'J1 - Boreback Cylinder dia.' },
          { k: 'dim_j2_boreback_cylinder_lengt', l: 'J2 - Boreback Cylinder Length' },
        ],
      },
      {
        g: 'BODY DIMENSIONS',
        cols: [
          { k: 'dim_k_fishing_neck_length', l: 'K - Fishing neck length' },
          { k: 'dim_l_tong_space', l: 'L - Tong space' },
          { k: 'dim_m_make_up_length', l: 'M - Make up length' },
          { k: 'dim_n_body_od', l: 'N - Body OD' },
          { k: 'dim_o_body_id', l: 'O - Body ID' },
        ],
      },
    ],
  },
  'Sub Crossover Box × Box with Fishneck API Inspection (FM-IR-59)': {
    hint: 'Per Premier form FM-IR-59 — Sub Crossover Box × Box with Fishneck API Inspection (FM-IR-59) (Master.xlsx). One row per tool; record actuals against tolerance.',
    groups: [
      {
        g: 'BOX CONNECTION',
        cols: [
          { k: 'dim_f_box_od', l: 'F - BOX OD' },
          { k: 'dim_g_box_bevel_dia', l: 'G - BOX bevel dia.' },
          { k: 'dim_h_box_counterbore_qc_dia', l: 'H -BOX Counterbore (QC) dia.' },
          { k: 'dim_i_box_counterbore_qc_depth', l: 'I - BOX Counterbore (QC) depth.' },
          { k: 'dim_j1_boreback_cylinder_dia', l: 'J1 - Boreback Cylinder dia.' },
          { k: 'dim_j2_boreback_cylinder_lengt', l: 'J2 - Boreback Cylinder Length' },
        ],
      },
      {
        g: 'BOX CONNECTION',
        cols: [
          { k: 'dim_f_box_od_2', l: 'F - BOX OD' },
          { k: 'dim_g_box_bevel_dia_2', l: 'G - BOX bevel dia.' },
          { k: 'dim_h_box_counterbore_qc_dia_2', l: 'H -BOX Counterbore (QC) dia.' },
          { k: 'dim_i_box_counterbore_qc_depth_2', l: 'I - BOX Counterbore (QC) depth.' },
          { k: 'dim_j1_boreback_cylinder_dia_2', l: 'J1 - Boreback Cylinder dia.' },
          { k: 'dim_j2_boreback_cylinder_lengt_2', l: 'J2 - Boreback Cylinder Length' },
        ],
      },
      {
        g: 'BODY DIMENSIONS',
        cols: [
          { k: 'dim_k_fishing_neck_length', l: 'K - Fishing neck length' },
          { k: 'dim_l_tong_space', l: 'L - Tong space' },
          { k: 'dim_m_make_up_length', l: 'M - Make up length' },
          { k: 'dim_n_body_od', l: 'N - Body OD' },
          { k: 'dim_o_body_id', l: 'O - Body ID' },
          { k: 'dim_p_fishing_neck_od', l: 'P- Fishing neck OD' },
        ],
      },
    ],
  },
  'Crossover Pin × Pin with Fishing Neck API Inspection (FM-IR-61)': {
    hint: 'Per Premier form FM-IR-61 — Crossover Pin × Pin with Fishing Neck API Inspection (FM-IR-61) (Master.xlsx). One row per tool; record actuals against tolerance.',
    groups: [
      {
        g: 'PIN CONNECTION',
        cols: [
          { k: 'dim_a_pin_od', l: 'A - PIN OD' },
          { k: 'dim_b_pin_id', l: 'B - PIN ID' },
          { k: 'dim_c1_pin_relief_groove_srg_d', l: 'C1 - PIN Relief Groove (SRG) dia.' },
          { k: 'dim_c2_pin_relief_srg_width', l: 'C2 - PIN Relief (SRG) Width' },
          { k: 'dim_d_pin_bevel_dia', l: 'D - PIN bevel dia.' },
          { k: 'dim_e_pin_length', l: 'E - PIN Length' },
        ],
      },
      {
        g: 'PIN CONNECTION',
        cols: [
          { k: 'dim_a_pin_od_2', l: 'A - PIN OD' },
          { k: 'dim_b_pin_id_2', l: 'B - PIN ID' },
          { k: 'dim_c1_pin_relief_groove_srg_d_2', l: 'C1 - PIN Relief Groove (SRG) dia.' },
          { k: 'dim_c2_pin_relief_srg_width_2', l: 'C2 - PIN Relief (SRG) Width' },
          { k: 'dim_d_pin_bevel_dia_2', l: 'D - PIN bevel dia.' },
          { k: 'dim_e_pin_length_2', l: 'E - PIN Length' },
        ],
      },
      {
        g: 'BODY DIMENSIONS',
        cols: [
          { k: 'dim_k_fishing_neck_length', l: 'K - Fishing neck length' },
          { k: 'dim_l_tong_space', l: 'L - Tong space' },
          { k: 'dim_m_make_up_length', l: 'M - Make up length' },
          { k: 'dim_n_body_od', l: 'N - Body OD' },
          { k: 'dim_o_body_id', l: 'O - Body ID' },
          { k: 'x_p', l: 'P' },
          { k: 'dim_q_fishing_neck_od', l: 'Q - Fishing neck OD' },
        ],
      },
    ],
  },
  'Washover Pipe FJWP Inspection (FM-IR-62)': {
    hint: 'Per Premier form FM-IR-62 — Washover Pipe FJWP Inspection (FM-IR-62) (Master.xlsx). One row per tool; record actuals against tolerance.',
    groups: [
      {
        g: 'PIN CONNECTION',
        cols: [
          { k: 'dim_a_major_diameter_of_lower_', l: 'A - Major Diameter of Lower Section of Pin' },
          { k: 'dim_b_thread_height', l: 'B - Thread Height' },
          { k: 'dim_c_wall_thickness_ut', l: 'C - Wall Thickness (UT)' },
          { k: 'dim_d_body_od_at_pin_shoulder', l: 'D - Body OD at Pin Shoulder' },
        ],
      },
      {
        g: 'BOX CONNECTION',
        cols: [
          { k: 'dim_e_minor_inside_diameter_of', l: 'E - Minor Inside Diameter of Upper Section of Box' },
          { k: 'dim_f_thread_height', l: 'F - Thread Height' },
          { k: 'dim_g_wall_thickness_ut', l: 'G - Wall Thickness (UT)' },
          { k: 'dim_h_body_od_at_pin_shoulder', l: 'H - Body OD at Pin Shoulder' },
        ],
      },
      {
        g: 'BODY DIMENSIONS',
        cols: [
          { k: 'dim_m_total_length', l: 'M - Total Length' },
          { k: 'dim_n_body_od', l: 'N - Body OD' },
          { k: 'dim_o_body_id', l: 'O - Body ID' },
        ],
      },
    ],
  },
  'Crossover Pin × Pin API Inspection (FM-IR-63)': {
    hint: 'Per Premier form FM-IR-63 — Crossover Pin × Pin API Inspection (FM-IR-63) (Master.xlsx). One row per tool; record actuals against tolerance.',
    groups: [
      {
        g: 'PIN CONNECTION',
        cols: [
          { k: 'dim_a_pin_od', l: 'A - PIN OD' },
          { k: 'dim_b_pin_id', l: 'B - PIN ID' },
          { k: 'dim_c1_pin_relief_groove_srg_d', l: 'C1 - PIN Relief Groove (SRG) dia.' },
          { k: 'dim_c2_pin_relief_srg_width', l: 'C2 - PIN Relief (SRG) Width' },
          { k: 'dim_d_pin_bevel_dia', l: 'D - PIN bevel dia.' },
          { k: 'dim_e_pin_length', l: 'E - PIN Length' },
        ],
      },
      {
        g: 'BOX CONNECTION',
        cols: [
          { k: 'dim_f_box_od', l: 'F - BOX OD' },
          { k: 'dim_g_box_bevel_dia', l: 'G - BOX bevel dia.' },
          { k: 'dim_h_box_counterbore_qc_dia', l: 'H -BOX Counterbore (QC) dia.' },
          { k: 'dim_i_box_counterbore_qc_depth', l: 'I - BOX Counterbore (QC) depth.' },
          { k: 'dim_j1_boreback_cylinder_dia', l: 'J1 - Boreback Cylinder dia.' },
          { k: 'dim_j2_boreback_cylinder_lengt', l: 'J2 - Boreback Cylinder Length' },
        ],
      },
      {
        g: 'BODY DIMENSIONS',
        cols: [
          { k: 'dim_k_fishing_neck_length', l: 'K - Fishing neck length' },
          { k: 'dim_l_tong_space', l: 'L - Tong space' },
          { k: 'dim_m_make_up_length', l: 'M - Make up length' },
          { k: 'dim_n_body_od', l: 'N - Body OD' },
          { k: 'dim_o_body_id', l: 'O - Body ID' },
        ],
      },
    ],
  },
  'Watermelon Mill Maintenance Inspection (FM-IR-35)': {
    hint: 'Per Premier form FM-IR-35 — Watermelon Mill Maintenance Inspection (FM-IR-35) (Master.xlsx).',
    groups: [
      {
        g: 'MEASUREMENT RECORD (IN)',
        cols: [
          { k: 'dim_f_n_length_box_fn', l: 'F/N LENGTH BOX (FN)' },
          { k: 'dim_f_n_length_pin_c', l: 'F/N Length Pin (C)' },
          { k: 'dim_box_f_n_od_a', l: 'Box F/N OD (A)' },
          { k: 'dim_pin_f_n_od_g', l: 'Pin F/N OD (G)' },
          { k: 'x_box_thread_condition', l: 'Box Thread Condition' },
          { k: 'dim_pin_thread_condition_id', l: 'Pin Thread Condition/ID' },
          { k: 'dim_box_id_clean_b', l: 'Box ID Clean (B)' },
          { k: 'dim_pin_srg', l: 'Pin SRG' },
          { k: 'dim_box_bore_back', l: 'Box Bore Back' },
          { k: 'dim_blade_taper_length_f', l: 'Blade Taper Length (F)' },
          { k: 'dim_mill_od_rough_smooth_d', l: 'Mill OD Rough/Smooth (D)' },
          { k: 'dim_gauge_area_length_e', l: 'Gauge Area Length {E}' },
          { k: 'x_blade_s_spiral_direction_l', l: 'Blade’s Spiral Direction L/R' },
          { k: 'dim_overall_length_l', l: 'Overall Length (L)' },
        ],
      },
      {
        g: 'CONNECTIONS / TORQUE',
        cols: [
          { k: 'x_box_connection_type_size', l: 'Box connection type/size' },
          { k: 'x_pin_connection_type_size', l: 'Pin connection type/size' },
          { k: 'dim_max_torque_ft_lb', l: 'Max torque (ft.lb)' },
          { k: 'dim_actual_torque_ft_lb', l: 'Actual torque (ft.lb)' },
        ],
      },
    ],
  },
  'Taper Mill Maintenance Inspection (FM-IR-36)': {
    hint: 'Per Premier form FM-IR-36 — Taper Mill Maintenance Inspection (FM-IR-36) (Master.xlsx).',
    groups: [
      {
        g: 'MEASUREMENT RECORD (IN)',
        cols: [
          { k: 'dim_f_n_length_pin_fn', l: 'F/N Length Pin (FN)' },
          { k: 'dim_maximum_mill_od_c', l: 'Maximum Mill OD ( C )' },
          { k: 'dim_f_n_pin_od_b', l: 'F/N Pin OD (B)' },
          { k: 'dim_minimum_mill_od_d', l: 'Minimum Mill OD (D)' },
          { k: 'dim_taper_length_e', l: 'Taper Length ( E )' },
          { k: 'dim_overall_length_l', l: 'Overall Length (L)' },
          { k: 'dim_pin_id_clean', l: 'Pin ID Clean' },
          { k: 'dim_pin_id_b', l: 'Pin ID (B)' },
          { k: 'x_pin_condition', l: 'Pin Condition' },
          { k: 'dim_hyd_ports_clean', l: 'Hyd. Ports Clean' },
          { k: 'dim_mill_od_rough_smooth', l: 'Mill OD Rough/Smooth' },
          { k: 'x_hardfacing_material', l: 'HardFacing Material' },
        ],
      },
      {
        g: 'CONNECTIONS / TORQUE',
        cols: [
          { k: 'x_box_connection_type_size', l: 'Box connection type/size' },
          { k: 'x_pin_connection_type_size', l: 'Pin connection type/size' },
          { k: 'dim_max_torque_ft_lb', l: 'Max torque (ft.lb)' },
          { k: 'dim_actual_torque_ft_lb', l: 'Actual torque (ft.lb)' },
        ],
      },
    ],
  },
  'SAQC Steering Mill Maintenance Inspection (FM-IR-37)': {
    hint: 'Per Premier form FM-IR-37 — SAQC Steering Mill Maintenance Inspection (FM-IR-37) (Master.xlsx).',
    groups: [
      {
        g: 'MEASUREMENT RECORD (IN)',
        cols: [
          { k: 'dim_l_length', l: 'L (Length)' },
          { k: 'dim_f_n_length', l: 'F/N Length' },
          { k: 'dim_mill_od_c_rough_smooth', l: 'Mill OD(C)(Rough/Smooth)' },
          { k: 'dim_box_od_a', l: 'Box OD (A)' },
          { k: 'dim_pin_tool_joint_od_e', l: 'Pin Tool Joint OD ( E )' },
          { k: 'dim_box_c_bore_dia', l: "Box C'Bore Dia." },
          { k: 'dim_pin_length', l: 'Pin Length' },
          { k: 'dim_box_c_bore_depth', l: "Box C'Bore Depth" },
          { k: 'x_pin_condition', l: 'Pin Condition' },
          { k: 'x_box_condition', l: 'Box Condition' },
          { k: 'dim_pin_id_g', l: 'Pin ID (G)' },
          { k: 'x_box_bd', l: 'Box BD' },
          { k: 'x_pin_bd', l: 'Pin BD' },
          { k: 'dim_bore_back_id', l: 'Bore Back ID' },
          { k: 'dim_srg_width', l: 'SRG Width' },
          { k: 'dim_bore_back_length', l: 'Bore Back Length' },
          { k: 'dim_srg_diameter', l: 'SRG Diameter' },
          { k: 'dim_crown_length_b', l: 'Crown Length (B)' },
          { k: 'dim_pin_tool_joint_length_d', l: 'Pin Tool Joint Length (D)' },
        ],
      },
      {
        g: 'CONNECTIONS / TORQUE',
        cols: [
          { k: 'x_box_connection_type_size', l: 'Box connection type/size' },
          { k: 'x_pin_connection_type_size', l: 'Pin connection type/size' },
          { k: 'dim_max_torque_ft_lb', l: 'Max torque (ft.lb)' },
          { k: 'dim_actual_torque_ft_lb', l: 'Actual torque (ft.lb)' },
        ],
      },
    ],
  },
  'SAQC Secondary Mill Maintenance Inspection (FM-IR-38)': {
    hint: 'Per Premier form FM-IR-38 — SAQC Secondary Mill Maintenance Inspection (FM-IR-38) (Master.xlsx).',
    groups: [
      {
        g: 'MEASUREMENT RECORD (IN)',
        cols: [
          { k: 'dim_l_length', l: 'L (Length)' },
          { k: 'dim_f_n_length', l: 'F/N Length' },
          { k: 'dim_mill_od_c_rough_smooth', l: 'Mill OD(C)(Rough/Smooth)' },
          { k: 'dim_box_od_a', l: 'Box OD (A)' },
          { k: 'dim_pin_tool_joint_od_e', l: 'Pin Tool Joint OD ( E )' },
          { k: 'dim_box_c_bore_dia', l: "Box C'Bore Dia." },
          { k: 'dim_pin_length', l: 'Pin Length' },
          { k: 'dim_box_c_bore_depth', l: "Box C'Bore Depth" },
          { k: 'x_pin_condition', l: 'Pin Condition' },
          { k: 'x_box_condition', l: 'Box Condition' },
          { k: 'dim_pin_id_g', l: 'Pin ID (G)' },
          { k: 'x_box_bd', l: 'Box BD' },
          { k: 'x_pin_bd', l: 'Pin BD' },
          { k: 'dim_bore_back_id', l: 'Bore Back ID' },
          { k: 'dim_srg_width', l: 'SRG Width' },
          { k: 'dim_bore_back_length', l: 'Bore Back Length' },
          { k: 'dim_srg_diameter', l: 'SRG Diameter' },
          { k: 'dim_crown_length_b', l: 'Crown Length (B)' },
          { k: 'dim_pin_tool_joint_length_d', l: 'Pin Tool Joint Length (D)' },
        ],
      },
      {
        g: 'CONNECTIONS / TORQUE',
        cols: [
          { k: 'x_box_connection_type_size', l: 'Box connection type/size' },
          { k: 'x_pin_connection_type_size', l: 'Pin connection type/size' },
          { k: 'dim_max_torque_ft_lb', l: 'Max torque (ft.lb)' },
          { k: 'dim_actual_torque_ft_lb', l: 'Actual torque (ft.lb)' },
        ],
      },
    ],
  },
  'Retrieval Hook Maintenance Inspection (FM-IR-39)': {
    hint: 'Per Premier form FM-IR-39 — Retrieval Hook Maintenance Inspection (FM-IR-39) (Master.xlsx).',
    groups: [
      {
        g: 'MEASUREMENT RECORD (IN)',
        cols: [
          { k: 'dim_l_length', l: 'L (Length)' },
          { k: 'dim_f_n_length', l: 'F/N Length' },
          { k: 'dim_id_b', l: 'ID (B)' },
          { k: 'dim_conn_od_a', l: 'Conn OD (A)' },
          { k: 'dim_hook_od_c', l: 'Hook OD ( C )' },
          { k: 'dim_box_c_bore_dia', l: "Box C'Bore Dia." },
          { k: 'x_bend_d', l: 'Bend (D)' },
          { k: 'dim_box_c_bore_depth', l: "Box C'Bore Depth" },
          { k: 'x_bend_h', l: 'Bend (H)' },
          { k: 'x_conn_condition', l: 'Conn. Condition' },
          { k: 'x_bend_f', l: 'Bend (F)' },
          { k: 'x_conn_bd', l: 'Conn. BD' },
          { k: 'x_bend_point_i', l: 'Bend Point (I)' },
          { k: 'dim_tool_joint_length', l: 'Tool Joint Length' },
          { k: 'x_nde', l: 'NDE' },
          { k: 'x_hook_area', l: 'Hook Area' },
          { k: 'x_upset_area', l: 'Upset Area' },
          { k: 'x_all_bend_area', l: 'All Bend Area' },
        ],
      },
      {
        g: 'CONNECTIONS / TORQUE',
        cols: [
          { k: 'x_box_connection_type_size', l: 'Box connection type/size' },
          { k: 'x_pin_connection_type_size', l: 'Pin connection type/size' },
          { k: 'dim_max_torque_ft_lb', l: 'Max torque (ft.lb)' },
          { k: 'dim_actual_torque_ft_lb', l: 'Actual torque (ft.lb)' },
        ],
      },
    ],
  },
  'Quickcut Lead Mill Maintenance Inspection (FM-IR-40)': {
    hint: 'Per Premier form FM-IR-40 — Quickcut Lead Mill Maintenance Inspection (FM-IR-40) (Master.xlsx).',
    groups: [
      {
        g: 'MEASUREMENT RECORD (IN)',
        cols: [
          { k: 'dim_f_n_length_e', l: 'F/N Length ( E )' },
          { k: 'dim_p_bore_length_f', l: "P' Bore Length (F)" },
          { k: 'dim_mill_od_a_surface_finish', l: 'Mill OD (A)/ Surface Finish' },
          { k: 'dim_box_od_c', l: 'Box OD ( C )' },
          { k: 'dim_pilot_od_b_surface_finish', l: 'Pilot OD (B) / Surface Finish' },
          { k: 'dim_overall_length', l: 'Overall Length' },
          { k: 'dim_accuset_sleeve_id_d', l: 'AccuSet™ Sleeve ID (D)' },
          { k: 'dim_box_c_bore_depth', l: "Box C'Bore Depth" },
          { k: 'dim_box_id_clean', l: 'Box ID Clean' },
          { k: 'dim_box_c_bore_dia', l: "Box C'Bore Dia." },
          { k: 'x_box_condition', l: 'Box Condition' },
          { k: 'dim_hyd_port_id', l: 'Hyd. Port ID' },
        ],
      },
      {
        g: 'CONNECTIONS / TORQUE',
        cols: [
          { k: 'x_box_connection_type_size', l: 'Box connection type/size' },
          { k: 'x_pin_connection_type_size', l: 'Pin connection type/size' },
          { k: 'dim_max_torque_ft_lb', l: 'Max torque (ft.lb)' },
          { k: 'dim_actual_torque_ft_lb', l: 'Actual torque (ft.lb)' },
        ],
      },
    ],
  },
  'Quickcut Flex Mill Maintenance Inspection (FM-IR-41)': {
    hint: 'Per Premier form FM-IR-41 — Quickcut Flex Mill Maintenance Inspection (FM-IR-41) (Master.xlsx).',
    groups: [
      {
        g: 'MEASUREMENT RECORD (IN)',
        cols: [
          { k: 'dim_l_length', l: 'L (Length)' },
          { k: 'dim_f_n_length', l: 'F/N Length' },
          { k: 'dim_mill_od_c_rough_smooth', l: 'Mill OD(C)(Rough/Smooth)' },
          { k: 'dim_box_od_a', l: 'Box OD (A)' },
          { k: 'dim_pin_tool_joint_od_e', l: 'Pin Tool Joint OD ( E )' },
          { k: 'dim_box_c_bore_depth', l: "Box C'Bore Depth" },
          { k: 'dim_pin_length', l: 'Pin Length' },
          { k: 'dim_box_c_bore_dia', l: "Box C'Bore Dia." },
          { k: 'dim_pin_id_g', l: 'Pin ID (G)' },
          { k: 'x_box_condition', l: 'Box Condition' },
          { k: 'x_pin_condition', l: 'Pin Condition' },
          { k: 'x_box_bd', l: 'Box BD' },
          { k: 'x_pin_bd', l: 'Pin BD' },
          { k: 'dim_bore_back_id', l: 'Bore Back ID' },
          { k: 'dim_srg_width', l: 'SRG Width' },
          { k: 'dim_bore_back_length', l: 'Bore Back Length' },
          { k: 'dim_srg_diameter', l: 'SRG Diameter' },
          { k: 'dim_crown_length_b', l: 'Crown Length (B)' },
          { k: 'dim_pin_tool_joint_length_d', l: 'Pin Tool Joint Length (D)' },
        ],
      },
      {
        g: 'CONNECTIONS / TORQUE',
        cols: [
          { k: 'x_box_connection_type_size', l: 'Box connection type/size' },
          { k: 'x_pin_connection_type_size', l: 'Pin connection type/size' },
          { k: 'dim_max_torque_ft_lb', l: 'Max torque (ft.lb)' },
          { k: 'dim_actual_torque_ft_lb', l: 'Actual torque (ft.lb)' },
        ],
      },
    ],
  },
  'MLS Window Mill Maintenance Inspection (FM-IR-42)': {
    hint: 'Per Premier form FM-IR-42 — MLS Window Mill Maintenance Inspection (FM-IR-42) (Master.xlsx).',
    groups: [
      {
        g: 'MEASUREMENT RECORD (IN)',
        cols: [
          { k: 'dim_f_n_length_fn', l: 'F/N Length (FN)' },
          { k: 'x_hard_facing_material', l: 'Hard Facing Material' },
          { k: 'dim_f_n_od_a', l: 'F/N OD (A)' },
          { k: 'dim_overall_length_l', l: 'Overall Length (L)' },
          { k: 'dim_pin_id_b', l: 'Pin ID (B)' },
          { k: 'dim_hyd_ports_clean', l: 'Hyd. Ports Clean' },
          { k: 'dim_mill_od_smooth_c', l: 'Mill OD Smooth ( C )' },
          { k: 'dim_mill_head_length_d', l: 'Mill Head Length (D)' },
          { k: 'dim_srg_width', l: 'SRG Width' },
          { k: 'dim_pin_id_clean', l: 'Pin ID Clean' },
          { k: 'dim_srg_diameter', l: 'SRG Diameter' },
          { k: 'x_pin_condition', l: 'Pin Condition' },
          { k: 'dim_mill_od_beveled_at_5', l: 'Mill OD Beveled at 5°' },
          { k: 'x_yes_no', l: 'YES/NO' },
          { k: 'dim_pin_length_e', l: 'Pin Length ( E )' },
        ],
      },
      {
        g: 'CONNECTIONS / TORQUE',
        cols: [
          { k: 'x_box_connection_type_size', l: 'Box connection type/size' },
          { k: 'x_pin_connection_type_size', l: 'Pin connection type/size' },
          { k: 'dim_max_torque_ft_lb', l: 'Max torque (ft.lb)' },
          { k: 'dim_actual_torque_ft_lb', l: 'Actual torque (ft.lb)' },
        ],
      },
    ],
  },
  'Flex Mandrel Maintenance Inspection (FM-IR-43)': {
    hint: 'Per Premier form FM-IR-43 — Flex Mandrel Maintenance Inspection (FM-IR-43) (Master.xlsx).',
    groups: [
      {
        g: 'MEASUREMENT RECORD (IN)',
        cols: [
          { k: 'dim_mandrel_total_length_a', l: 'Mandrel Total Length (A)' },
          { k: 'x_box_condition', l: 'Box Condition' },
          { k: 'dim_flex_section_length_b', l: 'Flex Section Length (B)' },
          { k: 'dim_box_id_clean', l: 'Box ID Clean' },
          { k: 'dim_mandrel_id_c', l: 'Mandrel ID ( C )' },
          { k: 'x_box_bd', l: 'Box BD' },
          { k: 'dim_flex_section_od_d', l: 'Flex Section OD (D)' },
          { k: 'dim_box_c_bore_diameter', l: "Box C'Bore Diameter" },
          { k: 'dim_tj_length_box_e', l: 'TJ Length Box ( E )' },
          { k: 'dim_box_c_bore_depth', l: "Box C'Bore Depth" },
          { k: 'dim_tj_od_box_f', l: 'TJ OD Box (F)' },
          { k: 'x_pin_condition', l: 'Pin Condition' },
          { k: 'dim_tj_length_pin_g', l: 'TJ Length Pin (G)' },
          { k: 'x_pin_bd', l: 'Pin BD' },
          { k: 'dim_tj_od_pin_h', l: 'TJ OD Pin (H)' },
          { k: 'dim_srg_width', l: 'SRG Width' },
          { k: 'x_tj_upset_s_mpi', l: 'TJ Upset(s) (MPI)' },
          { k: 'dim_srg_diameter', l: 'SRG Diameter' },
          { k: 'x_tube_condition', l: 'Tube Condition' },
          { k: 'dim_boreback_id', l: 'Boreback ID' },
          { k: 'x_tube_scoring_gouges_y_n', l: 'Tube Scoring, Gouges Y/N' },
          { k: 'dim_boreback_length', l: 'Boreback Length' },
        ],
      },
      {
        g: 'CONNECTIONS / TORQUE',
        cols: [
          { k: 'x_box_connection_type_size', l: 'Box connection type/size' },
          { k: 'x_pin_connection_type_size', l: 'Pin connection type/size' },
          { k: 'dim_max_torque_ft_lb', l: 'Max torque (ft.lb)' },
          { k: 'dim_actual_torque_ft_lb', l: 'Actual torque (ft.lb)' },
        ],
      },
    ],
  },
  'Box Tap / Die Collar Maintenance Inspection (FM-IR-44)': {
    hint: 'Per Premier form FM-IR-44 — Box Tap / Die Collar Maintenance Inspection (FM-IR-44) (Master.xlsx).',
    groups: [
      {
        g: 'MEASUREMENT RECORD (IN)',
        cols: [
          { k: 'dim_f_n_length_box_fn', l: 'F/N Length Box (FN)' },
          { k: 'dim_cut_lip_length_e', l: 'Cut Lip Length ( E )' },
          { k: 'dim_f_n_box_od_a', l: 'F/N Box OD (A)' },
          { k: 'x_maximum_catch_c', l: 'Maximum Catch ( C )' },
          { k: 'dim_box_id_clean_b', l: 'Box ID Clean (B)' },
          { k: 'x_minimum_catch_d', l: 'Minimum Catch (D)' },
          { k: 'x_box_thread_condition', l: 'Box Thread Condition' },
          { k: 'dim_overall_length_l', l: 'Overall Length (L)' },
          { k: 'x_no_of_water_courses', l: 'No. of Water Courses' },
          { k: 'x_l_r_hand_thread', l: 'L/R Hand Thread' },
        ],
      },
      {
        g: 'CONNECTIONS / TORQUE',
        cols: [
          { k: 'x_box_connection_type_size', l: 'Box connection type/size' },
          { k: 'x_pin_connection_type_size', l: 'Pin connection type/size' },
          { k: 'dim_max_torque_ft_lb', l: 'Max torque (ft.lb)' },
          { k: 'dim_actual_torque_ft_lb', l: 'Actual torque (ft.lb)' },
        ],
      },
    ],
  },
  'String Stabilizer Inspection (FM-IR-13)': {
    hint: 'Per Premier form FM-IR-13 — String Stabilizer (Pin × Box) inspection (Master.xlsx).',
    groups: [
      {
        g: 'PIN (UP) CONNECTION',
        cols: [
          { k: 'x_connection_type', l: 'Connection type' },
          { k: 'dim_od_d', l: 'OD (D)' },
          { k: 'dim_pin_id_e', l: 'Pin ID (E)' },
          { k: 'dim_srg_dia_e1', l: 'SRG dia (E1)' },
          { k: 'dim_srg_width_e2', l: 'SRG width (E2)' },
          { k: 'dim_pin_bevel_dia_g2', l: 'Pin bevel dia (G2)' },
          { k: 'dim_pin_length_i', l: 'Pin length (I)' },
          { k: 'dim_bsr', l: 'BSR' },
          { k: 'x_visual_condition', l: 'Visual condition' },
        ],
      },
      {
        g: 'BOX (DOWN) CONNECTION',
        cols: [
          { k: 'x_connection_type_2', l: 'Connection type' },
          { k: 'dim_box_od_d', l: 'Box OD (D)' },
          { k: 'dim_box_bevel_dia_g', l: 'Box bevel dia (G)' },
          { k: 'dim_floatbore_length_j', l: 'Floatbore length (J)' },
          { k: 'dim_floatbore_dia_r', l: 'Floatbore dia (R)' },
          { k: 'dim_c_bore_dia_c', l: 'C.Bore dia (C)' },
          { k: 'dim_c_bore_depth_d', l: 'C.Bore depth (D)' },
          { k: 'dim_bsr_2', l: 'BSR' },
          { k: 'x_visual_condition_2', l: 'Visual condition' },
        ],
      },
      {
        g: 'BODY',
        cols: [
          { k: 'dim_tong_space_a', l: 'Tong space (A)' },
          { k: 'dim_bore_diameter_e', l: 'Bore diameter (E)' },
          { k: 'dim_fishneck_length_b', l: 'Fishneck length (B)' },
          { k: 'dim_make_up_length_c', l: 'Make-up length (C)' },
          { k: 'dim_blade_crown_length', l: 'Blade / crown length' },
          { k: 'dim_measured_blade_od_f', l: 'Measured blade OD (F)' },
          { k: 'x_hardfacing_condition', l: 'Hardfacing condition' },
        ],
      },
      {
        g: 'IN-PROCESS NDT',
        cols: [
          { k: 'dim_full_body_mpi', l: 'Full body MPI' },
          { k: 'x_connections_blacklight', l: 'Connections blacklight' },
          { k: 'x_mpi_after_wash_off_redress', l: 'MPI after wash-off / redress' },
        ],
      },
    ],
  },
  'Near-Bit Stabilizer Inspection (FM-IR-18)': {
    hint: 'Per Premier form FM-IR-18 — Near-Bit Stabilizer (Box × Box) inspection (Master.xlsx).',
    groups: [
      {
        g: 'BOX (UP) CONNECTION',
        cols: [
          { k: 'x_connection_type', l: 'Connection type' },
          { k: 'dim_box_od_d', l: 'Box OD (D)' },
          { k: 'dim_box_bevel_dia_g', l: 'Box bevel dia (G)' },
          { k: 'dim_c_bore_dia_c', l: 'C.Bore dia (C)' },
          { k: 'dim_c_bore_depth_d', l: 'C.Bore depth (D)' },
          { k: 'dim_boreback_cyl_dia_f1', l: 'Boreback cyl dia (F1)' },
          { k: 'dim_boreback_cyl_length_f2', l: 'Boreback cyl length (F2)' },
          { k: 'dim_bsr', l: 'BSR' },
          { k: 'x_visual_condition', l: 'Visual condition' },
        ],
      },
      {
        g: 'BOX (DOWN) CONNECTION',
        cols: [
          { k: 'x_connection_type_2', l: 'Connection type' },
          { k: 'dim_box_od_d_2', l: 'Box OD (D)' },
          { k: 'dim_box_bevel_dia_g_2', l: 'Box bevel dia (G)' },
          { k: 'dim_floatbore_length_j', l: 'Floatbore length (J)' },
          { k: 'dim_floatbore_dia_r', l: 'Floatbore dia (R)' },
          { k: 'dim_c_bore_dia_c_2', l: 'C.Bore dia (C)' },
          { k: 'dim_c_bore_depth_d_2', l: 'C.Bore depth (D)' },
          { k: 'dim_bsr_2', l: 'BSR' },
          { k: 'x_visual_condition_2', l: 'Visual condition' },
        ],
      },
      {
        g: 'BODY',
        cols: [
          { k: 'dim_tong_space_a', l: 'Tong space (A)' },
          { k: 'dim_bore_diameter_e', l: 'Bore diameter (E)' },
          { k: 'dim_fishneck_length_b', l: 'Fishneck length (B)' },
          { k: 'dim_make_up_length_c', l: 'Make-up length (C)' },
          { k: 'dim_blade_crown_length', l: 'Blade / crown length' },
          { k: 'dim_measured_blade_od_f', l: 'Measured blade OD (F)' },
          { k: 'x_hardfacing_condition', l: 'Hardfacing condition' },
        ],
      },
      {
        g: 'IN-PROCESS NDT',
        cols: [
          { k: 'dim_full_body_mpi', l: 'Full body MPI' },
          { k: 'x_connections_blacklight_box', l: 'Connections blacklight (box & box)' },
          { k: 'x_mpi_after_wash_off_redress', l: 'MPI after wash-off / redress' },
        ],
      },
    ],
  },
  'Eddy Current Inspection Report': {
    hint: 'Eddy Current Inspection Report per Master.xlsx — instrument settings recorded per row / header.',
    groups: [
      {
        g: 'TEST SETUP',
        cols: [
          { k: 'x_instrument', l: 'Instrument' },
          { k: 'x_probe_frequency', l: 'Probe / frequency' },
          { k: 'x_sensitivity', l: 'Sensitivity' },
          { k: 'x_phase_angle_gain', l: 'Phase angle / gain' },
          { k: 'x_surface_condition', l: 'Surface condition' },
        ],
      },
      {
        g: 'RESULTS',
        cols: [
          { k: 'x_area_inspected', l: 'Area inspected' },
          { k: 'x_indication_finding', l: 'Indication / finding' },
          { k: 'x_location', l: 'Location' },
          { k: 'x_result', l: 'Result' },
        ],
      },
    ],
  },
  'Ultrasonic Inspection Report (Flaw Detection)': {
    hint: 'Ultrasonic Inspection Report per Master.xlsx — shear/compression scanning results.',
    groups: [
      {
        g: 'TEST SETUP',
        cols: [
          { k: 'x_instrument', l: 'Instrument' },
          { k: 'x_probe_freq_size_angle', l: 'Probe (freq/size/angle)' },
          { k: 'x_range', l: 'Range' },
          { k: 'x_sensitivity', l: 'Sensitivity' },
          { k: 'x_couplant', l: 'Couplant' },
          { k: 'x_calibration_block', l: 'Calibration block' },
        ],
      },
      {
        g: 'RESULTS',
        cols: [
          { k: 'x_area_scanned', l: 'Area scanned' },
          { k: 'x_reflector_indication', l: 'Reflector / indication' },
          { k: 'dim_depth_location', l: 'Depth / location' },
          { k: 'x_result', l: 'Result' },
        ],
      },
    ],
  },
  'Ultrasonic Wall Thickness Measurement Record': {
    hint: 'Ultrasonic Wall Thickness Measurement Record Sheet per Master.xlsx — five points per spot, minimum governs.',
    groups: [
      { g: 'SECTION', cols: [{ k: 'x_section_spot_location', l: 'Section / spot location' }] },
      {
        g: 'READINGS',
        cols: [
          { k: 'x_point_1', l: 'Point 1' },
          { k: 'x_point_2', l: 'Point 2' },
          { k: 'x_point_3', l: 'Point 3' },
          { k: 'x_point_4', l: 'Point 4' },
          { k: 'x_point_5', l: 'Point 5' },
          { k: 'dim_min_thickness', l: 'Min. thickness' },
          { k: 'dim_nominal_wall', l: 'Nominal wall' },
          { k: 'dim_rem_wall', l: 'Rem. wall %' },
        ],
      },
    ],
  },
  'Hardness Testing Report (FM-IR-10)': {
    hint: 'Hardness Testing Report Sheet per Premier form FM-IR-10 — Brinell readings at four clock positions, top/middle/bottom (Master.xlsx).',
    groups: [
      {
        g: 'TOP (HB)',
        cols: [
          { k: 'x_a_000', l: 'A 000°' },
          { k: 'x_b_090', l: 'B 090°' },
          { k: 'x_c_180', l: 'C 180°' },
          { k: 'x_d_270', l: 'D 270°' },
          { k: 'x_average', l: 'Average' },
        ],
      },
      {
        g: 'MIDDLE (HB)',
        cols: [
          { k: 'x_a_000_2', l: 'A 000°' },
          { k: 'x_b_090_2', l: 'B 090°' },
          { k: 'x_c_180_2', l: 'C 180°' },
          { k: 'x_d_270_2', l: 'D 270°' },
          { k: 'x_average_2', l: 'Average' },
        ],
      },
      {
        g: 'BOTTOM (HB)',
        cols: [
          { k: 'x_a_000_3', l: 'A 000°' },
          { k: 'x_b_090_3', l: 'B 090°' },
          { k: 'x_c_180_3', l: 'C 180°' },
          { k: 'x_d_270_3', l: 'D 270°' },
          { k: 'x_average_3', l: 'Average' },
        ],
      },
    ],
  },
  'Dye Penetrant Testing (DPT) Report': {
    hint: 'Dye Penetrant Testing report per Premier DPT inspection format (Master.xlsx).',
    groups: [
      {
        g: 'METHOD',
        cols: [
          { k: 'x_penetrant_type', l: 'Penetrant type' },
          { k: 'x_developer', l: 'Developer' },
          { k: 'x_dwell_time', l: 'Dwell time' },
        ],
      },
      {
        g: 'RESULTS',
        cols: [
          { k: 'x_area_inspected', l: 'Area inspected' },
          { k: 'x_indication_finding', l: 'Indication / finding' },
          { k: 'x_location', l: 'Location' },
          { k: 'x_result', l: 'Result' },
        ],
      },
    ],
  },
  'Handling Tool MPI Report': {
    hint: 'Handling tool magnetic particle inspection report (per ASTM E-709 / API Spec 7, RP 7G) — one row per inspection point (Master.xlsx).',
    groups: [
      {
        g: 'MPI POINTS',
        cols: [
          { k: 'x_inspection_point', l: 'Inspection point' },
          { k: 'x_indication', l: 'Indication' },
          { k: 'x_result', l: 'Result' },
        ],
      },
    ],
  },
  'Annular BOP Piston Inspection Report': {
    hint: 'Annular piston inspection per Premier format (Master.xlsx).',
    groups: [
      {
        g: 'DIMENSIONS',
        cols: [
          { k: 'dim_piston_od', l: 'Piston OD' },
          { k: 'dim_piston_id', l: 'Piston ID' },
          { k: 'dim_height', l: 'Height' },
          { k: 'dim_seal_groove_dia', l: 'Seal groove dia' },
          { k: 'dim_seal_groove_width', l: 'Seal groove width' },
        ],
      },
      {
        g: 'CONDITION',
        cols: [
          { k: 'x_visual_condition', l: 'Visual condition' },
          { k: 'x_mpi_result', l: 'MPI result' },
          { k: 'x_sealing_surface_condition', l: 'Sealing surface condition' },
        ],
      },
    ],
  },
  'Hydraulic Drilling Jar Inspection Report': {
    hint: 'Hydraulic drilling jar inspection per DS-1 Vol 4 & client specs (Master.xlsx REVISE FORMAT).',
    groups: [
      {
        g: 'DIMENSIONS',
        cols: [
          { k: 'dim_od', l: 'OD' },
          { k: 'dim_id', l: 'ID' },
          { k: 'dim_fishneck_od', l: 'Fishneck OD' },
          { k: 'dim_fishneck_length', l: 'Fishneck length' },
          { k: 'dim_overall_length', l: 'Overall length' },
          { k: 'x_stroke', l: 'Stroke' },
        ],
      },
      {
        g: 'CONNECTIONS',
        cols: [
          { k: 'x_top_conn_condition', l: 'Top conn. & condition' },
          { k: 'x_bottom_conn_condition', l: 'Bottom conn. & condition' },
        ],
      },
      {
        g: 'TESTS',
        cols: [
          { k: 'dim_full_length_drift', l: 'Full length drift' },
          { k: 'x_mpi_blacklight_connections', l: 'MPI blacklight connections' },
          { k: 'dim_mpi_full_body', l: 'MPI full body' },
          { k: 'x_function_pull_test', l: 'Function / pull test' },
        ],
      },
    ],
  },
  'Certificate of Load / Proof Load Test & Thorough Examination': {
    hint: 'Certificate of Load / Proof Load Test & Thorough Examination — loose lifting gear & appliances (Master.xlsx).',
    groups: [
      {
        g: 'ITEM',
        cols: [
          { k: 'x_description_of_item', l: 'Description of item' },
          { k: 'dim_swl_ton', l: 'SWL (ton)' },
        ],
      },
      {
        g: 'TEST',
        cols: [
          { k: 'x_mpi_dpt', l: 'MPI / DPT' },
          { k: 'x_load_test_ton', l: 'Load test (ton)' },
          { k: 'x_span_mm', l: 'Span (mm)' },
          { k: 'x_deflection_mm', l: 'Deflection (mm)' },
        ],
      },
      {
        g: 'DATES',
        cols: [
          { k: 'x_date_of_load_test', l: 'Date of load test' },
          { k: 'x_load_test_due', l: 'Load test due' },
          { k: 'x_visual_mpi_exam_date', l: 'Visual/MPI exam date' },
          { k: 'x_visual_mpi_due', l: 'Visual/MPI due' },
        ],
      },
    ],
  },
  'Lifting Gear Thorough Inspection Report (HS5001)': {
    hint: 'Lifting gear / lifting appliances / lifting tackles thorough inspection report (Master.xlsx HS5001).',
    groups: [
      {
        g: 'ITEM',
        cols: [
          { k: 'x_description_of_item', l: 'Description of item' },
          { k: 'dim_id_serial', l: 'ID / serial' },
          { k: 'dim_swl_wll', l: 'SWL / WLL' },
          { k: 'x_manufacturer_cert', l: 'Manufacturer cert' },
        ],
      },
      {
        g: 'EXAMINATION',
        cols: [
          { k: 'x_visual', l: 'Visual' },
          { k: 'x_mpi_ndt', l: 'MPI / NDT' },
          { k: 'x_function', l: 'Function' },
          { k: 'x_result', l: 'Result' },
          { k: 'x_next_due', l: 'Next due' },
        ],
      },
    ],
  },
  'Certificate of Pressure Witness Test': {
    hint: 'Certificate of Pressure Witness Test per Premier format (Master.xlsx).',
    groups: [
      {
        g: 'TEST',
        cols: [
          { k: 'x_item_assembly', l: 'Item / assembly' },
          { k: 'x_test_medium', l: 'Test medium' },
          { k: 'x_test_pressure_psi', l: 'Test pressure (psi)' },
          { k: 'x_hold_time_min', l: 'Hold time (min)' },
          { k: 'x_gauge_chart_no', l: 'Gauge / chart no.' },
          { k: 'x_result', l: 'Result' },
        ],
      },
    ],
  },
  'API RP 4G Annex A — Cat III/IV Visual Field Inspection (Mast & Substructure)': {
    hint: 'Category III/IV Visual Field Inspection Form from API RP 4G 4th Edition, Annex A (Master.xlsx).',
    groups: [
      {
        g: 'COMPONENT',
        cols: [
          { k: 'x_component_area', l: 'Component / area' },
          { k: 'x_category_i_iv', l: 'Category (I–IV)' },
          { k: 'x_condition', l: 'Condition' },
          { k: 'x_finding_deficiency', l: 'Finding / deficiency' },
          { k: 'x_corrective_action', l: 'Corrective action' },
        ],
      },
    ],
  },
  'API RP 4G Annex B — Cat III/IV Visual Field Inspection (Derrick)': {
    hint: 'Category III/IV Visual Field Inspection Form from API RP 4G 4th Edition, Annex B (Master.xlsx).',
    groups: [
      {
        g: 'COMPONENT',
        cols: [
          { k: 'x_component_area', l: 'Component / area' },
          { k: 'x_category_i_iv', l: 'Category (I–IV)' },
          { k: 'x_condition', l: 'Condition' },
          { k: 'x_finding_deficiency', l: 'Finding / deficiency' },
          { k: 'x_corrective_action', l: 'Corrective action' },
        ],
      },
    ],
  },
  'API RP 4G Annex C — Cat III/IV Visual Field Inspection (Mast (Cantilever))': {
    hint: 'Category III/IV Visual Field Inspection Form from API RP 4G 4th Edition, Annex C (Master.xlsx).',
    groups: [
      {
        g: 'COMPONENT',
        cols: [
          { k: 'x_component_area', l: 'Component / area' },
          { k: 'x_category_i_iv', l: 'Category (I–IV)' },
          { k: 'x_condition', l: 'Condition' },
          { k: 'x_finding_deficiency', l: 'Finding / deficiency' },
          { k: 'x_corrective_action', l: 'Corrective action' },
        ],
      },
    ],
  },
  'API RP 4G Annex D — Cat III/IV Visual Field Inspection (Substructure)': {
    hint: 'Category III/IV Visual Field Inspection Form from API RP 4G 4th Edition, Annex D (Master.xlsx).',
    groups: [
      {
        g: 'COMPONENT',
        cols: [
          { k: 'x_component_area', l: 'Component / area' },
          { k: 'x_category_i_iv', l: 'Category (I–IV)' },
          { k: 'x_condition', l: 'Condition' },
          { k: 'x_finding_deficiency', l: 'Finding / deficiency' },
          { k: 'x_corrective_action', l: 'Corrective action' },
        ],
      },
    ],
  },
  'Drop Objects Checklist': {
    hint: 'Drop Objects Checklist of rig per Premier DROPS format (Master.xlsx).',
    groups: [
      {
        g: 'CHECKLIST',
        cols: [
          { k: 'x_zone_area', l: 'Zone / area' },
          { k: 'x_item', l: 'Item' },
          { k: 'x_secured', l: 'Secured?' },
          { k: 'x_secondary_retention', l: 'Secondary retention' },
          { k: 'x_condition', l: 'Condition' },
          { k: 'x_action_required', l: 'Action required' },
        ],
      },
    ],
  },
  'Drop Object Survey — Mast': {
    hint: 'Drop Object Survey Report — mast zones (Master.xlsx).',
    groups: [
      {
        g: 'SURVEY',
        cols: [
          { k: 'x_zone', l: 'Zone' },
          { k: 'x_item', l: 'Item' },
          { k: 'x_primary_fixing', l: 'Primary fixing' },
          { k: 'x_secondary_retention', l: 'Secondary retention' },
          { k: 'x_condition', l: 'Condition' },
          { k: 'x_risk_level', l: 'Risk level' },
          { k: 'x_recommendation', l: 'Recommendation' },
        ],
      },
    ],
  },
  'Drop Object Survey — Monkey Board': {
    hint: 'Drop Object Survey Report — monkey board (Master.xlsx).',
    groups: [
      {
        g: 'SURVEY',
        cols: [
          { k: 'x_zone', l: 'Zone' },
          { k: 'x_item', l: 'Item' },
          { k: 'x_primary_fixing', l: 'Primary fixing' },
          { k: 'x_secondary_retention', l: 'Secondary retention' },
          { k: 'x_condition', l: 'Condition' },
          { k: 'x_risk_level', l: 'Risk level' },
          { k: 'x_recommendation', l: 'Recommendation' },
        ],
      },
    ],
  },
  'Failed Items List (DROPS Appendix D)': {
    hint: 'Failed items of rig — DROPS survey Appendix D (Master.xlsx).',
    groups: [
      {
        g: 'FAILED ITEMS',
        cols: [
          { k: 'x_description_location', l: 'Description / location' },
          { k: 'x_date_of_survey', l: 'Date of survey' },
          { k: 'x_findings', l: 'Findings' },
          { k: 'x_recommendation', l: 'Recommendation' },
          { k: 'x_risk_level', l: 'Risk level' },
          { k: 'x_pic_book_serial', l: 'Pic book serial' },
          { k: 'x_action_by', l: 'Action by' },
        ],
      },
    ],
  },
  'Failed Items Observation Report (Appendix B)': {
    hint: 'Observation of failed items — DROPS Appendix B (Master.xlsx).',
    groups: [
      {
        g: 'OBSERVATIONS',
        cols: [
          { k: 'x_item', l: 'Item' },
          { k: 'x_observation', l: 'Observation' },
          { k: 'x_risk_level', l: 'Risk level' },
          { k: 'x_recommendation', l: 'Recommendation' },
          { k: 'x_action_by', l: 'Action by' },
        ],
      },
    ],
  },
  'Deviation Report': {
    hint: 'Deviation report per Master.xlsx Table 1 format.',
    groups: [
      {
        g: 'DEVIATION',
        cols: [
          { k: 'x_deviation_description', l: 'Deviation description' },
          { k: 'x_requirement_standard', l: 'Requirement / standard' },
          { k: 'x_root_cause', l: 'Root cause' },
          { k: 'x_disposition', l: 'Disposition' },
          { k: 'x_approved_by', l: 'Approved by' },
        ],
      },
    ],
  },
};
Object.assign(SCHEMAS, MASTER_SCHEMAS);
/* The wall thickness record is not offered on the Detailed Report page any
   more. Its schema stays in SCHEMAS: a report already filed under that type
   still has to open with the columns it was written with. */
export const SCHEMA_CATS = Object.assign(
  { 'General (built-in)': Object.keys(SCHEMAS).filter((k) => !MASTER_SCHEMAS[k]) },
  {
    'Drill String & Tubulars': [
      'Drill Collar Inspection (FM-IR-06, DS-1 / RP 7G-2)',
      'Non-Magnetic Drilling Tools Inspection (FM-IR-70)',
      'Drill Pipe / PTISCOPE Tally Inspection (FM-IR-7)',
      'Heavy-Weight Drill Pipe Inspection (FM-IR-11)',
      'Tubing / PTI Scope (EMI) Tally Inspection (FM-IR-19)',
      'Casing / Tubing Inspection Summary',
      'Casing / Tubing Inspection Tally Report',
    ],
    'Drilling Tools & Crossovers': [
      'Drilling Tools Crossover PIN × PIN (FM-IR-16)',
      'Drilling Tools Crossover BOX × BOX (FM-IR-17)',
      'Drilling Tools Crossover PIN × BOX (FM-IR-60)',
    ],
    'Fishing & Specialty Tools': [
      'Overshot Series 70 Inspection (FM-IR-21)',
      'Cutter Outside (External) Mechanical Inspection (FM-IR-22)',
      'Overshot Series 150 Inspection (FM-IR-23)',
      'Junk Basket Boot / Welded Sleeve Style Inspection (FM-IR-24)',
      'Reverse Circulation Junk Basket (RCJB) Inspection (FM-IR-25)',
      'Magnet Fishing Inspection (FM-IR-26)',
      'Magnet Fishing Guide Cutlip Inspection (FM-IR-27)',
      'Magnet Fishing Guide Cutlip Inspection (FM-IR-28)',
      'Safety Joint, Rotary Type Inspection (FM-IR-29)',
      'Mill Bladed Junk Inspection (FM-IR-30)',
      'Overshot Guide Oversized Inspection (FM-IR-31)',
      'Magnetic Fishing Inspection (FM-IR-32)',
      'Grapple, Segment Type ITCO Spear Inspection (FM-IR-33)',
      'Grapple, One Piece Type ITCO Spear Inspection (FM-IR-34)',
      'Magnet Fishing Guide Cutlip Inspection (FM-IR-45)',
      'Mill Pilot Custom Cut w/ Bottom Connection Inspection (FM-IR-46)',
      'Overshot Extension Inspection (FM-IR-47)',
      'Overshot Hollow Mill Insert Inspection (FM-IR-48)',
      'Shoe Washover, Type A–K Inspection (FM-IR-49)',
      'Rope Spear, Crankshaft Type Inspection (FM-IR-50)',
      'Rope Spear, Straight Type Inspection (FM-IR-51)',
      'Spear ITCO Style Flush Mandrel Inspection (FM-IR-52)',
      'Spear Packoff Assembly Inspection (FM-IR-53)',
      'Sub Drive Triple Bushing Connector (Canfield) Inspection (FM-IR-54)',
      'Sub Drive Washover Top Sub Inspection (FM-IR-55)',
      'Block Lead Impression Style Inspection (FM-IR-56)',
      'Shoe Washover, Poor Boy Style Inspection (FM-IR-57)',
      'Sub Crossover Box × Box API Inspection (FM-IR-58)',
      'Sub Crossover Box × Box with Fishneck API Inspection (FM-IR-59)',
      'Crossover Pin × Pin with Fishing Neck API Inspection (FM-IR-61)',
      'Washover Pipe FJWP Inspection (FM-IR-62)',
      'Crossover Pin × Pin API Inspection (FM-IR-63)',
    ],
    'Milling & Stabilizer Maintenance': [
      'Watermelon Mill Maintenance Inspection (FM-IR-35)',
      'Taper Mill Maintenance Inspection (FM-IR-36)',
      'SAQC Steering Mill Maintenance Inspection (FM-IR-37)',
      'SAQC Secondary Mill Maintenance Inspection (FM-IR-38)',
      'Retrieval Hook Maintenance Inspection (FM-IR-39)',
      'Quickcut Lead Mill Maintenance Inspection (FM-IR-40)',
      'Quickcut Flex Mill Maintenance Inspection (FM-IR-41)',
      'MLS Window Mill Maintenance Inspection (FM-IR-42)',
      'Flex Mandrel Maintenance Inspection (FM-IR-43)',
      'Box Tap / Die Collar Maintenance Inspection (FM-IR-44)',
      'String Stabilizer Inspection (FM-IR-13)',
      'Near-Bit Stabilizer Inspection (FM-IR-18)',
    ],
    'NDT & Test Methods': [
      'Eddy Current Inspection Report',
      'Ultrasonic Inspection Report (Flaw Detection)',
      'Hardness Testing Report (FM-IR-10)',
      'Dye Penetrant Testing (DPT) Report',
      'Handling Tool MPI Report',
      'Annular BOP Piston Inspection Report',
      'Hydraulic Drilling Jar Inspection Report',
    ],
    'Lifting & Certification': [
      'Certificate of Load / Proof Load Test & Thorough Examination',
      'Lifting Gear Thorough Inspection Report (HS5001)',
      'Certificate of Pressure Witness Test',
    ],
    'Rig Structure & DROPS': [
      'API RP 4G Annex A — Cat III/IV Visual Field Inspection (Mast & Substructure)',
      'API RP 4G Annex B — Cat III/IV Visual Field Inspection (Derrick)',
      'API RP 4G Annex C — Cat III/IV Visual Field Inspection (Mast (Cantilever))',
      'API RP 4G Annex D — Cat III/IV Visual Field Inspection (Substructure)',
      'Drop Object Survey (FM-IR-71)',
      'Deviation Report',
    ],
  },
);
export function irTypeOptions(sel) {
  return Object.entries(SCHEMA_CATS).map(([cat, list], i) => (
    <optgroup key={i} label={cat}>
      {list.map((t, i) => (
        <option key={i} selected={t === sel}>
          {t}
        </option>
      ))}
    </optgroup>
  ));
}

/* An empty report. One function, so a reload, "New report" and the first
   visit of the day all start from exactly the same thing. */
export function irBlank() {
  return { type: 'NDT \u2014 MPI', fields: {}, items: [], eq: [], photos: [], id: null };
}
export let IR = irBlank();
// A report saved under a type that has since been retired still opens: the
// table falls back to the first schema that does exist.
export function irSchema() {
  return SCHEMAS[IR.type] || SCHEMAS['NDT \u2014 MPI'] || SCHEMAS[Object.keys(SCHEMAS)[0]];
}
/* The report number stays a plain running count — 1, 2, 3 — because that is
   what goes on the certificate. The inspector's employee code is recorded on
   the report too (irStampEmp), but only behind the scenes: it never shows on
   the form and never prints, it is there so the server can tell two
   inspectors' offline reports apart when they sync. */
export function irEmpCode() {
  return typeof SESSION !== 'undefined' && SESSION && SESSION.user ? String(SESSION.user).trim() : '';
}
export function irStampEmp() {
  const c = irEmpCode();
  if (c && !IR.fields.empCode) IR.fields.empCode = c;
  /* The name that prints as the inspector, stamped the same way and for
     the same reason: it is who wrote this, recorded at the time rather
     than worked out later. Into a blank box only, so reopening somebody
     else's report never signs it over to the reader. */
  if (!IR.fields.insp) IR.fields.insp = irInspName();
}

/* Other files change these through here: an import is read-only. */
export function set_IR(v) {
  return (IR = v);
}

/* Runs once the page is on screen (see src/legacy.js). */
export function setup() {
  /* The calibration lab's certificates. A schema each, so the picker and
   the library know them, but added after the categories are built - they
   belong under their own heading, not under General. They print through
   calDoc, not the results grid. */
  if (typeof CAL_TYPE_LIST !== 'undefined') {
    CAL_TYPE_LIST.forEach((t) => {
      SCHEMAS[t] = {
        hint: 'Calibration certificate (' + CAL_TYPES[t].form.split('|')[0].replace('Form ', '').trim() + ').',
        groups: [],
      };
    });
    SCHEMA_CATS['Calibration Certificates'] = CAL_TYPE_LIST.slice();
  }
}
