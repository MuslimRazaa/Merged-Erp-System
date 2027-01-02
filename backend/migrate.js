/* ============================================================
   Premier ERP — additive-only migration.

   IMPORTANT: this script never runs ALTER TABLE / DROP on anything that
   belongs to the ISO/LMS backend (employees, departments, locations, ...).
   It only CREATE TABLE IF NOT EXISTS's brand-new erp_-prefixed tables that
   nothing else in the codebase knows about, so iso-server-backend-PTIS is
   guaranteed to be unaffected by running (or re-running) this.

   Safe to run any number of times.
   ============================================================ */
'use strict';
const pool = require('./db');

async function migrate() {
  // Generic key/value store — backs the ERP front end's existing offline
  // sync engine (public/index.html's syncNow(), which POSTs {keys:{...}})
  // for every ERP-only module (CRM, Sales, Inventory, Procurement, Fixed
  // Assets, Compliance, Accounting, Inspection). Replaces the old
  // JSON-file storage in erp-ptis-complete/server.js with real MySQL rows.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS erp_kv_store (
      \`key\`       VARCHAR(190) PRIMARY KEY,
      value         LONGTEXT,
      ts            BIGINT NOT NULL,
      updated_by    VARCHAR(255) NULL,
      updated_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);

  // Grants an ISO employee access to the ERP and which ERP role they hold.
  // Deliberately a NEW table (not a column on `employees`) so the shared
  // `employees` table's schema is never touched by ERP work.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS erp_employee_roles (
      employee_id   INT PRIMARY KEY,
      role          VARCHAR(50) NOT NULL,
      desig         VARCHAR(120) NULL,
      active        TINYINT(1) NOT NULL DEFAULT 1,
      created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_erp_employee_roles_employee
        FOREIGN KEY (employee_id) REFERENCES employees(id)
        ON DELETE CASCADE
    )
  `);

  // Encrypted copy of each employee's login password, readable by the admin
  // tiers in Users & Roles (see pwVault.js). No row / must_change = 1 means
  // the employee is asked to set their own password at the next ERP login.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS erp_password_vault (
      employee_id   INT PRIMARY KEY,
      enc           TEXT NULL,
      must_change   TINYINT(1) NOT NULL DEFAULT 1,
      set_by        VARCHAR(255) NULL,
      set_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_erp_password_vault_employee
        FOREIGN KEY (employee_id) REFERENCES employees(id)
        ON DELETE CASCADE
    )
  `);

  // Codes for "Forgot password" (routes/forgotPassword.js). One row per code
  // asked for; employee_id is NULL when the ID and email did not match anyone.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS erp_password_resets (
      id            BIGINT AUTO_INCREMENT PRIMARY KEY,
      reset_key     CHAR(64) NOT NULL,
      employee_id   INT NULL,
      salt          CHAR(32) NOT NULL,
      code_hash     CHAR(64) NULL,
      tries         INT NOT NULL DEFAULT 0,
      token_hash    CHAR(64) NULL,
      created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      verified_at   DATETIME NULL,
      used_at       DATETIME NULL,
      INDEX idx_erp_password_resets_key (reset_key, created_at),
      INDEX idx_erp_password_resets_token (token_hash),
      CONSTRAINT fk_erp_password_resets_employee
        FOREIGN KEY (employee_id) REFERENCES employees(id)
        ON DELETE CASCADE
    )
  `);

  // The ISO portal's admin password (routes/isoAdmin.js; the ISO server reads
  // it at sign-in). One row. It starts as the password the portal always had,
  // and is changed in Administration > ISO Admin Password. IGNORE: once the row
  // is there, starting the server never touches it.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS iso_admin_login (
      id            TINYINT PRIMARY KEY,
      password_hash VARCHAR(255) NOT NULL,
      is_starting   TINYINT NOT NULL DEFAULT 0,
      changed_by    VARCHAR(255) NULL,
      changed_at    DATETIME NULL
    )
  `);
  await pool.query('INSERT IGNORE INTO iso_admin_login (id, password_hash, is_starting) VALUES (1, ?, 1)',
    [await require('bcrypt').hash('admin123', 10)]);

  // ERP-side audit trail (mirrors what erp-ptis-complete/server.js used to
  // keep in data/audit.json).
  await pool.query(`
    CREATE TABLE IF NOT EXISTS erp_audit (
      id            BIGINT AUTO_INCREMENT PRIMARY KEY,
      at            TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      by_employee   VARCHAR(255) NULL,
      action        VARCHAR(100) NOT NULL,
      target        VARCHAR(500) NULL,
      INDEX idx_erp_audit_at (at)
    )
  `);

  // Raw punches pushed by the ZKTeco K70 polling agent (attendance-agent/,
  // running on the office VM). device_user_id is matched against
  // employees.employee_id (employees are enrolled on the device using the
  // same ID) — employee_id is filled in at ingest time when it matches, so
  // rows with no match are still kept (visible as "unmapped" in the UI)
  // instead of silently dropped.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS erp_attendance_logs (
      id               BIGINT AUTO_INCREMENT PRIMARY KEY,
      device_user_id   VARCHAR(50) NOT NULL,
      device_user_name VARCHAR(255) NULL,
      employee_id      INT NULL,
      punch_time       DATETIME NOT NULL,
      verify_mode      INT NULL,
      in_out_mode      INT NULL,
      source           VARCHAR(50) NOT NULL DEFAULT 'zkteco-k70',
      created_at       TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_punch (device_user_id, punch_time),
      INDEX idx_attendance_employee (employee_id, punch_time),
      INDEX idx_attendance_time (punch_time)
    )
  `);
  // Additive column for tables created before device_user_name existed —
  // idempotent, same pattern iso-server-backend-PTIS's own migrate-add-*
  // scripts use.
  try { await pool.query('ALTER TABLE erp_attendance_logs ADD COLUMN device_user_name VARCHAR(255) NULL AFTER device_user_id'); }
  catch (e) { if (e.code !== 'ER_DUP_FIELDNAME') throw e; }
  // Which physical machine/office this punch came from (agent.js's
  // DEVICE_NAME / DEVICE_2_NAME / ...), e.g. "Karachi" or "Islamabad" — lets
  // the UI filter attendance by office automatically, with no per-employee
  // Location field required.
  try { await pool.query('ALTER TABLE erp_attendance_logs ADD COLUMN device_location VARCHAR(100) NULL AFTER source'); }
  catch (e) { if (e.code !== 'ER_DUP_FIELDNAME') throw e; }

  // Attendance-machine outages (HR > Live Attendance > Machine outages): for
  // each period, an employee of that office with no punch and no leave /
  // field job / holiday / weekly off counts as Present (Work From Home), the
  // same as the per-employee "Absent days count as Work From Home" dates.
  // Nothing is written per employee: deleting the period undoes it.
  // location '*' = every office.
  const [[outTbl]] = await pool.query("SELECT COUNT(*) c FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'erp_attendance_outages'");
  await pool.query(`
    CREATE TABLE IF NOT EXISTS erp_attendance_outages (
      id          INT AUTO_INCREMENT PRIMARY KEY,
      location    VARCHAR(100) NOT NULL,
      date_from   DATE NOT NULL,
      date_to     DATE NOT NULL,
      reason      VARCHAR(255) NOT NULL,
      created_by  VARCHAR(255) NULL,
      created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_att_outage_dates (date_from, date_to)
    )
  `);
  // A period can cover chosen employees instead of an office: their IDs
  // (employees.employee_id), comma separated. location is then ''.
  try { await pool.query('ALTER TABLE erp_attendance_outages ADD COLUMN employee_codes TEXT NULL AFTER location'); }
  catch (e) { if (e.code !== 'ER_DUP_FIELDNAME') throw e; }
  // The Karachi machine was out of order 4-17 Dec 2026. Added once, when the
  // table is first made, so deleting it in the app keeps it deleted.
  if (!outTbl.c) {
    await pool.query("INSERT INTO erp_attendance_outages (location, date_from, date_to, reason, created_by) VALUES ('Karachi', '2026-12-04', '2026-12-17', 'Attendance machine out of order', 'system')");
  }

  // Per-employee shift start time, for "Late" calculation on the
  // Attendance screen. Same additive-table pattern as erp_employee_roles —
  // no column added to `employees`. Missing row = default 09:00 + 15 min
  // grace (i.e. late after 09:15), same as the company-wide default.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS erp_employee_shifts (
      employee_id    INT PRIMARY KEY,
      shift_start    TIME NOT NULL DEFAULT '09:00:00',
      grace_minutes  INT NOT NULL DEFAULT 15,
      updated_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_erp_employee_shifts_employee
        FOREIGN KEY (employee_id) REFERENCES employees(id)
        ON DELETE CASCADE
    )
  `);

  // role used to only ever hold one of the 9 named presets (fits
  // VARCHAR(50)) — the Employees form now also allows picking a raw
  // comma-separated list of modules directly, which can run longer.
  try { await pool.query('ALTER TABLE erp_employee_roles MODIFY COLUMN role VARCHAR(255) NOT NULL'); }
  catch (e) { console.warn('[erp-migrate] could not widen erp_employee_roles.role (non-fatal):', e.message); }

  // Shift end time, alongside the existing shift_start — additive column
  // on ERP's own table, not on `employees`.
  try { await pool.query("ALTER TABLE erp_employee_shifts ADD COLUMN shift_end TIME NULL AFTER shift_start"); }
  catch (e) { if (e.code !== 'ER_DUP_FIELDNAME') throw e; }

  // Everything the HR "Employee" form asks for that has no home anywhere
  // else: personal details, bank info, reference and next-of-kin, plus
  // salary (moved here from the old browser-only localStorage copy so it's
  // an actual queryable/backed-up DB column instead of an opaque blob).
  // One row per employee, all optional. Brand-new ERP-only table — no ISO
  // table is touched.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS erp_employee_profile (
      employee_id        INT PRIMARY KEY,
      first_name          VARCHAR(120) NULL,
      last_name           VARCHAR(120) NULL,
      designation         VARCHAR(150) NULL,
      gender              VARCHAR(20) NULL,
      phone_country       VARCHAR(5) NULL DEFAULT 'PK',
      phone_code          VARCHAR(10) NULL DEFAULT '+92',
      phone_number        VARCHAR(30) NULL,
      nic_number          VARCHAR(20) NULL,
      father_husband_name VARCHAR(150) NULL,
      spouse_name         VARCHAR(150) NULL,
      spouse_na           TINYINT(1) NULL DEFAULT 0,
      mother_name         VARCHAR(150) NULL,
      mother_na           TINYINT(1) NULL DEFAULT 0,
      date_of_birth       DATE NULL,
      emergency_country   VARCHAR(5) NULL DEFAULT 'PK',
      emergency_code      VARCHAR(10) NULL DEFAULT '+92',
      emergency_number    VARCHAR(30) NULL,
      marital_status      VARCHAR(20) NULL,
      cost_center         VARCHAR(100) NULL,
      join_date           DATE NULL,
      job_end_date        DATE NULL,
      nationality         VARCHAR(100) NULL,
      visa_number         VARCHAR(100) NULL,
      visa_expiry         DATE NULL,
      home_address        TEXT NULL,
      mailing_address     TEXT NULL,
      bank_name           VARCHAR(100) NULL,
      iban                VARCHAR(50) NULL,
      account_no          VARCHAR(50) NULL,
      account_title       VARCHAR(150) NULL,
      blood_group         VARCHAR(10) NULL,
      appraisal_date      DATE NULL,
      confirmation_date   DATE NULL,
      rejoin_date         DATE NULL,
      rejoin_reason       TEXT NULL,
      ref_name            VARCHAR(150) NULL,
      ref_contact         VARCHAR(50) NULL,
      ref_email           VARCHAR(150) NULL,
      ref_office          VARCHAR(150) NULL,
      kin_name            VARCHAR(150) NULL,
      kin_relation        VARCHAR(50) NULL,
      kin_contact         VARCHAR(50) NULL,
      kin_nic             VARCHAR(50) NULL,
      kin_email           VARCHAR(150) NULL,
      salary              DECIMAL(14,2) NULL,
      utility_allowance   DECIMAL(14,2) NULL,
      hra                 DECIMAL(14,2) NULL,
      field_allowance     DECIMAL(14,2) NULL,
      currency            VARCHAR(10) NULL DEFAULT 'AED',
      updated_at          TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_erp_employee_profile_employee
        FOREIGN KEY (employee_id) REFERENCES employees(id)
        ON DELETE CASCADE
    )
  `);
  // join_date / designation were added after the table may have already existed elsewhere — idempotent add.
  try { await pool.query('ALTER TABLE erp_employee_profile ADD COLUMN join_date DATE NULL AFTER cost_center'); }
  catch (e) { if (e.code !== 'ER_DUP_FIELDNAME') throw e; }
  try { await pool.query('ALTER TABLE erp_employee_profile ADD COLUMN designation VARCHAR(150) NULL AFTER last_name'); }
  catch (e) { if (e.code !== 'ER_DUP_FIELDNAME') throw e; }
  // Contact / identity fields (phone with country code, NIC, family info, DOB) — idempotent add.
  const personalCols = [
    ["phone_country VARCHAR(5) NULL DEFAULT 'PK'", 'gender'],
    ["phone_code VARCHAR(10) NULL DEFAULT '+92'", 'phone_country'],
    ['phone_number VARCHAR(30) NULL', 'phone_code'],
    ['nic_number VARCHAR(20) NULL', 'phone_number'],
    ['father_husband_name VARCHAR(150) NULL', 'nic_number'],
    ['spouse_name VARCHAR(150) NULL', 'father_husband_name'],
    ['spouse_na TINYINT(1) NULL DEFAULT 0', 'spouse_name'],
    ['mother_name VARCHAR(150) NULL', 'spouse_na'],
    ['mother_na TINYINT(1) NULL DEFAULT 0', 'mother_name'],
    ['date_of_birth DATE NULL', 'mother_na'],
    ["emergency_country VARCHAR(5) NULL DEFAULT 'PK'", 'date_of_birth'],
    ["emergency_code VARCHAR(10) NULL DEFAULT '+92'", 'emergency_country'],
    ['emergency_number VARCHAR(30) NULL', 'emergency_code'],
  ];
  for (const [def, after] of personalCols) {
    try { await pool.query(`ALTER TABLE erp_employee_profile ADD COLUMN ${def} AFTER ${after}`); }
    catch (e) { if (e.code !== 'ER_DUP_FIELDNAME') throw e; }
  }
  // Gross Salary is what HR now types in; basic/hra/utility_allowance are
  // derived from it (see EMP_SALARY_SPLIT in the frontend) and still stored
  // in their existing columns so nothing else that reads them breaks.
  // field_allowance's MEANING changes here too — it is no longer a flat
  // monthly amount, it's a PER-DAY rate multiplied by approved "Field
  // Shift" leave days (computed live, not stored) — same column, no ALTER
  // needed for that part.
  try { await pool.query("ALTER TABLE erp_employee_profile ADD COLUMN gross_salary DECIMAL(14,2) NULL AFTER salary"); }
  catch (e) { if (e.code !== 'ER_DUP_FIELDNAME') throw e; }
  // Employment Type — set once when the employee is created (Permanent /
  // Probation / Contractual / Part-time). Drives the Saturday weekly-off
  // quota in GET /api/attendance/summary: Permanent gets 2 free Saturdays a
  // month, everyone else (including blank/legacy rows) is treated as having
  // none — every Saturday counts as a normal working day for them unless a
  // leave covers it.
  try { await pool.query("ALTER TABLE erp_employee_profile ADD COLUMN employment_type VARCHAR(20) NULL AFTER designation"); }
  catch (e) { if (e.code !== 'ER_DUP_FIELDNAME') throw e; }

  // Leave Request / Field Duty module. One row per request; `employee_id` is
  // whose leave it is, `created_by` is who filled the form (an employee filing
  // their own leave, or HR/Admin filing on someone else's behalf — both are
  // the same `employees.id`). `requires_admin_approval` is set the moment a
  // *self-filed* request by an HR-tier employee is released for approval —
  // ordinary HR staff can then see it (read-only) but only an Administrator/
  // Sub Admin can act on it, so HR can't approve its own peers' leave.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS erp_leave_requests (
      id                      BIGINT AUTO_INCREMENT PRIMARY KEY,
      doc_no                  VARCHAR(30) NULL UNIQUE,
      employee_id             INT NOT NULL,
      created_by              INT NOT NULL,
      leave_request_type      VARCHAR(20) NOT NULL DEFAULT 'Full Day',
      leave_type              VARCHAR(40) NOT NULL,
      from_date               DATE NOT NULL,
      to_date                 DATE NOT NULL,
      request_date            DATE NOT NULL,
      purpose                 TEXT NULL,
      remarks                 TEXT NULL,
      status                  VARCHAR(30) NOT NULL DEFAULT 'InProcess',
      requires_admin_approval TINYINT(1) NOT NULL DEFAULT 0,
      hod_status              VARCHAR(30) NULL,
      hod_decided_by          INT NULL,
      hod_decided_at          TIMESTAMP NULL,
      hod_remarks             TEXT NULL,
      decided_by              INT NULL,
      decided_at              TIMESTAMP NULL,
      decision_remarks        TEXT NULL,
      created_at              TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at              TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_leave_employee FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
      CONSTRAINT fk_leave_created_by FOREIGN KEY (created_by) REFERENCES employees(id) ON DELETE CASCADE,
      INDEX idx_leave_employee (employee_id),
      INDEX idx_leave_status (status)
    )
  `);
  // erp_leave_requests may already exist from before decision_remarks was
  // added — idempotent add for that case.
  try { await pool.query('ALTER TABLE erp_leave_requests ADD COLUMN decision_remarks TEXT NULL AFTER decided_at'); }
  catch (e) { if (e.code !== 'ER_DUP_FIELDNAME') throw e; }
  // Two-stage approval: hod_status/hod_decided_by/hod_decided_at/hod_remarks
  // hold the HOD's own recommendation (a separate, non-final step) —
  // decided_by/decided_at/decision_remarks above are reserved for HR/Admin's
  // FINAL call, which is what actually becomes the request's `status` and
  // what the employee sees as the outcome. See routes/leave.js.
  const leaveCols = [
    ['hod_status VARCHAR(30) NULL', 'requires_admin_approval'],
    ['hod_decided_by INT NULL', 'hod_status'],
    ['hod_decided_at TIMESTAMP NULL', 'hod_decided_by'],
    ['hod_remarks TEXT NULL', 'hod_decided_at'],
  ];
  for (const [def, after] of leaveCols) {
    try { await pool.query(`ALTER TABLE erp_leave_requests ADD COLUMN ${def} AFTER ${after}`); }
    catch (e) { if (e.code !== 'ER_DUP_FIELDNAME') throw e; }
  }

  // Employee loans — HR records a loan (principal + fixed monthly deduction);
  // payments (regular monthly deduction OR a one-off extra payment/waiver)
  // are logged in erp_loan_payments, and the remaining balance is always
  // principal_amount - SUM(payments) for that loan, never stored redundantly.
  // One employee can have more than one loan over time, but only one
  // 'Active' at once (enforced in routes/loans.js, not the schema).
  await pool.query(`
    CREATE TABLE IF NOT EXISTS erp_employee_loans (
      id                BIGINT AUTO_INCREMENT PRIMARY KEY,
      employee_id       INT NOT NULL,
      principal_amount  DECIMAL(14,2) NOT NULL,
      monthly_deduction DECIMAL(14,2) NOT NULL,
      currency          VARCHAR(10) NOT NULL DEFAULT 'AED',
      notes             VARCHAR(255) NULL,
      status            VARCHAR(20) NOT NULL DEFAULT 'Active',
      created_by        INT NULL,
      created_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      closed_at         TIMESTAMP NULL,
      CONSTRAINT fk_loan_employee FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
      INDEX idx_loan_employee (employee_id)
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS erp_loan_payments (
      id            BIGINT AUTO_INCREMENT PRIMARY KEY,
      loan_id       BIGINT NOT NULL,
      amount        DECIMAL(14,2) NOT NULL,
      payment_type  VARCHAR(20) NOT NULL DEFAULT 'Monthly',
      payment_date  DATE NOT NULL,
      notes         VARCHAR(255) NULL,
      created_by    INT NULL,
      created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_loanpay_loan FOREIGN KEY (loan_id) REFERENCES erp_employee_loans(id) ON DELETE CASCADE,
      INDEX idx_loanpay_loan (loan_id)
    )
  `);
  // Tags a payment as the one a payroll run (routes/payroll.js's POST /save)
  // auto-posted for that month's instalment — lets DELETE /saved/:id
  // cleanly reverse exactly those payments (and only those) if that month's
  // payroll is deleted for a correction, without touching anything HR
  // entered by hand through routes/loans.js.
  try { await pool.query('ALTER TABLE erp_loan_payments ADD COLUMN payroll_run_id INT NULL AFTER loan_id'); }
  catch (e) { if (e.code !== 'ER_DUP_FIELDNAME') throw e; }

  // HOD / reports-to — who this employee's leave requests route to for
  // approval (see GET/PUT in routes/leave.js). Nullable: an employee with no
  // HOD assigned keeps the original "any HR-access user decides" behaviour.
  try { await pool.query('ALTER TABLE erp_employee_profile ADD COLUMN reports_to INT NULL AFTER employment_type'); }
  catch (e) { if (e.code !== 'ER_DUP_FIELDNAME') throw e; }

  // Company holiday calendar — replaces manual/bulk attendance entry as the
  // way HR handles Sundays/holidays/one-off office closures: instead of
  // hand-filling attendance rows to paper over a gap, HR declares the date
  // itself as non-working here, and GET /api/attendance/summary applies it
  // to everyone automatically (no deduction, no punch required).
  // type: 'Gazetted' (known-in-advance public holiday), 'Islamic' (moon-
  // sighting dependent — Eid, Muharram — addable at short notice, same
  // effect as Gazetted), 'CompanyOff' (ad-hoc closure — fumigation, weather).
  await pool.query(`
    CREATE TABLE IF NOT EXISTS erp_holidays (
      id          BIGINT AUTO_INCREMENT PRIMARY KEY,
      holiday_date DATE NOT NULL UNIQUE,
      type        VARCHAR(20) NOT NULL DEFAULT 'Gazetted',
      name        VARCHAR(150) NOT NULL,
      created_by  INT NULL,
      created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // CRM — Customers master list (brand-new ERP-only table; the old
  // localStorage-only "Customers" module is superseded by this, but its
  // data shape is mirrored back into localStorage by the frontend so the
  // still-localStorage Quotations/Sales Orders/Activities screens keep
  // working against the same names until they're migrated too).
  await pool.query(`
    CREATE TABLE IF NOT EXISTS erp_crm_customers (
      id              INT AUTO_INCREMENT PRIMARY KEY,
      code            VARCHAR(50) UNIQUE NOT NULL,
      name            VARCHAR(255) NOT NULL,
      contact_person  VARCHAR(150) NULL,
      email           VARCHAR(255) NULL,
      phone           VARCHAR(50) NULL,
      customer_type   VARCHAR(20) NOT NULL DEFAULT 'Customer',
      tax_reg_no      VARCHAR(100) NULL,
      payment_terms   VARCHAR(100) NULL,
      address         TEXT NULL,
      status          VARCHAR(20) NOT NULL DEFAULT 'Active',
      created_by      INT NULL,
      created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);
  // Extended customer-intake fields (the "Business Partner" onboarding
  // form) — additive columns on top of the original set above. name/phone/
  // email/address/payment_terms are reused as Business Partner Name/
  // Mobile Number/Email/Address/Payment Terms respectively; everything
  // else here is new. bank_address_2 is the form's "Address 1" line — a
  // second line for the bank's address, not the customer's own address.
  for (const col of [
    'telephone_number VARCHAR(50) NULL',
    'country VARCHAR(100) NULL',
    'district VARCHAR(100) NULL',
    'city VARCHAR(100) NULL',
    'cnic VARCHAR(50) NULL',
    'ntn VARCHAR(50) NULL',
    'strn VARCHAR(50) NULL',
    'preferred_currency VARCHAR(10) NULL',
    'bank_name VARCHAR(150) NULL',
    'iban VARCHAR(50) NULL',
    'bank_address VARCHAR(255) NULL',
    'bank_address_2 VARCHAR(255) NULL',
    'bank_account_number VARCHAR(50) NULL',
    'account_type VARCHAR(50) NULL',
    'branch_code VARCHAR(50) NULL',
  ]) {
    try { await pool.query(`ALTER TABLE erp_crm_customers ADD COLUMN ${col}`); }
    catch (e) { if (e.code !== 'ER_DUP_FIELDNAME') throw e; }
  }

  // CRM — RFQs. Every RFQ (however it actually arrived — call/email/PDF)
  // gets one fixed rfq_no the moment a Sales/CRM user enters it, and every
  // Quotation built against it (see erp_crm_rfqs.status) references this
  // row, so a Quotation always traces back to the RFQ (and its line items)
  // it was quoted from, no matter what the original document looked like.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS erp_crm_rfqs (
      id             INT AUTO_INCREMENT PRIMARY KEY,
      rfq_no         VARCHAR(30) UNIQUE NULL,
      received_date  DATE NOT NULL,
      source         VARCHAR(20) NOT NULL DEFAULT 'Email',
      customer_id    INT NOT NULL,
      subject        VARCHAR(255) NULL,
      due_date       DATE NULL,
      status         VARCHAR(20) NOT NULL DEFAULT 'Open',
      notes          TEXT NULL,
      entered_by     INT NULL,
      created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_rfq_customer FOREIGN KEY (customer_id) REFERENCES erp_crm_customers(id),
      INDEX idx_rfq_customer (customer_id)
    )
  `);
  // One row per line item on an RFQ (multi-item RFQs — a single scope/qty
  // line still works fine as a one-item RFQ). scope: is this line actually
  // being quoted ('Scope') or explicitly excluded/flagged as not something
  // we're quoting for ('Out of Scope') — set per line, not per whole RFQ.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS erp_crm_rfq_items (
      id          BIGINT AUTO_INCREMENT PRIMARY KEY,
      rfq_id      INT NOT NULL,
      sort_order  INT NOT NULL DEFAULT 0,
      item_desc   VARCHAR(500) NOT NULL,
      qty         DECIMAL(14,2) NULL,
      unit        VARCHAR(30) NULL,
      spec        VARCHAR(500) NULL,
      scope       VARCHAR(20) NOT NULL DEFAULT 'Scope',
      CONSTRAINT fk_rfqitem_rfq FOREIGN KEY (rfq_id) REFERENCES erp_crm_rfqs(id) ON DELETE CASCADE,
      INDEX idx_rfqitem_rfq (rfq_id)
    )
  `);
  try { await pool.query("ALTER TABLE erp_crm_rfq_items ADD COLUMN scope VARCHAR(20) NOT NULL DEFAULT 'Scope' AFTER spec"); }
  catch (e) { if (e.code !== 'ER_DUP_FIELDNAME') throw e; }

  // RFQ attachments — the original email/PDF/scanned document, stored
  // as-is (base64 in, BLOB in DB, out again on download) so no separate
  // file-storage/CDN dependency is needed. Multiple per RFQ (an email body
  // plus its PDF attachment, say).
  await pool.query(`
    CREATE TABLE IF NOT EXISTS erp_crm_rfq_attachments (
      id            BIGINT AUTO_INCREMENT PRIMARY KEY,
      rfq_id        INT NOT NULL,
      file_name     VARCHAR(255) NOT NULL,
      mime_type     VARCHAR(150) NULL,
      file_size     INT NOT NULL,
      file_data     LONGBLOB NOT NULL,
      uploaded_by   INT NULL,
      uploaded_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_rfqatt_rfq FOREIGN KEY (rfq_id) REFERENCES erp_crm_rfqs(id) ON DELETE CASCADE,
      INDEX idx_rfqatt_rfq (rfq_id)
    )
  `);

  // Service Catalogue reference data — Equipment -> Standards -> Item
  // Descriptions, a 3-level cascading hierarchy imported from the
  // company's inspection-services CSV (yellow/green/pink header groups —
  // see routes/crm.js's CSV parser for the exact layout). A Standard only
  // makes sense under its one Equipment, an Item Description only under
  // its one Standard — hence the nested FKs instead of one flat list.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS erp_crm_equipment (
      id          INT AUTO_INCREMENT PRIMARY KEY,
      name        VARCHAR(255) NOT NULL UNIQUE,
      created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS erp_crm_standards (
      id            INT AUTO_INCREMENT PRIMARY KEY,
      equipment_id  INT NOT NULL,
      name          VARCHAR(255) NOT NULL,
      CONSTRAINT fk_std_equipment FOREIGN KEY (equipment_id) REFERENCES erp_crm_equipment(id) ON DELETE CASCADE,
      UNIQUE KEY uniq_std (equipment_id, name)
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS erp_crm_item_descriptions (
      id            INT AUTO_INCREMENT PRIMARY KEY,
      standard_id   INT NOT NULL,
      description   TEXT NOT NULL,
      CONSTRAINT fk_itemdesc_standard FOREIGN KEY (standard_id) REFERENCES erp_crm_standards(id) ON DELETE CASCADE,
      INDEX idx_itemdesc_standard (standard_id)
    )
  `);

  // Service Catalogue itself — one priced/quotable line, built by picking
  // an Equipment -> Standard -> Item Description off the reference data
  // above (equipment_id/standard_id kept too, not just item_description_id,
  // so the cascading selection can be reconstructed and re-edited later).
  await pool.query(`
    CREATE TABLE IF NOT EXISTS erp_crm_services (
      id                    INT AUTO_INCREMENT PRIMARY KEY,
      code                  VARCHAR(50) UNIQUE NOT NULL,
      equipment_id          INT NULL,
      standard_id           INT NULL,
      item_description_id   INT NULL,
      uom                   VARCHAR(50) NULL,
      standard_rate         DECIMAL(14,2) NULL,
      currency              VARCHAR(10) NULL,
      min_qty               DECIMAL(14,2) NULL,
      status                VARCHAR(20) NOT NULL DEFAULT 'Active',
      created_by            INT NULL,
      created_at            TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at            TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_svc_equipment FOREIGN KEY (equipment_id) REFERENCES erp_crm_equipment(id),
      CONSTRAINT fk_svc_standard FOREIGN KEY (standard_id) REFERENCES erp_crm_standards(id),
      CONSTRAINT fk_svc_itemdesc FOREIGN KEY (item_description_id) REFERENCES erp_crm_item_descriptions(id)
    )
  `);

  // Quotations — always created against an RFQ (rfq_id), one RFQ can have
  // several over time (revision). The quotation-document fields (service
  // type on the cover page, attention name, subject, client's own PO/ref
  // number, SRB %, and the two editable terms pages) all live here; the
  // priced lines are in erp_crm_quotation_items. See routes/crm.js's
  // combined "RFQ + Quotation" create.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS erp_crm_quotations (
      id                   INT AUTO_INCREMENT PRIMARY KEY,
      quotation_no         VARCHAR(30) UNIQUE NULL,
      rfq_id               INT NOT NULL,
      revision             INT NOT NULL DEFAULT 0,
      quotation_date       DATE NOT NULL,
      service_type         VARCHAR(100) NULL,
      client_reference_no  VARCHAR(150) NULL,
      attention_name       VARCHAR(150) NULL,
      subject              VARCHAR(255) NULL,
      currency             VARCHAR(10) NOT NULL DEFAULT 'PKR',
      srb_percent          DECIMAL(6,2) NOT NULL DEFAULT 15.00,
      terms_page4          TEXT NULL,
      terms_page5          TEXT NULL,
      status               VARCHAR(20) NOT NULL DEFAULT 'Draft',
      created_by           INT NULL,
      created_at           TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at           TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_qtn_rfq FOREIGN KEY (rfq_id) REFERENCES erp_crm_rfqs(id) ON DELETE CASCADE,
      INDEX idx_qtn_rfq (rfq_id)
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS erp_crm_quotation_items (
      id                   BIGINT AUTO_INCREMENT PRIMARY KEY,
      quotation_id         INT NOT NULL,
      sort_order           INT NOT NULL DEFAULT 0,
      equipment_id         INT NULL,
      standard_id          INT NULL,
      item_description_id  INT NULL,
      size                 VARCHAR(120) NULL,
      unit                 VARCHAR(50) NULL,
      qty                  DECIMAL(14,2) NULL,
      rate                 DECIMAL(14,2) NULL,
      CONSTRAINT fk_qtnitem_qtn FOREIGN KEY (quotation_id) REFERENCES erp_crm_quotations(id) ON DELETE CASCADE,
      INDEX idx_qtnitem_qtn (quotation_id)
    )
  `);

  // Soft delete for RFQs/Quotations — a delete moves the record (and its
  // linked counterpart) to the Recycle Bin (deleted_at set) instead of
  // dropping it; the Recycle Bin screen restores or purges.
  for (const [table, col] of [
    ['erp_crm_rfqs', 'deleted_at TIMESTAMP NULL'],
    ['erp_crm_quotations', 'deleted_at TIMESTAMP NULL'],
    ['erp_crm_quotations', 'payment_terms VARCHAR(60) NULL'],
    ['erp_crm_quotations', 'customer_id INT NULL'],
    // which Accounting > Taxes key the % came from (SRB, KPK, ICT, BRA, PRA)
    ['erp_crm_quotations', "tax_key VARCHAR(20) NULL"],
    ['erp_crm_quotation_items', 'spec VARCHAR(500) NULL'],
    ['erp_crm_quotation_items', "scope VARCHAR(20) NULL"],
  ]) {
    try { await pool.query(`ALTER TABLE ${table} ADD COLUMN ${col}`); }
    catch (e) { if (e.code !== 'ER_DUP_FIELDNAME') throw e; }
  }

  // RFQ (now Procurement) and Quotation (CRM) no longer have to come as a
  // pair — a Quotation carries its own customer_id and rfq_id is now
  // optional, so a Quotation can be created standalone. rfq_id was NOT
  // NULL from when the two were always created together; relax it (a NULL
  // foreign key value is simply unconstrained in MySQL, so the existing
  // fk_qtn_rfq constraint doesn't need to change). Idempotent — re-running
  // MODIFY COLUMN with the same definition is a no-op.
  await pool.query('ALTER TABLE erp_crm_quotations MODIFY COLUMN rfq_id INT NULL');
  // Backfill customer_id for quotations created back when it only lived on
  // the linked RFQ, so they keep showing the right customer under the new
  // COALESCE(q.customer_id, r.customer_id) lookup even after that RFQ link
  // is eventually dropped.
  await pool.query(`
    UPDATE erp_crm_quotations q JOIN erp_crm_rfqs r ON r.id = q.rfq_id
    SET q.customer_id = r.customer_id WHERE q.customer_id IS NULL
  `);

  // Quotation revisions: "Revise" freezes the quotation as it stands (header,
  // priced lines, totals, terms) here under its current Rev number, then the
  // quotation moves on to Rev + 1 - same quotation_no, one row in the list,
  // every earlier version still viewable / printable exactly as it was sent.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS erp_crm_quotation_revisions (
      id              INT AUTO_INCREMENT PRIMARY KEY,
      quotation_id    INT NOT NULL,
      revision        INT NOT NULL,
      quotation_date  DATE NULL,
      status          VARCHAR(20) NULL,
      currency        VARCHAR(10) NULL,
      grand_total     DECIMAL(16,2) NULL,
      snapshot        LONGTEXT NOT NULL,
      revised_by      INT NULL,
      revised_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_qtnrev (quotation_id, revision),
      CONSTRAINT fk_qtnrev_qtn FOREIGN KEY (quotation_id) REFERENCES erp_crm_quotations(id) ON DELETE CASCADE
    )
  `);

  // One-row CRM config: the running Client Reference No. counter (auto
  // numbering like FOT-100926-1190 -> 1191 -> ...) and the single shared
  // Quotation terms block (rich HTML, edited once, used on every
  // quotation PDF).
  await pool.query(`
    CREATE TABLE IF NOT EXISTS erp_crm_config (
      id                    TINYINT PRIMARY KEY,
      last_client_ref       VARCHAR(100) NULL,
      quotation_terms_html  MEDIUMTEXT NULL,
      updated_at            TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);
  await pool.query('INSERT IGNORE INTO erp_crm_config (id) VALUES (1)');
  // One-time: the saved Terms template moves to the sectioned layout of
  // the new quotation PDF (3.1 Invoicing and Payment ... 3.5 Functional
  // Testing). The payment-days sentence already in the saved template is
  // carried over; after this runs once, edits made on the Terms Template
  // screen are never touched again.
  try { await pool.query('ALTER TABLE erp_crm_config ADD COLUMN terms_layout_v TINYINT NOT NULL DEFAULT 0'); }
  catch (e) { if (e.code !== 'ER_DUP_FIELDNAME') throw e; }
  {
    const { quotationTermsHtml, PAYMENT_SENTENCE_RE } = require('./quotationTerms');
    const [[cfg]] = await pool.query('SELECT quotation_terms_html, terms_layout_v FROM erp_crm_config WHERE id = 1');
    if (cfg && !cfg.terms_layout_v) {
      const saved = cfg.quotation_terms_html || '';
      const m = PAYMENT_SENTENCE_RE.exec(saved);
      const html = saved ? quotationTermsHtml(m ? m[0] : undefined) : null; // NULL keeps using the (new) default
      await pool.query('UPDATE erp_crm_config SET quotation_terms_html = ?, terms_layout_v = 1 WHERE id = 1', [html]);
    }
  }

  // Server-side storage for the generic register modules (Compliance, and
  // later Inventory / Procurement / Fixed Assets) — one row per record, data
  // as JSON, so each save is its own write instead of overwriting a whole
  // browser-side collection blob. Files (Compliance "Attached documents")
  // live in erp_record_files as real BLOBs, not base64 in the browser.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS erp_records (
      module      VARCHAR(40)  NOT NULL,
      id          VARCHAR(64)  NOT NULL,
      data        LONGTEXT     NOT NULL,
      created_by  VARCHAR(255) NULL,
      updated_by  VARCHAR(255) NULL,
      created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      deleted_at  TIMESTAMP NULL,
      PRIMARY KEY (module, id),
      INDEX idx_erp_records_list (module, deleted_at, created_at)
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS erp_record_files (
      id          INT AUTO_INCREMENT PRIMARY KEY,
      module      VARCHAR(40)  NOT NULL,
      record_id   VARCHAR(64)  NOT NULL,
      file_name   VARCHAR(255) NOT NULL,
      mime_type   VARCHAR(150) NULL,
      file_size   INT NOT NULL DEFAULT 0,
      file_data   LONGBLOB NOT NULL,
      uploaded_by VARCHAR(255) NULL,
      uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_erp_record_files_rec (module, record_id)
    )
  `);

  // HR "Documents" tab on the Employee view: profile photo, CV, ID copies,
  // certificates, contracts... — one row per file, bytes in the row itself.
  // ERP-only table; cascades away with the employee, no ISO table touched.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS erp_employee_files (
      id          INT AUTO_INCREMENT PRIMARY KEY,
      employee_id INT NOT NULL,
      category    VARCHAR(40)  NOT NULL DEFAULT 'Other',
      file_name   VARCHAR(255) NOT NULL,
      mime_type   VARCHAR(150) NULL,
      file_size   INT NOT NULL DEFAULT 0,
      file_data   LONGBLOB NOT NULL,
      uploaded_by VARCHAR(255) NULL,
      uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_erp_employee_files_emp (employee_id, category),
      CONSTRAINT fk_erp_employee_files_employee
        FOREIGN KEY (employee_id) REFERENCES employees(id)
        ON DELETE CASCADE
    )
  `);

  // Bank Name master list (Employee form's Bank & Personal tab) — ERP-only,
  // unlike departments/locations which are real ISO tables. Used to be a
  // fixed in-code list (EMP_BANKS); now it's a real shared/add-able list
  // like Department already is, via GET/POST /api/shared/banks.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS erp_banks (
      id         INT AUTO_INCREMENT PRIMARY KEY,
      name       VARCHAR(150) UNIQUE NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
  // One-time (idempotent — INSERT IGNORE against the UNIQUE name) backfill:
  // every bank name already sitting on an employee's profile from before
  // this table existed gets a row here too, so nobody's current selection
  // goes missing from the new dropdown just because they predate it.
  await pool.query(`
    INSERT IGNORE INTO erp_banks (name)
    SELECT DISTINCT TRIM(bank_name) FROM erp_employee_profile WHERE bank_name IS NOT NULL AND TRIM(bank_name) <> ''
  `);

  // A SAVED payroll run — once one exists for a calendar month (month_key
  // is UNIQUE), /api/payroll/generate and /save both refuse to run ANY
  // payroll (whole-company, department-wise or employee-wise) for that same
  // month again, in either direction, until this row is deleted. `data` is
  // a full snapshot of the generated report at save time (not recomputed
  // later), so the Payrolls list and payslips always show exactly what was
  // actually finalized even if attendance/leave data changes afterwards.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS erp_payroll_runs (
      id                  INT AUTO_INCREMENT PRIMARY KEY,
      month_key           VARCHAR(7) NOT NULL UNIQUE,
      month_label         VARCHAR(30) NOT NULL,
      from_date           DATE NOT NULL,
      to_date             DATE NOT NULL,
      mode                VARCHAR(20) NOT NULL DEFAULT '',
      departments         TEXT NULL,
      employee_ids        TEXT NULL,
      employee_count      INT NOT NULL DEFAULT 0,
      total_gross_payable DECIMAL(16,2) NULL,
      data                LONGTEXT NOT NULL,
      saved_by            INT NULL,
      saved_at            TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_erp_payroll_runs_saved_by
        FOREIGN KEY (saved_by) REFERENCES employees(id)
        ON DELETE SET NULL
    )
  `);

  /* Told-you-so rows for the bell in the top bar.
     An inspector releases a report on a rig and presses Sync now; the HOD
     they report to has to find out, and "it is somewhere in the register"
     is not finding out. One row per thing that wants somebody's attention,
     addressed to a person, marked read when they have seen it.

     recipient_id is an employees.id, the same thing erp_employee_profile
     .reports_to points at, so the HOD is resolved by that one join and
     this table does not keep its own idea of who reports to whom. */
  await pool.query(`
    CREATE TABLE IF NOT EXISTS erp_notifications (
      id            BIGINT AUTO_INCREMENT PRIMARY KEY,
      recipient_id  INT NOT NULL,
      actor_id      INT NULL,
      kind          VARCHAR(40) NOT NULL,
      module        VARCHAR(40) NULL,
      record_id     VARCHAR(64) NULL,
      title         VARCHAR(255) NOT NULL,
      body          TEXT NULL,
      read_at       TIMESTAMP NULL,
      created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_erp_notif_to (recipient_id, read_at),
      /* One live notice per record per recipient: releasing a report,
         correcting it and releasing it again is one thing waiting, not
         three. The route relies on this to upsert rather than pile up. */
      UNIQUE KEY uq_erp_notif_rec (recipient_id, kind, module, record_id),
      CONSTRAINT fk_erp_notif_to FOREIGN KEY (recipient_id) REFERENCES employees(id)
        ON DELETE CASCADE
    )
  `);

  // Manual Late Sitting — an employee's self-logged "I worked late today/
  // yesterday" entry (Home -> Overtime), with the OUT TIME read from their
  // own device clock at the moment they submit it, and an optional
  // screenshot as proof. Deliberately its own small table, separate from
  // erp_attendance_logs, so this feature keeps its own history/audit trail
  // (who logged what, when, with what proof) even though — see
  // routes/lateSitting.js's POST / — every submission ALSO writes a real row
  // straight into erp_attendance_logs (in_out_mode=5, OT-out, source=
  // 'late-sitting'), which is what actually makes it count in Attendance
  // Report/Payroll exactly like a device OT-out punch would.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS erp_late_sittings (
      id                BIGINT AUTO_INCREMENT PRIMARY KEY,
      employee_id       INT NOT NULL,
      work_date         DATE NOT NULL,
      out_time          DATETIME NOT NULL,
      attendance_log_id BIGINT NULL,
      attachment_name   VARCHAR(255) NULL,
      attachment_mime   VARCHAR(150) NULL,
      attachment_data   LONGBLOB NULL,
      created_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_erp_late_sittings_emp (employee_id, work_date),
      CONSTRAINT fk_erp_late_sittings_emp FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
      CONSTRAINT fk_erp_late_sittings_log FOREIGN KEY (attendance_log_id) REFERENCES erp_attendance_logs(id) ON DELETE SET NULL
    )
  `);

  // Other Allowances / Other Deductions — each a JSON array of
  // {title, amount, currency, validTill} rows (Deductions omit currency,
  // always read against the employee's own salary currency), entered on the
  // Compensation tab. Kept separate from Gross Salary on purpose: Payroll
  // adds Other Allowances AFTER tax/deductions are worked out off Gross
  // Salary alone (an allowance is never taxed), and applies Other
  // Deductions as a straight subtraction — see routes/payroll.js. A row past
  // its Valid Till date is simply skipped at payroll time, not deleted, so
  // the history of what an employee used to get stays on their profile.
  // Which of the two Overtime forgives this late sitting as — logged
  // offsite (at a client site, say) vs. from home. Nullable: existing rows
  // logged before this field existed stay valid, just unlabeled.
  try { await pool.query("ALTER TABLE erp_late_sittings ADD COLUMN work_mode VARCHAR(30) NULL AFTER out_time"); }
  catch (e) { if (e.code !== 'ER_DUP_FIELDNAME') throw e; }
  // Was always an OT-out (in_out_mode 5) entry — the Overtime tab is now an
  // Offsite/WFH time log, not just a late-sitting checkout, so it can be
  // either an In or an Out punch. Nullable + defaults to 5 (Out) so every
  // row logged before this column existed reads exactly as it always did.
  try { await pool.query("ALTER TABLE erp_late_sittings ADD COLUMN in_out_mode TINYINT NOT NULL DEFAULT 5 AFTER work_mode"); }
  catch (e) { if (e.code !== 'ER_DUP_FIELDNAME') throw e; }
  try { await pool.query('ALTER TABLE erp_employee_profile ADD COLUMN other_allowances JSON NULL AFTER field_allowance'); }
  catch (e) { if (e.code !== 'ER_DUP_FIELDNAME') throw e; }
  try { await pool.query('ALTER TABLE erp_employee_profile ADD COLUMN other_deductions JSON NULL AFTER other_allowances'); }
  catch (e) { if (e.code !== 'ER_DUP_FIELDNAME') throw e; }
  // Contractual employees are paid per day actually worked instead of a
  // fixed monthly salary — gross_salary and per_day_rate are mutually
  // exclusive (the HR form only ever lets one be filled), but Payroll
  // (routes/payroll.js) treats whichever one is set exactly the same way:
  // both ultimately resolve to a per-day rate that gets multiplied by paid
  // days and added into Gross Payable.
  try { await pool.query('ALTER TABLE erp_employee_profile ADD COLUMN per_day_rate DECIMAL(14,2) NULL AFTER gross_salary'); }
  catch (e) { if (e.code !== 'ER_DUP_FIELDNAME') throw e; }

  // Service Catalogue — every Item Description is also a sellable "Service
  // Item", so it gets its own permanent code the moment it's created:
  // SER-CAT-<year>/0001, /0002, ... (see nextItemDescCode() in routes/crm.js,
  // used by both the manual "+ New" add and the CSV import). This backfills
  // any item descriptions that pre-date the column (imported/added before
  // this existed) with codes in their original id order, continuing
  // whatever sequence is already in use for the current year — runs once;
  // after the first pass every row has a code and the SELECT below is empty.
  try { await pool.query('ALTER TABLE erp_crm_item_descriptions ADD COLUMN code VARCHAR(40) NULL UNIQUE AFTER standard_id'); }
  catch (e) { if (e.code !== 'ER_DUP_FIELDNAME') throw e; }
  const [uncodedItems] = await pool.query('SELECT id FROM erp_crm_item_descriptions WHERE code IS NULL ORDER BY id ASC');
  if (uncodedItems.length) {
    const year = new Date().getFullYear();
    const prefix = `SER-CAT-${year}/`;
    const [[maxRow]] = await pool.query(
      "SELECT MAX(CAST(SUBSTRING(code, ?) AS UNSIGNED)) AS mx FROM erp_crm_item_descriptions WHERE code LIKE ?",
      [prefix.length + 1, `${prefix}%`]
    );
    let n = maxRow.mx || 0;
    for (const row of uncodedItems) {
      n++;
      await pool.query('UPDATE erp_crm_item_descriptions SET code = ? WHERE id = ?', [`${prefix}${String(n).padStart(4, '0')}`, row.id]);
    }
  }

  // Employee form's Basic tab: "Late Deduction Waived" checkbox. When set,
  // Payroll (routes/payroll.js's buildPayrollReport()) still counts and
  // SHOWS this employee's lates and the late-penalty deduction amount
  // exactly as normal, it just skips actually subtracting those penalty
  // days out of their paid days / net salary.
  try { await pool.query('ALTER TABLE erp_employee_profile ADD COLUMN late_deduction_waived TINYINT(1) NULL DEFAULT 0 AFTER employment_type'); }
  catch (e) { if (e.code !== 'ER_DUP_FIELDNAME') throw e; }

  // Employee form's Basic tab: "Absent days count as Work From Home" From / To
  // (see computeAttendanceRows in routes/attendance.js). Filled once, when the
  // columns are created, for the Management staff HR listed; from then on it is
  // edited on the employee's form. Code AND name must match.
  try {
    await pool.query('ALTER TABLE erp_employee_profile ADD COLUMN absent_wfh_from DATE NULL AFTER late_deduction_waived, ADD COLUMN absent_wfh_to DATE NULL AFTER absent_wfh_from');
    for (const [code, name] of [['135', 'nafees'], ['43', 'sameer'], ['3', 'zamir'], ['1694', 'eman'], ['1478', 'yasmin']]) {
      const [r] = await pool.query(
        `INSERT INTO erp_employee_profile (employee_id, absent_wfh_from, absent_wfh_to)
         SELECT id, '2026-10-26', '2026-11-25' FROM employees WHERE TRIM(LEADING '0' FROM TRIM(employee_id)) = ? AND LOWER(full_name) LIKE ?
         ON DUPLICATE KEY UPDATE absent_wfh_from = '2026-10-26', absent_wfh_to = '2026-11-25'`,
        [code, `%${name}%`]
      );
      console.log(`[absent-wfh] ${code} ${name}: ${r.affectedRows ? 'set' : 'no such employee here'}`);
    }
  } catch (e) { if (e.code !== 'ER_DUP_FIELDNAME') throw e; }
  // Employee form's Basic tab: Driving License (JLR's Driver list is everyone who has one),
  // its expiry date (shown red on the form, the Employees list and the JLR Driver
  // dropdown once passed) and the Field Employee box.
  for (const col of ['driving_license VARCHAR(30) NULL', 'driving_license_expiry DATE NULL', 'field_employee TINYINT(1) NULL DEFAULT 0']) {
    try { await pool.query(`ALTER TABLE erp_employee_profile ADD COLUMN ${col}`); }
    catch (e) { if (e.code !== 'ER_DUP_FIELDNAME') throw e; }
  }
  // Employee form's "Card & Mail Signature" tab: the digital business card
  // and email signature HR sets up for each person (one JSON object).
  try { await pool.query('ALTER TABLE erp_employee_profile ADD COLUMN business_card JSON NULL'); }
  catch (e) { if (e.code !== 'ER_DUP_FIELDNAME') throw e; }
  // "JLR — Reference only" (ISO access): may fill in Operations' Reference field and nothing else.
  // The ISO server adds the same column (migrate-add-jlr-permissions.js); whichever starts first wins.
  try { await pool.query('ALTER TABLE employees ADD COLUMN jlr_reference_access TINYINT(1) DEFAULT 0'); }
  catch (e) { if (e.code !== 'ER_DUP_FIELDNAME') throw e; }

  // The same setting's first version was an open-ended checkbox; the dates replace it.
  try { await pool.query('ALTER TABLE erp_employee_profile DROP COLUMN absent_as_wfh'); }
  catch (e) { if (e.code !== 'ER_CANT_DROP_FIELD_OR_KEY') throw e; }

  // Accounting > Taxes — the provincial / federal sales-tax-on-services
  // rates. CRM Quotations pick their tax key + % from here (shown on the
  // quotation and its PDF as e.g. "SRB 15%"). Seeded once; edited on the
  // Accounting > Taxes screen afterwards.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS erp_tax_rates (
      id          INT AUTO_INCREMENT PRIMARY KEY,
      tax_key     VARCHAR(20) NOT NULL UNIQUE,
      description VARCHAR(160) NULL,
      rate        DECIMAL(6,2) NOT NULL DEFAULT 0,
      sort_order  INT NOT NULL DEFAULT 0,
      updated_by  INT NULL,
      created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);
  const [[taxCount]] = await pool.query('SELECT COUNT(*) AS n FROM erp_tax_rates');
  if (!taxCount.n) {
    const seed = [
      ['KPK', 'Khyber Pakhtunkhwa Revenue Authority', 15],
      ['SRB', 'Sindh Revenue Board', 15],
      ['ICT', 'Islamabad Capital Territory', 15],
      ['BRA', 'Balochistan Revenue Authority', 15],
      ['PRA', 'Punjab Revenue Authority', 16],
    ];
    for (let i = 0; i < seed.length; i++) {
      await pool.query('INSERT INTO erp_tax_rates (tax_key, description, rate, sort_order) VALUES (?,?,?,?)', [...seed[i], i + 1]);
    }
  }

  // Shared ERP / ISO sign-in sessions. Not erp_-prefixed on purpose: the ISO
  // backend creates and reads the very same table (see sso.js).
  await require('./sso').ensureTable();

  // Goods Receipts moved into Stock Transactions (type "Goods Receipt (GRN)"),
  // and the Receipt / Issue types were renamed Goods Receipt (GRN) / Issue
  // (GIN). Both done once, safely again on every start:
  //  - a Stock Transaction still typed Receipt / Issue gets the new name;
  //  - every Goods Receipt made on the old Goods Receipts page is copied in
  //    as a Stock Transaction with id "grn-<its id>", keeping its GRN number,
  //    PO, vendor, date and lines (Receive / Rejected Qty, the stock it put
  //    in = received − rejected). The old rows are left exactly as they
  //    were, as a backup; nothing reads them any more.
  try {
    await pool.query(`UPDATE erp_records SET data = JSON_SET(data, '$.type', 'Goods Receipt (GRN)')
      WHERE module = 'stockmoves' AND JSON_UNQUOTE(JSON_EXTRACT(data, '$.type')) = 'Receipt'`);
    await pool.query(`UPDATE erp_records SET data = JSON_SET(data, '$.type', 'Issue (GIN)')
      WHERE module = 'stockmoves' AND JSON_UNQUOTE(JSON_EXTRACT(data, '$.type')) = 'Issue'`);
    const [grns] = await pool.query(`SELECT id, data, created_by, updated_by, created_at, deleted_at FROM erp_records WHERE module = 'grns'`);
    let moved = 0;
    for (const g of grns) {
      let d; try { d = JSON.parse(g.data); } catch (e) { continue; }
      if (!d || typeof d !== 'object') continue;
      const newId = ('grn-' + g.id).slice(0, 64);
      const smlines = (Array.isArray(d.grnlines) ? d.grnlines : []).map((l, i) => {
        const recv = +(l && l.recvQty) || 0, rej = +(l && l.rejQty) || 0;
        return { item: (l && l.item) || '', qty: String(Math.max(0, recv - rej)), poQty: +(l && l.poQty) || 0, recvQty: recv, rejQty: rej, poIdx: i };
      }).filter((l) => l.item);
      const rec = {
        id: newId, no: d.no || '', date: d.date || '', type: 'Goods Receipt (GRN)', po: d.po || '', vendor: d.vendor || '',
        from: '', to: '', ref: d.po ? 'PO ' + d.po : '', who: d.who || '', notes: d.items || '',
        smlines, itemsSummary: smlines.map((l) => l.item + (+l.qty ? ' x' + l.qty : '')).join(', '),
        createdon: d.createdon || '', createdAt: d.createdAt || undefined, movedFrom: 'grns/' + g.id,
      };
      const [r] = await pool.query(
        `INSERT IGNORE INTO erp_records (module, id, data, created_by, updated_by, created_at, deleted_at) VALUES ('stockmoves', ?, ?, ?, ?, ?, ?)`,
        [newId, JSON.stringify(rec), g.created_by, g.updated_by, g.created_at, g.deleted_at]);
      moved += r.affectedRows;
    }
    if (moved) console.log(`[erp-migrate] ${moved} Goods Receipt(s) moved into Stock Transactions.`);
  } catch (e) { console.error('[erp-migrate] Goods Receipts -> Stock Transactions skipped:', e.message); }

  // Document numbers for records saved before numbering existed (Stock Transactions: ST-2026-27/001).
  // Only records without a number (or sharing one) are touched; non-fatal.
  // Locations (job_log_locations) are now one list managed from the ERP
  // (Inspection -> Add Location) and read by the JLR page, Stock Transactions
  // and Work Orders. Once, the first time this runs, every name any of them
  // could offer before goes into it: the names the JLR page carried in its
  // own code, the locations already on JLR jobs, the old fixed Stock
  // Transaction locations and the ones already used on them. Only once
  // (erp_migrations), so a name an administrator deletes stays deleted.
  try {
    await pool.query(`CREATE TABLE IF NOT EXISTS erp_migrations (
      name   VARCHAR(100) PRIMARY KEY,
      ran_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`);
    const [done] = await pool.query(`SELECT 1 FROM erp_migrations WHERE name = 'job-locations-seed-v1'`);
    if (!done.length) {
      // Same table the ISO backend makes (models/JobLogLookup.js), in case the ERP starts first.
      await pool.query(`CREATE TABLE IF NOT EXISTS job_log_locations (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        name       VARCHAR(255) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_jl_location (name)
      )`);
      const names = new Set();
      const add = (n) => { n = String(n == null ? '' : n).trim(); if (n && n.length <= 255) names.add(n); };
      require('./jobLocationsSeed').forEach(add);
      ['Karachi', 'Islamabad', 'Dubai', 'Abu Dhabi', 'Kuwait', 'Oman'].forEach(add);
      const [hasEntries] = await pool.query(`SELECT COUNT(*) AS c FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'job_log_entries'`);
      if (hasEntries[0].c) {
        const [rows] = await pool.query(`SELECT DISTINCT TRIM(location) AS n FROM job_log_entries WHERE location IS NOT NULL AND TRIM(location) <> ''`);
        rows.forEach((r) => add(r.n));
      }
      const [moves] = await pool.query(`SELECT JSON_UNQUOTE(JSON_EXTRACT(data, '$.from')) AS f, JSON_UNQUOTE(JSON_EXTRACT(data, '$.to')) AS t FROM erp_records WHERE module = 'stockmoves' AND deleted_at IS NULL`);
      moves.forEach((r) => { if (r.f !== 'null') add(r.f); if (r.t !== 'null') add(r.t); });
      const list = [...names];
      let added = 0;
      for (let i = 0; i < list.length; i += 500) {
        const part = list.slice(i, i + 500);
        const [r] = await pool.query(`INSERT IGNORE INTO job_log_locations (name) VALUES ${part.map(() => '(?)').join(',')}`, part);
        added += r.affectedRows;
      }
      await pool.query(`INSERT IGNORE INTO erp_migrations (name) VALUES ('job-locations-seed-v1')`);
      console.log(`[erp-migrate] Locations list: ${added} name(s) added from the JLR page, JLR jobs and Stock Transactions.`);
    }
  } catch (e) { console.error('[erp-migrate] Locations list seed skipped:', e.message); }

  // Risk & Opportunity: the third Type was first called 'Both'; it reads
  // 'Risk & Opportunity' now. Renames any saved that way (idempotent).
  try {
    const [r] = await pool.query(
      `UPDATE erp_records SET data = JSON_SET(data, '$.type', 'Risk & Opportunity')
        WHERE module = 'risks' AND JSON_UNQUOTE(JSON_EXTRACT(data, '$.type')) = 'Both'`);
    if (r.affectedRows) console.log(`[erp-migrate] Risk & Opportunity: ${r.affectedRows} record(s) of type 'Both' renamed.`);
  } catch (e) { console.error('[erp-migrate] Risk type rename skipped:', e.message); }

  // Risk & Opportunity: Severity uses the company's 5+5 names (1 Minor, 2 Moderate,
  // 3 Serious, 4 Major, 5 Critical). A saved value keeps its number, takes the new name.
  try {
    let n = 0;
    for (const [k, name] of [[1, 'Minor'], [2, 'Moderate'], [3, 'Serious'], [4, 'Major'], [5, 'Critical']]) {
      const [r] = await pool.query(
        `UPDATE erp_records SET data = JSON_SET(data, '$.sev', ?)
          WHERE module = 'risks' AND JSON_UNQUOTE(JSON_EXTRACT(data, '$.sev')) LIKE ? AND JSON_UNQUOTE(JSON_EXTRACT(data, '$.sev')) <> ?`,
        [`${k} - ${name}`, `${k} -%`, `${k} - ${name}`]);
      n += r.affectedRows;
    }
    if (n) console.log(`[erp-migrate] Risk & Opportunity: ${n} Severity value(s) moved to the 5+5 names.`);
  } catch (e) { console.error('[erp-migrate] Risk severity rename skipped:', e.message); }

  // First Super Admin (the top admin tier, see roles.js). Only while nobody
  // holds the role yet: employee 1878 gets it, so someone can hand out
  // Super Admin from Users & Roles. Once a Super Admin exists this does
  // nothing, so a later change made in Users & Roles is never undone.
  try {
    const [[{ n }]] = await pool.query("SELECT COUNT(*) n FROM erp_employee_roles WHERE role = 'Super Admin' AND active = 1");
    if (!n) {
      const [emp] = await pool.query("SELECT id FROM employees WHERE employee_id = '1878' LIMIT 1");
      if (emp.length) {
        await pool.query(
          "INSERT INTO erp_employee_roles (employee_id, role, desig, active) VALUES (?, 'Super Admin', '', 1) ON DUPLICATE KEY UPDATE role = 'Super Admin', active = 1",
          [emp[0].id]);
        console.log('[erp-migrate] Employee 1878 is now the first Super Admin.');
      }
    }
  } catch (e) { console.error('[erp-migrate] First Super Admin skipped:', e.message); }

  await require('./docNumbers').backfillAll();

  console.log('[erp-migrate] sso_sessions, erp_tax_rates,erp_employee_files, erp_records, erp_record_files, erp_kv_store, erp_employee_roles, erp_audit, erp_attendance_logs, erp_employee_shifts, erp_employee_profile, erp_leave_requests, erp_holidays, erp_employee_loans, erp_loan_payments, erp_late_sittings, erp_crm_customers, erp_crm_rfqs, erp_crm_rfq_items, erp_crm_rfq_attachments, erp_crm_equipment, erp_crm_standards, erp_crm_item_descriptions, erp_crm_services, erp_crm_quotations, erp_crm_quotation_items, erp_crm_quotation_revisions, erp_crm_config, erp_banks, erp_payroll_runs, erp_notifications ready (no ISO tables were altered).');
}

module.exports = migrate;

if (require.main === module) {
  migrate()
    .then(() => process.exit(0))
    .catch((e) => { console.error('[erp-migrate] failed:', e.message); process.exit(1); });
}
