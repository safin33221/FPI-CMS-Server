-- Safe, non-destructive migration to enforce strict MORNING vs DAY shift isolation

DO $$ BEGIN
    CREATE TYPE "TeacherShift" AS ENUM ('MORNING', 'DAY', 'BOTH');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- 1. Teacher.shift (MORNING | DAY | BOTH)
ALTER TABLE "Teacher" ADD COLUMN IF NOT EXISTS "shift" "TeacherShift" NOT NULL DEFAULT 'BOTH';
UPDATE "Teacher"
SET "shift" = CASE
    WHEN "primaryShift" = 'MORNING' THEN 'MORNING'::"TeacherShift"
    WHEN "primaryShift" = 'DAY' THEN 'DAY'::"TeacherShift"
    ELSE 'BOTH'::"TeacherShift"
END;

-- 2. TeachingAssignment.shift (MORNING | DAY)
ALTER TABLE "TeachingAssignment" ADD COLUMN IF NOT EXISTS "shift" "Shift" NOT NULL DEFAULT 'MORNING';
UPDATE "TeachingAssignment" ta
SET "shift" = 'DAY'::"Shift"
FROM "Teacher" t
WHERE ta."teacherId" = t."id" AND t."primaryShift" = 'DAY';

DROP INDEX IF EXISTS "TeachingAssignment_teacherId_subjectAssignmentId_key";
CREATE UNIQUE INDEX IF NOT EXISTS "TeachingAssignment_teacherId_subjectAssignmentId_shift_key"
    ON "TeachingAssignment"("teacherId", "subjectAssignmentId", "shift");
CREATE INDEX IF NOT EXISTS "TeachingAssignment_subjectAssignmentId_shift_idx"
    ON "TeachingAssignment"("subjectAssignmentId", "shift");
CREATE INDEX IF NOT EXISTS "TeachingAssignment_teacherId_shift_idx"
    ON "TeachingAssignment"("teacherId", "shift");

-- 3. ClassRoutine.shift (MORNING | DAY)
ALTER TABLE "ClassRoutine" ADD COLUMN IF NOT EXISTS "shift" "Shift" NOT NULL DEFAULT 'MORNING';
UPDATE "ClassRoutine" cr
SET "shift" = 'DAY'::"Shift"
FROM "Teacher" t
WHERE cr."teacherId" = t."id"
  AND (cr."startTime" >= '13:15' OR t."primaryShift" = 'DAY');

CREATE INDEX IF NOT EXISTS "ClassRoutine_subjectAssignmentId_shift_day_idx"
    ON "ClassRoutine"("subjectAssignmentId", "shift", "day");
CREATE INDEX IF NOT EXISTS "ClassRoutine_teacherId_shift_day_idx"
    ON "ClassRoutine"("teacherId", "shift", "day");

-- 4. AttendanceRecord.shift (MORNING | DAY)
ALTER TABLE "AttendanceRecord" ADD COLUMN IF NOT EXISTS "shift" "Shift" NOT NULL DEFAULT 'MORNING';
UPDATE "AttendanceRecord" ar
SET "shift" = s."shift"
FROM "Student" s
WHERE ar."studentId" = s."id";

CREATE INDEX IF NOT EXISTS "AttendanceRecord_subjectAssignmentId_shift_date_idx"
    ON "AttendanceRecord"("subjectAssignmentId", "shift", "date");

-- 5. AttendanceSession.shift (String? -> Shift NOT NULL DEFAULT 'MORNING')
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'AttendanceSession' AND column_name = 'shift' AND data_type = 'text'
    ) THEN
        ALTER TABLE "AttendanceSession"
            ALTER COLUMN "shift" TYPE "Shift"
            USING (
                CASE
                    WHEN UPPER(COALESCE("shift", '')) = 'DAY' THEN 'DAY'::"Shift"
                    ELSE 'MORNING'::"Shift"
                END
            );
    END IF;
END $$;

ALTER TABLE "AttendanceSession" ALTER COLUMN "shift" SET DEFAULT 'MORNING'::"Shift";
UPDATE "AttendanceSession" SET "shift" = 'MORNING'::"Shift" WHERE "shift" IS NULL;
ALTER TABLE "AttendanceSession" ALTER COLUMN "shift" SET NOT NULL;

CREATE INDEX IF NOT EXISTS "AttendanceSession_subjectAssignmentId_shift_date_status_idx"
    ON "AttendanceSession"("subjectAssignmentId", "shift", "date", "status");
