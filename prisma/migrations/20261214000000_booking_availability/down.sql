-- Reversal for 20261214000000_booking_availability (additive only).
-- Drops the new constraint, tables, columns and indexes. Existing legacy
-- appointment rows are untouched (their new columns are simply removed).
-- The btree_gist extension is intentionally left installed: dropping a
-- shared extension could break other objects.

ALTER TABLE "Appointment" DROP CONSTRAINT IF EXISTS "Appointment_no_overlap";

DROP INDEX IF EXISTS "Appointment_status_startAt_idx";
DROP INDEX IF EXISTS "Appointment_doctorId_startAt_idx";
DROP INDEX IF EXISTS "Appointment_startAt_idx";
DROP INDEX IF EXISTS "Appointment_idempotencyKey_key";
DROP INDEX IF EXISTS "Appointment_reference_key";

ALTER TABLE "Appointment" DROP COLUMN IF EXISTS "source";
ALTER TABLE "Appointment" DROP COLUMN IF EXISTS "cancelledAt";
ALTER TABLE "Appointment" DROP COLUMN IF EXISTS "idempotencyKey";
ALTER TABLE "Appointment" DROP COLUMN IF EXISTS "rescheduleRequest";
ALTER TABLE "Appointment" DROP COLUMN IF EXISTS "statusReason";
ALTER TABLE "Appointment" DROP COLUMN IF EXISTS "appointmentType";
ALTER TABLE "Appointment" DROP COLUMN IF EXISTS "durationMinutes";
ALTER TABLE "Appointment" DROP COLUMN IF EXISTS "endAt";
ALTER TABLE "Appointment" DROP COLUMN IF EXISTS "startAt";
ALTER TABLE "Appointment" DROP COLUMN IF EXISTS "reference";

DROP TABLE IF EXISTS "DoctorTimeOff";
DROP TABLE IF EXISTS "DoctorSchedule";

ALTER TABLE "Service" DROP COLUMN IF EXISTS "durationMinutes";
ALTER TABLE "Service" DROP COLUMN IF EXISTS "consultationFeePaise";
