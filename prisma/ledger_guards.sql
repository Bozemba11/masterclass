-- =============================================================================
-- ledger_guards.sql
-- Constraints Prisma cannot express. Append this to the FIRST migration:
--   npx prisma migrate dev --create-only --name init
--   (paste this file's contents at the end of the generated migration.sql)
--   npx prisma migrate dev
-- Column names are Prisma's camelCase, so they must be double-quoted.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Value sanity (CHECK constraints)
-- ---------------------------------------------------------------------------
ALTER TABLE "ledger_entries"
  ADD CONSTRAINT "ledger_amount_positive" CHECK ("amount" > 0);
ALTER TABLE "invoices"
  ADD CONSTRAINT "invoice_total_positive" CHECK ("totalAmount" > 0);
ALTER TABLE "payments"
  ADD CONSTRAINT "payment_amount_positive" CHECK ("amount" > 0);
ALTER TABLE "payment_allocations"
  ADD CONSTRAINT "allocation_amount_positive" CHECK ("amount" > 0);

ALTER TABLE "tuition_arrangements"
  ADD CONSTRAINT "arrangement_rate_non_negative" CHECK ("rate" >= 0),
  ADD CONSTRAINT "arrangement_dates_ordered" CHECK ("endsAt" IS NULL OR "endsAt" > "startsAt");
ALTER TABLE "lesson_schedules"
  ADD CONSTRAINT "schedule_duration_positive" CHECK ("durationMinutes" > 0);
ALTER TABLE "teaching_sessions"
  ADD CONSTRAINT "session_times_ordered" CHECK ("scheduledEnd" > "scheduledStart");

-- ---------------------------------------------------------------------------
-- 2. Ledger shape: each entry type must link to the right source row
-- ---------------------------------------------------------------------------
ALTER TABLE "ledger_entries"
  ADD CONSTRAINT "ledger_entry_shape" CHECK (
       ("entryType" = 'INVOICE'    AND "direction" = 'DEBIT'  AND "invoiceId" IS NOT NULL AND "paymentId" IS NULL)
    OR ("entryType" = 'PAYMENT'    AND "direction" = 'CREDIT' AND "paymentId" IS NOT NULL AND "invoiceId" IS NULL)
    OR ("entryType" = 'REVERSAL'   AND "reversesEntryId" IS NOT NULL)
    OR ("entryType" = 'ADJUSTMENT' AND "memo" IS NOT NULL)
  );

-- An invoice / payment is posted to the ledger exactly once
-- (its reversal is a separate REVERSAL row, so these are partial indexes).
CREATE UNIQUE INDEX "ledger_one_entry_per_invoice"
  ON "ledger_entries" ("invoiceId") WHERE "entryType" = 'INVOICE';
CREATE UNIQUE INDEX "ledger_one_entry_per_payment"
  ON "ledger_entries" ("paymentId") WHERE "entryType" = 'PAYMENT';

-- At most one primary payer per student.
CREATE UNIQUE INDEX "student_one_primary_payer"
  ON "student_guardians" ("studentId") WHERE "isPrimaryPayer";

-- ---------------------------------------------------------------------------
-- 3. Append-only enforcement (the ONE deliberate use of DB triggers)
--    Application-level audit logging stays in the app (rule 4); these triggers
--    exist only so that no bug, script or psql session can rewrite money history.
--    Alternative with no triggers: REVOKE UPDATE, DELETE, TRUNCATE on these
--    tables from the application's DB role.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION forbid_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% on "%" is forbidden: table is append-only', TG_OP, TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation';
END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['ledger_entries', 'invoices', 'payments', 'payment_allocations']
  LOOP
    EXECUTE format(
      'CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION forbid_mutation()',
      t || '_append_only', t);
    EXECUTE format(
      'CREATE TRIGGER %I BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation()',
      t || '_no_truncate', t);
  END LOOP;
END
$$;

-- ---------------------------------------------------------------------------
-- 4. OPTIONAL: forbid double-booking a teacher (disabled — confirm that group
--    classes, where one teacher legitimately has overlapping sessions, are
--    not a requirement before enabling).
-- ---------------------------------------------------------------------------
-- CREATE EXTENSION IF NOT EXISTS btree_gist;
-- ALTER TABLE "teaching_sessions"
--   ADD CONSTRAINT "teacher_no_overlap"
--   EXCLUDE USING gist (
--     "teacherId" WITH =,
--     tstzrange("scheduledStart", "scheduledEnd") WITH &&
--   ) WHERE ("status" = 'SCHEDULED');
