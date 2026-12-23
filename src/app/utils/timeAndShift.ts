import { Shift, TeacherShift, Weekday } from "@prisma/client";
import AppError from "../error/AppError.js";
import httpCode from "./httpStatus.js";

export const DHAKA_TIMEZONE = "Asia/Dhaka";
export const DAY_SHIFT_START_MINUTES = 13 * 60 + 15; // 13:15 (795 mins)

const WEEKDAY_FROM_EN_LONG: Record<string, Weekday> = {
    Saturday: Weekday.SATURDAY,
    Sunday: Weekday.SUNDAY,
    Monday: Weekday.MONDAY,
    Tuesday: Weekday.TUESDAY,
    Wednesday: Weekday.WEDNESDAY,
    Thursday: Weekday.THURSDAY,
    Friday: Weekday.FRIDAY,
};

/**
 * Parses "08:00", "8:30", "13:15", or "01:30 PM" into minutes since midnight.
 * Returns null if the string cannot be parsed.
 */
export function parseTimeToMinutes(raw: string | null | undefined): number | null {
    if (!raw) return null;
    const trimmed = raw.trim().toUpperCase();
    const match = trimmed.match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/);
    if (!match) return null;

    let hours = Number(match[1]);
    const minutes = Number(match[2]);
    const meridiem = match[3];

    if (
        Number.isNaN(hours) ||
        Number.isNaN(minutes) ||
        minutes < 0 ||
        minutes > 59
    ) {
        return null;
    }

    if (meridiem === "PM" && hours < 12) {
        hours += 12;
    } else if (meridiem === "AM" && hours === 12) {
        hours = 0;
    }

    if (hours < 0 || hours > 23) return null;
    return hours * 60 + minutes;
}

/**
 * Resolves the current Weekday in Asia/Dhaka (UTC+6), avoiding UTC midnight drift.
 */
export function getDhakaWeekday(date: Date = new Date()): Weekday {
    const weekdayName = new Intl.DateTimeFormat("en-US", {
        timeZone: DHAKA_TIMEZONE,
        weekday: "long",
    }).format(date);

    return WEEKDAY_FROM_EN_LONG[weekdayName] ?? Weekday.SATURDAY;
}

/**
 * Infers Shift from a routine's startTime using minute-based comparison.
 * >= 13:15 (795 mins) => DAY, < 13:15 => MORNING.
 */
export function inferShiftFromStartTime(startTime: string): Shift | null {
    const minutes = parseTimeToMinutes(startTime);
    if (minutes === null) return null;
    return minutes >= DAY_SHIFT_START_MINUTES ? Shift.DAY : Shift.MORNING;
}

/**
 * Resolves the allowed Shift[] for a TeacherShift enum.
 */
export function resolveTeacherAllowedShifts(teacherShift: TeacherShift): Shift[] {
    if (teacherShift === TeacherShift.MORNING) return [Shift.MORNING];
    if (teacherShift === TeacherShift.DAY) return [Shift.DAY];
    return [Shift.MORNING, Shift.DAY];
}

/**
 * Ensures a teacher is permitted to access or be assigned to the target shift.
 * Throws 403 Forbidden if a single-shift teacher attempts cross-shift access.
 */
export function assertTeacherShiftAccess(
    teacherShift: TeacherShift,
    targetShift: Shift,
    context = "access this shift"
): void {
    if (teacherShift === TeacherShift.BOTH) return;
    if (teacherShift !== (targetShift as string)) {
        throw new AppError(
            httpCode.FORBIDDEN,
            `Shift isolation violation: ${teacherShift} teacher cannot ${context} (${targetShift})`
        );
    }
}

/**
 * Computes a Prisma `shift` filter for teacher-scoped queries.
 * - Single-shift teachers: always hard-filtered to their shift (403 if requesting other shift).
 * - BOTH-shift teachers: optional requestedShift filter, or undefined (returns both).
 */
export function resolveTeacherQueryShiftFilter(
    teacherShift: TeacherShift,
    requestedShift?: Shift
): { shift?: Shift } {
    if (requestedShift) {
        assertTeacherShiftAccess(teacherShift, requestedShift, "query data for another shift");
        return { shift: requestedShift };
    }
    if (teacherShift === TeacherShift.MORNING) return { shift: Shift.MORNING };
    if (teacherShift === TeacherShift.DAY) return { shift: Shift.DAY };
    return {};
}

/**
 * Strictly filters routines by student's shift (using explicit `shift` field) and sorts by startTime.
 */
export function filterRoutinesByStudentShift<T extends { startTime: string; shift?: Shift }>(
    routines: T[],
    studentShift: Shift
): T[] {
    const filtered = routines.filter((r) =>
        r.shift ? r.shift === studentShift : inferShiftFromStartTime(r.startTime) === studentShift
    );

    return [...filtered].sort((a, b) => {
        const aMins = parseTimeToMinutes(a.startTime) ?? Number.MAX_SAFE_INTEGER;
        const bMins = parseTimeToMinutes(b.startTime) ?? Number.MAX_SAFE_INTEGER;
        return aMins - bMins;
    });
}
