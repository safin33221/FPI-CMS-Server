-- Safe, non-destructive, shadow-DB-compatible migration to enforce strict MORNING vs DAY shift isolation

DO $$ BEGIN
    CREATE TYPE "Shift" AS ENUM ('MORNING', 'DAY');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE "TeacherShift" AS ENUM ('MORNING', 'DAY', 'BOTH');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- 1. Teacher.shift (MORNING | DAY | BOTH)
ALTER TABLE "Teacher" ADD COLUMN IF NOT EXISTS "shift" "TeacherShift" NOT NULL DEFAULT 'BOTH';
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'Teacher' AND column_name = 'primaryShift'
    ) THEN
        EXECUTE '
            UPDATE "Teacher"
            SET "shift" = CASE
                WHEN "primaryShift"::text = ''MORNING'' THEN ''MORNING''::"TeacherShift"
                WHEN "primaryShift"::text = ''DAY'' THEN ''DAY''::"TeacherShift"
                ELSE ''BOTH''::"TeacherShift"
            END
        ';
    END IF;
END $$;

-- 2. TeachingAssignment.shift (MORNING | DAY)
ALTER TABLE "TeachingAssignment" ADD COLUMN IF NOT EXISTS "shift" "Shift" NOT NULL DEFAULT 'MORNING';
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'Teacher' AND column_name = 'primaryShift'
    ) THEN
        EXECUTE '
            UPDATE "TeachingAssignment" ta
            SET "shift" = ''DAY''::"Shift"
            FROM "Teacher" t
            WHERE ta."teacherId" = t."id" AND t."primaryShift"::text = ''DAY''
        ';
    END IF;
END $$;

DROP INDEX IF EXISTS "TeachingAssignment_teacherId_subjectAssignmentId_key";
CREATE UNIQUE INDEX IF NOT EXISTS "TeachingAssignment_teacherId_subjectAssignmentId_shift_key"
    ON "TeachingAssignment"("teacherId", "subjectAssignmentId", "shift");
CREATE INDEX IF NOT EXISTS "TeachingAssignment_subjectAssignmentId_shift_idx"
    ON "TeachingAssignment"("subjectAssignmentId", "shift");
CREATE INDEX IF NOT EXISTS "TeachingAssignment_teacherId_shift_idx"
    ON "TeachingAssignment"("teacherId", "shift");

-- 3. ClassRoutine.shift (MORNING | DAY)
ALTER TABLE "ClassRoutine" ADD COLUMN IF NOT EXISTS "shift" "Shift" NOT NULL DEFAULT 'MORNING';
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'Teacher' AND column_name = 'primaryShift'
    ) THEN
        EXECUTE '
            UPDATE "ClassRoutine" cr
            SET "shift" = ''DAY''::"Shift"
            FROM "Teacher" t
            WHERE cr."teacherId" = t."id"
              AND (cr."startTime" >= ''13:15'' OR t."primaryShift"::text = ''DAY'')
        ';
    ELSE
        UPDATE "ClassRoutine"
        SET "shift" = 'DAY'::"Shift"
        WHERE "startTime" >= '13:15';
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS "ClassRoutine_subjectAssignmentId_shift_day_idx"
    ON "ClassRoutine"("subjectAssignmentId", "shift", "day");
CREATE INDEX IF NOT EXISTS "ClassRoutine_teacherId_shift_day_idx"
    ON "ClassRoutine"("teacherId", "shift", "day");

-- 4. AttendanceRecord.shift (MORNING | DAY)
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'AttendanceRecord'
    ) THEN
        ALTER TABLE "AttendanceRecord" ADD COLUMN IF NOT EXISTS "shift" "Shift" NOT NULL DEFAULT 'MORNING';

        IF EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'Student' AND column_name = 'shift'
        ) THEN
            EXECUTE '
                UPDATE "AttendanceRecord" ar
                SET "shift" = s."shift"
                FROM "Student" s
                WHERE ar."studentId" = s."id"
            ';
        END IF;

        CREATE INDEX IF NOT EXISTS "AttendanceRecord_subjectAssignmentId_shift_date_idx"
            ON "AttendanceRecord"("subjectAssignmentId", "shift", "date");
    END IF;
END $$;

-- 5. AttendanceSession.shift (String? -> Shift NOT NULL DEFAULT 'MORNING')
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'AttendanceSession'
    ) THEN
        IF EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'AttendanceSession' AND column_name = 'shift' AND data_type = 'text'
        ) THEN
            ALTER TABLE "AttendanceSession"
                ALTER COLUMN "shift" TYPE "Shift"
                USING (
                    CASE
                        WHEN UPPER(COALESCE("shift", '')) = 'DAY' THEN 'DAY'::"Shift"
                        ELSE 'MORNING'::"Shift"
                    END
                );
        ELSE
            ALTER TABLE "AttendanceSession" ADD COLUMN IF NOT EXISTS "shift" "Shift" NOT NULL DEFAULT 'MORNING';
        END IF;

        ALTER TABLE "AttendanceSession" ALTER COLUMN "shift" SET DEFAULT 'MORNING'::"Shift";
        UPDATE "AttendanceSession" SET "shift" = 'MORNING'::"Shift" WHERE "shift" IS NULL;
        ALTER TABLE "AttendanceSession" ALTER COLUMN "shift" SET NOT NULL;

        CREATE INDEX IF NOT EXISTS "AttendanceSession_subjectAssignmentId_shift_date_status_idx"
            ON "AttendanceSession"("subjectAssignmentId", "shift", "date", "status");
    END IF;
END $$;
