import type {
    BacklogFailType,
    BtebRegulation,
    PromotionOutcome,
    ResultStatus,
} from "@prisma/client";

export interface ParsedReferredSubject {
    subjectCode: string;
    failType: BacklogFailType;
}

export interface PromotionEvaluationInput {
    regulation: BtebRegulation;
    semesterNumber: number; // 1..8
    status: ResultStatus;
    passedSubjects: number;
    referredCount: number;
    hasTcPcFail: boolean;
    /** Total pending backlogs across semesters 1..6 (including current semester's referred subjects) */
    totalPendingBacklogsSem1To6?: number;
    /** Total pending backlogs across semesters 1..7 (used for 8th semester graduation guard) */
    totalPendingBacklogsSem1To7?: number;
}

export interface SemesterGpaInput {
    semesterNumber: number;
    gpa: number | null;
    status: ResultStatus;
}

export const BTEB_SEMESTER_WEIGHTS: Record<number, number> = {
    1: 0.05,
    2: 0.05,
    3: 0.1,
    4: 0.1,
    5: 0.2,
    6: 0.2,
    7: 0.2,
    8: 0.1,
};

const NON_NORMAL_STATUSES: ReadonlySet<ResultStatus> = new Set([
    "WITHHELD",
    "ABSENT",
    "EXPELLED",
]);

/**
 * Normalize a BTEB fail-type token inside parentheses, e.g. "T", "P", "T,P", "TP", "TC", "PC".
 */
function normalizeFailType(rawType: string): BacklogFailType | null {
    const cleaned = rawType
        .toUpperCase()
        .replace(/[\s,+/&]+/g, "")
        .trim();

    if (cleaned === "T") return "T";
    if (cleaned === "P") return "P";
    if (cleaned === "TP" || cleaned === "PT") return "TP";
    if (cleaned === "TC") return "TC";
    if (cleaned === "PC") return "PC";
    return null;
}

/**
 * Parse a BTEB referred subjects string such as:
 * "25912(T), 28511(P), 25913(T,P), 25914(TC)"
 */
export function parseReferredSubjectCodes(
    raw: string | null | undefined
): ParsedReferredSubject[] {
    if (!raw) return [];
    const trimmed = raw.trim();
    if (!trimmed) return [];

    const results: ParsedReferredSubject[] = [];
    const seen = new Set<string>();

    // Match patterns like 25912(T), 25913(T,P), 25914 (TC), etc.
    const pattern = /([A-Za-z0-9-]+)\s*\(([^)]+)\)/g;
    let match: RegExpExecArray | null;

    while ((match = pattern.exec(trimmed)) !== null) {
        const subjectCode = match[1]?.trim().toUpperCase();
        const rawType = match[2]?.trim();
        if (!subjectCode || !rawType) continue;

        const failType = normalizeFailType(rawType);
        if (!failType) continue;

        if (!seen.has(subjectCode)) {
            seen.add(subjectCode);
            results.push({ subjectCode, failType });
        }
    }

    return results;
}

/**
 * Pure BTEB promotion eligibility calculator for Regulation 2022 (Revised Clause 5.0)
 * and Regulation 2016.
 */
export function evaluatePromotionOutcome(
    input: PromotionEvaluationInput
): PromotionOutcome {
    const {
        regulation,
        semesterNumber,
        status,
        passedSubjects,
        referredCount,
        hasTcPcFail,
        totalPendingBacklogsSem1To6 = referredCount,
        totalPendingBacklogsSem1To7 = 0,
    } = input;

    // Non-Normal Status Guard: never auto-promote or graduate
    if (NON_NORMAL_STATUSES.has(status)) {
        return "HELD_PENDING_RESULT";
    }

    // 8th Semester Graduation Guard (applies to both 2022 and 2016)
    if (semesterNumber === 8) {
        if (status === "PASSED" && totalPendingBacklogsSem1To7 === 0 && referredCount === 0) {
            return "GRADUATED";
        }
        return "COMPLETED_WITH_PENDING_REFERRED";
    }

    if (regulation === "REGULATION_2022") {
        // Semester 7 -> 8: Eligible for Industrial Attachment regardless of final fails
        // (unless WITHHELD / ABSENT / EXPELLED handled above)
        if (semesterNumber === 7) {
            return referredCount > 0 || status === "REFERRED" || status === "DROPPED"
                ? "PROMOTED_WITH_REFERRED"
                : "PROMOTED";
        }

        // Semesters 1..6: TC/PC fail is always DROPPED_RETAINED
        if (hasTcPcFail) {
            return "DROPPED_RETAINED";
        }

        // Semesters 1..5
        if (semesterNumber >= 1 && semesterNumber <= 5) {
            if (passedSubjects < 2) {
                return "DROPPED_RETAINED";
            }
            return referredCount > 0 ? "PROMOTED_WITH_REFERRED" : "PROMOTED";
        }

        // Semester 6: passedSubjects >= 2 AND total pending backlogs across Sem 1..6 <= 12
        if (semesterNumber === 6) {
            if (passedSubjects < 2 || totalPendingBacklogsSem1To6 > 12) {
                return "DROPPED_RETAINED";
            }
            return referredCount > 0 ? "PROMOTED_WITH_REFERRED" : "PROMOTED";
        }
    }

    // REGULATION_2016
    if (hasTcPcFail || status === "DROPPED") {
        return "DROPPED_RETAINED";
    }

    if (referredCount === 0) {
        return "PROMOTED";
    }
    if (referredCount <= 3) {
        return "PROMOTED_WITH_REFERRED";
    }
    return "DROPPED_RETAINED";
}

/**
 * Official BTEB Weighted CGPA Formula (2022 & 2016):
 * 1st: 5%, 2nd: 5%, 3rd: 10%, 4th: 10%, 5th: 20%, 6th: 20%, 7th: 20%, 8th: 10%
 *
 * Returns null unless all 8 semesters (1..8) are PASSED with a valid GPA
 * AND pendingBacklogCount === 0.
 */
export function calculateWeightedCgpa(
    semesters: SemesterGpaInput[],
    pendingBacklogCount: number
): number | null {
    if (pendingBacklogCount > 0) {
        return null;
    }

    const gpaBySem = new Map<number, number>();
    for (const sem of semesters) {
        if (sem.status !== "PASSED" || sem.gpa === null || sem.gpa === undefined) {
            continue;
        }
        gpaBySem.set(sem.semesterNumber, sem.gpa);
    }

    let weightedSum = 0;
    for (let semNum = 1; semNum <= 8; semNum++) {
        const gpa = gpaBySem.get(semNum);
        const weight = BTEB_SEMESTER_WEIGHTS[semNum];
        if (gpa === undefined || weight === undefined) {
            return null;
        }
        weightedSum += gpa * weight;
    }

    return Math.round(weightedSum * 100) / 100;
}
