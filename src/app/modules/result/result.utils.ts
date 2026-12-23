import fs from "fs";
import path from "path";
import xlsx from "xlsx";
import csvParser from "csv-parser";
import type { Prisma, ResultStatus } from "@prisma/client";
import {
    calculateWeightedCgpa,
    parseReferredSubjectCodes,
    type ParsedReferredSubject,
} from "./btebRules.js";

export interface RawImportedResultRow {
    roll: string;
    status: ResultStatus;
    gpa: number | null;
    totalSubjects: number;
    passedSubjects: number;
    referredSubjects: ParsedReferredSubject[];
    rawRemark: string | null;
}

function getField(row: Record<string, unknown>, candidates: string[]): string {
    const normalizedMap = new Map<string, unknown>();
    for (const [key, val] of Object.entries(row)) {
        normalizedMap.set(key.trim().toLowerCase().replace(/[\s_-]+/g, ""), val);
    }

    for (const candidate of candidates) {
        const normKey = candidate.toLowerCase().replace(/[\s_-]+/g, "");
        const val = normalizedMap.get(normKey);
        if (val !== undefined && val !== null && String(val).trim() !== "") {
            return String(val).trim();
        }
    }
    return "";
}

function normalizeResultStatus(raw: string, gpa: number | null, refCount: number): ResultStatus {
    const upper = raw.toUpperCase().trim();
    if (upper === "PASSED" || upper === "PASS" || upper === "P") return "PASSED";
    if (upper === "REFERRED" || upper === "REF" || upper === "R") return "REFERRED";
    if (upper === "DROPPED" || upper === "DROP" || upper === "D" || upper === "FAIL") return "DROPPED";
    if (upper === "WITHHELD" || upper === "WH" || upper === "HELD") return "WITHHELD";
    if (upper === "ABSENT" || upper === "AB") return "ABSENT";
    if (upper === "EXPELLED" || upper === "EXP") return "EXPELLED";

    if (refCount > 0) return "REFERRED";
    if (gpa !== null && gpa > 0) return "PASSED";
    return "WITHHELD";
}

function mapRawRow(row: Record<string, unknown>): RawImportedResultRow | null {
    const roll = getField(row, ["roll", "rollno", "boardroll", "studentroll"]);
    if (!roll) return null;

    const gpaRaw = getField(row, ["gpa", "cgpa", "grade", "point"]);
    const parsedGpa = gpaRaw !== "" && !Number.isNaN(Number(gpaRaw)) ? Number(gpaRaw) : null;

    const refRaw = getField(row, [
        "referred",
        "referredsubjects",
        "referredcodes",
        "backlogs",
        "failedsubjects",
        "remark",
        "rawremark",
    ]);
    const referredSubjects = parseReferredSubjectCodes(refRaw);

    const statusRaw = getField(row, ["status", "resultstatus", "result"]);
    const status = normalizeResultStatus(statusRaw, parsedGpa, referredSubjects.length);

    // GPA must be null while REFERRED / WITHHELD / EXPELLED / DROPPED / ABSENT
    const finalGpa = status === "PASSED" ? parsedGpa : null;

    const totalRaw = getField(row, ["totalsubjects", "total", "subjects"]);
    const passedRaw = getField(row, ["passedsubjects", "passed"]);

    const totalSubjects =
        totalRaw !== "" && !Number.isNaN(Number(totalRaw))
            ? Math.max(0, Math.floor(Number(totalRaw)))
            : Math.max(referredSubjects.length, 6);

    const passedSubjects =
        passedRaw !== "" && !Number.isNaN(Number(passedRaw))
            ? Math.max(0, Math.floor(Number(passedRaw)))
            : status === "PASSED"
              ? totalSubjects
              : Math.max(0, totalSubjects - referredSubjects.length);

    return {
        roll,
        status,
        gpa: finalGpa,
        totalSubjects,
        passedSubjects,
        referredSubjects,
        rawRemark: refRaw || null,
    };
}

export async function parseResultFile(filePath: string): Promise<RawImportedResultRow[]> {
    const ext = path.extname(filePath).toLowerCase();
    let rawRows: Record<string, unknown>[] = [];

    if (ext === ".csv") {
        rawRows = await new Promise((resolve, reject) => {
            const rows: Record<string, unknown>[] = [];
            fs.createReadStream(filePath)
                .pipe(csvParser())
                .on("data", (data: Record<string, unknown>) => rows.push(data))
                .on("end", () => resolve(rows))
                .on("error", (err: Error) => reject(err));
        });
    } else {
        const workbook = xlsx.readFile(filePath);
        const firstSheetName = workbook.SheetNames[0];
        if (!firstSheetName) return [];
        const sheet = workbook.Sheets[firstSheetName];
        if (!sheet) return [];
        rawRows = xlsx.utils.sheet_to_json<Record<string, unknown>>(sheet, {
            defval: "",
        });
    }

    const mapped: RawImportedResultRow[] = [];
    for (const row of rawRows) {
        const parsed = mapRawRow(row);
        if (parsed) mapped.push(parsed);
    }
    return mapped;
}

/**
 * Recompute and persist Student.currentCgpa if all 8 semesters are PASSED
 * and there are 0 PENDING ReferredBacklogs.
 */
export async function recomputeStudentCgpa(
    tx: Prisma.TransactionClient,
    studentId: string
): Promise<number | null> {
    const [pendingBacklogs, results] = await Promise.all([
        tx.referredBacklog.count({
            where: { studentId, status: "PENDING" },
        }),
        tx.semesterResult.findMany({
            where: { studentId },
            orderBy: { updatedAt: "desc" },
            include: { semester: { select: { number: true } } },
        }),
    ]);

    // Take latest result per semester number
    const latestBySem = new Map<number, { semesterNumber: number; gpa: number | null; status: ResultStatus }>();
    for (const r of results) {
        if (!latestBySem.has(r.semester.number)) {
            latestBySem.set(r.semester.number, {
                semesterNumber: r.semester.number,
                gpa: r.gpa,
                status: r.status,
            });
        }
    }

    const cgpa = calculateWeightedCgpa(Array.from(latestBySem.values()), pendingBacklogs);

    await tx.student.update({
        where: { id: studentId },
        data: { currentCgpa: cgpa },
    });

    return cgpa;
}
