import { StudentStatus } from "@prisma/client";

/**
 * Statuses excluded from active attendance lists and future fee generation.
 */
export const INACTIVE_STUDENT_STATUSES: StudentStatus[] = [
    StudentStatus.DROPPED,
    StudentStatus.DROPPED_OUT,
    StudentStatus.TRANSFERRED,
    StudentStatus.TRANSFERRED_OUT,
    StudentStatus.GRADUATED,
];

/**
 * Statuses restricted to read-only portal access (can view past results/receipts,
 * cannot submit attendance or requests).
 */
export const READONLY_STUDENT_STATUSES: StudentStatus[] = [
    ...INACTIVE_STUDENT_STATUSES,
    StudentStatus.SUSPENDED,
];

export const isReadOnlyStudentStatus = (status: StudentStatus): boolean =>
    READONLY_STUDENT_STATUSES.includes(status);
