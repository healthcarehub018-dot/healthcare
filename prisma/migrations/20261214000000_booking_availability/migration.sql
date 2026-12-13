-- Booking & availability (additive): structured appointment slots,
-- doctor schedules/time-off, optional service fee/duration config, and a
-- database-level double-booking guard. No existing columns are changed.

-- 1. Appointment: structured slot + booking metadata -------------------------
ALTER TABLE "Appointment" ADD COLUMN "reference" TEXT;
ALTER TABLE "Appointment" ADD COLUMN "startAt" TIMESTAMP(3);
ALTER TABLE "Appointment" ADD COLUMN "endAt" TIMESTAMP(3);
ALTER TABLE "Appointment" ADD COLUMN "durationMinutes" INTEGER;
ALTER TABLE "Appointment" ADD COLUMN "appointmentType" TEXT NOT NULL DEFAULT 'IN_PERSON';
ALTER TABLE "Appointment" ADD COLUMN "statusReason" TEXT;
ALTER TABLE "Appointment" ADD COLUMN "rescheduleRequest" TEXT;
ALTER TABLE "Appointment" ADD COLUMN "idempotencyKey" TEXT;
ALTER TABLE "Appointment" ADD COLUMN "cancelledAt" TIMESTAMP(3);
ALTER TABLE "Appointment" ADD COLUMN "source" TEXT NOT NULL DEFAULT 'STAFF';

CREATE UNIQUE INDEX "Appointment_reference_key" ON "Appointment"("reference");
CREATE UNIQUE INDEX "Appointment_idempotencyKey_key" ON "Appointment"("idempotencyKey");
CREATE INDEX "Appointment_startAt_idx" ON "Appointment"("startAt");
CREATE INDEX "Appointment_doctorId_startAt_idx" ON "Appointment"("doctorId", "startAt");
CREATE INDEX "Appointment_status_startAt_idx" ON "Appointment"("status", "startAt");

-- 2. Doctor weekly working hours --------------------------------------------
CREATE TABLE "DoctorSchedule" (
    "id" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,
    "weekday" INTEGER NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "breakStart" TEXT,
    "breakEnd" TEXT,
    "slotDurationMinutes" INTEGER NOT NULL DEFAULT 30,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DoctorSchedule_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "DoctorSchedule_doctorId_weekday_key" ON "DoctorSchedule"("doctorId", "weekday");
CREATE INDEX "DoctorSchedule_doctorId_active_idx" ON "DoctorSchedule"("doctorId", "active");

ALTER TABLE "DoctorSchedule" ADD CONSTRAINT "DoctorSchedule_doctorId_fkey"
    FOREIGN KEY ("doctorId") REFERENCES "AdminUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 3. Doctor full-day absence (holiday / leave) ------------------------------
CREATE TABLE "DoctorTimeOff" (
    "id" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DoctorTimeOff_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "DoctorTimeOff_doctorId_date_key" ON "DoctorTimeOff"("doctorId", "date");

ALTER TABLE "DoctorTimeOff" ADD CONSTRAINT "DoctorTimeOff_doctorId_fkey"
    FOREIGN KEY ("doctorId") REFERENCES "AdminUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 4. Service: optional booking fee / duration (NULL = not configured) -------
ALTER TABLE "Service" ADD COLUMN "consultationFeePaise" INTEGER;
ALTER TABLE "Service" ADD COLUMN "durationMinutes" INTEGER;

-- 5. Double-booking guard at the database level ----------------------------
-- Two active appointments for the same doctor may never overlap in time.
-- Adjacent slots touch only at the boundary (tstzrange is [a,b)) so back-to-
-- back bookings stay legal. Rows with NULL startAt (legacy free-text records)
-- are outside the constraint's WHERE clause.
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_no_overlap"
    EXCLUDE USING gist (
        "doctorId" WITH =,
        tstzrange("startAt" AT TIME ZONE 'UTC', "endAt" AT TIME ZONE 'UTC') WITH &&
    )
    WHERE (
        "doctorId" IS NOT NULL
        AND "startAt" IS NOT NULL
        AND "endAt" IS NOT NULL
        AND "status" IN ('REQUESTED', 'CONFIRMED', 'RESCHEDULE_REQUESTED')
    );
