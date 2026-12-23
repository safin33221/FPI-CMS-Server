import fs from "fs";
import type {
    BacklogFailType,
    BacklogStatus,
    Prisma,
    PromotionOutcome,
    ResultStatus,
} from "@prisma/client";
import { prisma } from "../../../lib/prisma.js";
import AppError from "../../error/AppError.js";
import httpCode from "../../utils/httpStatus.js";
import { recordAuditLog } from "../../utils/auditLog.js";
import { getLeadershipScope } from "../../utils/departmentScope.js";
import {
    evaluatePromotionOutcome,
    parseReferredSubjectCodes,
    type ParsedReferredSubject,
} from "./btebRules.js";
import { parseResultFile, recomputeStudentCgpa } from "./result.utils.js";

interface AuthUser {
    id: string;
    role: string;
}

async function getLeadershipResultScope(user: AuthUser) {
    if (user.role !== "DEPARTMENT_HEAD" && user.role !== "CHIEF_INSTRUCTOR") {
        return null;
    }
    const scope = await getLeadershipScope(user.id, user.role);
    if (scope.unbounded) return null;
    return {
        departmentId: scope.departmentId,
        allowedShifts: scope.allowedShifts,
    };
}

async function getStudentPendingBacklogCounts(studentIds: string[]) {
    if (studentIds.length === 0) {
        return new Map<string, { sem1To6: number; sem1To7: number }>();
    }

    const pending = await prisma.referredBacklog.findMany({
        where: {
            studentId: { in: studentIds },
            status: "PENDING",
        },
        select: {
            studentId: true,
            semester: { select: { number: true } },
        },
    });

    const map = new Map<string, { sem1To6: number; sem1To7: number }>();
    for (const row of pending) {
        const entry = map.get(row.studentId) ?? { sem1To6: 0, sem1To7: 0 };
        if (row.semester.number <= 6) entry.sem1To6 += 1;
        if (row.semester.number <= 7) entry.sem1To7 += 1;
        map.set(row.studentId, entry);
    }
    return map;
}

const getBatches = async (
    user: AuthUser,
    query: { departmentId?: string; semesterId?: string; publishStatus?: string }
) => {
    const leadershipScope = await getLeadershipResultScope(user);
    const where: Prisma.ResultBatchWhereInput = {};

    if (leadershipScope) {
        where.departmentId = leadershipScope.departmentId;
    } else if (query.departmentId) {
        where.departmentId = query.departmentId;
    }

    if (query.semesterId) {
        where.semesterId = query.semesterId;
    }

    if (query.publishStatus === "DRAFT" || query.publishStatus === "PUBLISHED") {
        where.publishStatus = query.publishStatus;
    }

    const backlogWhere: Prisma.ReferredBacklogWhereInput = { status: "PENDING" };
    const heldWhere: Prisma.SemesterResultWhereInput = {
        status: { in: ["WITHHELD", "ABSENT", "EXPELLED"] },
    };

    if (leadershipScope) {
        backlogWhere.student = {
            departmentId: leadershipScope.departmentId,
            shift: { in: leadershipScope.allowedShifts },
        };
        heldWhere.batch = { departmentId: leadershipScope.departmentId };
        heldWhere.student = { shift: { in: leadershipScope.allowedShifts } };
    }

    const [batches, draftBatches, publishedBatches, totalPendingBacklogs, heldResults] =
        await Promise.all([
            prisma.resultBatch.findMany({
                where,
                orderBy: { createdAt: "desc" },
                include: {
                    academicSession: { select: { id: true, name: true } },
                    department: { select: { id: true, name: true, code: true } },
                    semester: { select: { id: true, name: true, number: true } },
                    _count: { select: { semesterResults: true } },
                },
            }),
            prisma.resultBatch.count({
                where: { ...where, publishStatus: "DRAFT" },
            }),
            prisma.resultBatch.count({
                where: { ...where, publishStatus: "PUBLISHED" },
            }),
            prisma.referredBacklog.count({ where: backlogWhere }),
            prisma.semesterResult.count({ where: heldWhere }),
        ]);

    return {
        kpis: {
            draftBatches,
            publishedBatches,
            totalPendingBacklogs,
            heldResults,
        },
        batches,
    };
};

const getBatchById = async (user: AuthUser, batchId: string) => {
    const leadershipScope = await getLeadershipResultScope(user);
    const batch = await prisma.resultBatch.findUnique({
        where: { id: batchId },
        include: {
            academicSession: { select: { id: true, name: true } },
            department: { select: { id: true, name: true, code: true } },
            semester: { select: { id: true, name: true, number: true } },
            semesterResults: {
                ...(leadershipScope
                    ? { where: { student: { shift: { in: leadershipScope.allowedShifts } } } }
                    : {}),
                orderBy: { rollSnapshot: "asc" },
                include: {
                    student: {
                        select: {
                            id: true,
                            name: true,
                            roll: true,
                            registrationNo: true,
                            shift: true,
                            regulation: true,
                            isIrregular: true,
                            currentCgpa: true,
                        },
                    },
                    referredBacklogs: true,
                    _count: { select: { revisionLogs: true } },
                },
            },
        },
    });

    if (!batch) {
        throw new AppError(httpCode.NOT_FOUND, "Result batch not found");
    }
    if (leadershipScope && batch.departmentId !== leadershipScope.departmentId) {
        throw new AppError(httpCode.FORBIDDEN, "Access denied for this department");
    }

    return batch;
};

const createBatch = async (
    user: AuthUser,
    payload: {
        academicSessionId: string;
        departmentId: string;
        semesterId: string;
        regulation: "REGULATION_2022" | "REGULATION_2016";
        examName: string;
    },
    ipAddress?: string
) => {
    const batch = await prisma.resultBatch.create({
        data: {
            academicSessionId: payload.academicSessionId,
            departmentId: payload.departmentId,
            semesterId: payload.semesterId,
            regulation: payload.regulation,
            examName: payload.examName,
            publishStatus: "DRAFT",
            createdById: user.id,
        },
        include: {
            academicSession: { select: { id: true, name: true } },
            department: { select: { id: true, name: true, code: true } },
            semester: { select: { id: true, name: true, number: true } },
        },
    });

    await recordAuditLog({
        actorId: user.id,
        actorRole: user.role,
        action: "RESULT_BATCH_CREATED",
        entityType: "ResultBatch",
        entityId: batch.id,
        summary: `Created DRAFT result batch "${batch.examName}" (${batch.department.code} Sem ${batch.semester.number})`,
        metadata: payload,
        ipAddress: ipAddress ?? null,
    });

    return batch;
};

const importPreview = async (batchId: string, filePath: string) => {
    try {
        const batch = await prisma.resultBatch.findUnique({
            where: { id: batchId },
            include: {
                semester: { select: { id: true, number: true, name: true } },
                department: { select: { id: true, code: true, name: true } },
            },
        });

        if (!batch) {
            throw new AppError(httpCode.NOT_FOUND, "Result batch not found");
        }

        const rawRows = await parseResultFile(filePath);
        if (rawRows.length === 0) {
            throw new AppError(httpCode.BAD_REQUEST, "No valid rows found in the uploaded file");
        }

        const rolls = Array.from(new Set(rawRows.map((r) => r.roll)));
        const students = await prisma.student.findMany({
            where: { roll: { in: rolls } },
            select: {
                id: true,
                name: true,
                roll: true,
                departmentId: true,
                semesterId: true,
                regulation: true,
            },
        });

        const studentByRoll = new Map<string, (typeof students)[number]>();
        for (const s of students) {
            if (s.roll) studentByRoll.set(s.roll, s);
        }

        const backlogCounts = await getStudentPendingBacklogCounts(students.map((s) => s.id));

        const passed: unknown[] = [];
        const referred: unknown[] = [];
        const dropped: unknown[] = [];
        const held: unknown[] = [];
        const unmatchedRolls: Array<{ roll: string; status: ResultStatus; rawRemark: string | null }> = [];
        const commitCandidates: unknown[] = [];

        for (const row of rawRows) {
            const student = studentByRoll.get(row.roll);
            if (!student) {
                unmatchedRolls.push({
                    roll: row.roll,
                    status: row.status,
                    rawRemark: row.rawRemark,
                });
                continue;
            }

            const existingCounts = backlogCounts.get(student.id) ?? { sem1To6: 0, sem1To7: 0 };
            const hasTcPcFail = row.referredSubjects.some(
                (sub) => sub.failType === "TC" || sub.failType === "PC"
            );

            const predictedOutcome = evaluatePromotionOutcome({
                regulation: batch.regulation,
                semesterNumber: batch.semester.number,
                status: row.status,
                passedSubjects: row.passedSubjects,
                referredCount: row.referredSubjects.length,
                hasTcPcFail,
                totalPendingBacklogsSem1To6: existingCounts.sem1To6 + row.referredSubjects.length,
                totalPendingBacklogsSem1To7: existingCounts.sem1To7,
            });

            const item = {
                studentId: student.id,
                studentName: student.name,
                rollSnapshot: row.roll,
                status: row.status,
                gpa: row.gpa,
                totalSubjects: row.totalSubjects,
                passedSubjects: row.passedSubjects,
                referredCount: row.referredSubjects.length,
                promotionOutcome: predictedOutcome,
                rawRemark: row.rawRemark,
                referredSubjects: row.referredSubjects,
            };

            commitCandidates.push(item);

            if (predictedOutcome === "HELD_PENDING_RESULT") {
                held.push(item);
            } else if (predictedOutcome === "DROPPED_RETAINED") {
                dropped.push(item);
            } else if (row.status === "REFERRED" || row.referredSubjects.length > 0) {
                referred.push(item);
            } else {
                passed.push(item);
            }
        }

        return {
            batch: {
                id: batch.id,
                examName: batch.examName,
                regulation: batch.regulation,
                semesterNumber: batch.semester.number,
                departmentCode: batch.department.code,
            },
            summary: {
                totalRows: rawRows.length,
                matchedCount: commitCandidates.length,
                passedCount: passed.length,
                referredCount: referred.length,
                droppedCount: dropped.length,
                heldCount: held.length,
                unmatchedCount: unmatchedRolls.length,
            },
            passed,
            referred,
            dropped,
            held,
            unmatchedRolls,
            commitCandidates,
        };
    } finally {
        if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
        }
    }
};

interface CommitRowInput {
    studentId: string;
    rollSnapshot: string;
    status: ResultStatus;
    gpa?: number | null | undefined;
    totalSubjects: number;
    passedSubjects: number;
    referredCount: number;
    promotionOutcome?: PromotionOutcome | null | undefined;
    rawRemark?: string | null | undefined;
    referredSubjects: ParsedReferredSubject[];
}

const importCommit = async (
    user: AuthUser,
    batchId: string,
    rows: CommitRowInput[],
    ipAddress?: string
) => {
    const batch = await prisma.resultBatch.findUnique({
        where: { id: batchId },
        include: { semester: true },
    });

    if (!batch) {
        throw new AppError(httpCode.NOT_FOUND, "Result batch not found");
    }

    const committedCount = await prisma.$transaction(async (tx) => {
        let count = 0;

        for (const row of rows) {
            const finalGpa = row.status === "PASSED" ? (row.gpa ?? null) : null;

            const result = await tx.semesterResult.upsert({
                where: {
                    studentId_semesterId_batchId: {
                        studentId: row.studentId,
                        semesterId: batch.semesterId,
                        batchId: batch.id,
                    },
                },
                create: {
                    batchId: batch.id,
                    studentId: row.studentId,
                    semesterId: batch.semesterId,
                    academicSessionId: batch.academicSessionId,
                    rollSnapshot: row.rollSnapshot,
                    status: row.status,
                    gpa: finalGpa,
                    totalSubjects: row.totalSubjects,
                    passedSubjects: row.passedSubjects,
                    referredCount: row.referredCount,
                    promotionOutcome: row.promotionOutcome ?? null,
                    rawRemark: row.rawRemark ?? null,
                    updatedById: user.id,
                },
                update: {
                    rollSnapshot: row.rollSnapshot,
                    status: row.status,
                    gpa: finalGpa,
                    totalSubjects: row.totalSubjects,
                    passedSubjects: row.passedSubjects,
                    referredCount: row.referredCount,
                    promotionOutcome: row.promotionOutcome ?? null,
                    rawRemark: row.rawRemark ?? null,
                    updatedById: user.id,
                },
            });

            for (const sub of row.referredSubjects) {
                await tx.referredBacklog.upsert({
                    where: {
                        studentId_semesterId_subjectCode: {
                            studentId: row.studentId,
                            semesterId: batch.semesterId,
                            subjectCode: sub.subjectCode,
                        },
                    },
                    create: {
                        studentId: row.studentId,
                        semesterId: batch.semesterId,
                        semesterResultId: result.id,
                        subjectCode: sub.subjectCode,
                        failType: sub.failType,
                        status: "PENDING",
                        attemptCount: 1,
                    },
                    update: {
                        semesterResultId: result.id,
                        failType: sub.failType,
                        status: "PENDING",
                    },
                });
            }

            await recomputeStudentCgpa(tx, row.studentId);
            count++;
        }

        return count;
    });

    await recordAuditLog({
        actorId: user.id,
        actorRole: user.role,
        action: "RESULT_BATCH_IMPORTED",
        entityType: "ResultBatch",
        entityId: batch.id,
        summary: `Committed ${committedCount} semester result rows into batch "${batch.examName}"`,
        metadata: { batchId, committedCount },
        ipAddress: ipAddress ?? null,
    });

    return { batchId: batch.id, committedCount };
};

const upsertManualResult = async (
    user: AuthUser,
    batchId: string,
    payload: {
        roll: string;
        status: ResultStatus;
        gpa?: number | null | undefined;
        totalSubjects?: number | undefined;
        passedSubjects?: number | undefined;
        referredCodes?: string | undefined;
        rawRemark?: string | undefined;
    },
    ipAddress?: string
) => {
    const [batch, student] = await Promise.all([
        prisma.resultBatch.findUnique({
            where: { id: batchId },
            include: { semester: true },
        }),
        prisma.student.findUnique({
            where: { roll: payload.roll },
        }),
    ]);

    if (!batch) throw new AppError(httpCode.NOT_FOUND, "Result batch not found");
    if (!student) throw new AppError(httpCode.NOT_FOUND, `Student with roll ${payload.roll} not found`);

    const referredSubjects = parseReferredSubjectCodes(payload.referredCodes);
    const totalSubjects = payload.totalSubjects ?? Math.max(referredSubjects.length, 6);
    const passedSubjects =
        payload.passedSubjects ??
        (payload.status === "PASSED"
            ? totalSubjects
            : Math.max(0, totalSubjects - referredSubjects.length));

    const existingCounts = (await getStudentPendingBacklogCounts([student.id])).get(student.id) ?? {
        sem1To6: 0,
        sem1To7: 0,
    };

    const hasTcPcFail = referredSubjects.some((s) => s.failType === "TC" || s.failType === "PC");
    const outcome = evaluatePromotionOutcome({
        regulation: batch.regulation,
        semesterNumber: batch.semester.number,
        status: payload.status,
        passedSubjects,
        referredCount: referredSubjects.length,
        hasTcPcFail,
        totalPendingBacklogsSem1To6: existingCounts.sem1To6 + referredSubjects.length,
        totalPendingBacklogsSem1To7: existingCounts.sem1To7,
    });

    const finalGpa = payload.status === "PASSED" ? (payload.gpa ?? null) : null;

    const saved = await prisma.$transaction(async (tx) => {
        const result = await tx.semesterResult.upsert({
            where: {
                studentId_semesterId_batchId: {
                    studentId: student.id,
                    semesterId: batch.semesterId,
                    batchId: batch.id,
                },
            },
            create: {
                batchId: batch.id,
                studentId: student.id,
                semesterId: batch.semesterId,
                academicSessionId: batch.academicSessionId,
                rollSnapshot: payload.roll,
                status: payload.status,
                gpa: finalGpa,
                totalSubjects,
                passedSubjects,
                referredCount: referredSubjects.length,
                promotionOutcome: outcome,
                rawRemark: payload.rawRemark ?? payload.referredCodes ?? null,
                updatedById: user.id,
            },
            update: {
                status: payload.status,
                gpa: finalGpa,
                totalSubjects,
                passedSubjects,
                referredCount: referredSubjects.length,
                promotionOutcome: outcome,
                rawRemark: payload.rawRemark ?? payload.referredCodes ?? null,
                updatedById: user.id,
            },
        });

        for (const sub of referredSubjects) {
            await tx.referredBacklog.upsert({
                where: {
                    studentId_semesterId_subjectCode: {
                        studentId: student.id,
                        semesterId: batch.semesterId,
                        subjectCode: sub.subjectCode,
                    },
                },
                create: {
                    studentId: student.id,
                    semesterId: batch.semesterId,
                    semesterResultId: result.id,
                    subjectCode: sub.subjectCode,
                    failType: sub.failType,
                    status: "PENDING",
                },
                update: {
                    semesterResultId: result.id,
                    failType: sub.failType,
                    status: "PENDING",
                },
            });
        }

        await recomputeStudentCgpa(tx, student.id);
        return result;
    });

    await recordAuditLog({
        actorId: user.id,
        actorRole: user.role,
        action: "RESULT_MANUAL_UPSERTED",
        entityType: "SemesterResult",
        entityId: saved.id,
        summary: `Manual result entry for roll ${payload.roll} (${payload.status})`,
        metadata: { batchId, studentId: student.id, status: payload.status, gpa: finalGpa },
        ipAddress: ipAddress ?? null,
    });

    return saved;
};

const reScrutinyUpdate = async (
    user: AuthUser,
    resultId: string,
    payload: {
        status: ResultStatus;
        gpa?: number | null | undefined;
        totalSubjects?: number | undefined;
        passedSubjects?: number | undefined;
        referredCodes?: string | undefined;
        clearSubjectCodes?: string[] | undefined;
        reason: string;
    },
    ipAddress?: string
) => {
    const existing = await prisma.semesterResult.findUnique({
        where: { id: resultId },
        include: {
            batch: { include: { semester: true } },
            referredBacklogs: true,
        },
    });

    if (!existing) {
        throw new AppError(httpCode.NOT_FOUND, "Semester result not found");
    }

    const updated = await prisma.$transaction(async (tx) => {
        // Clear explicitly requested subject codes
        if (payload.clearSubjectCodes && payload.clearSubjectCodes.length > 0) {
            await tx.referredBacklog.updateMany({
                where: {
                    studentId: existing.studentId,
                    semesterId: existing.semesterId,
                    subjectCode: { in: payload.clearSubjectCodes.map((c) => c.trim().toUpperCase()) },
                },
                data: {
                    status: "CLEARED",
                    clearedAt: new Date(),
                    clearedRemark: `Cleared via re-scrutiny: ${payload.reason}`,
                },
            });
        }

        // If status becomes PASSED, clear all pending backlogs on this semester result
        if (payload.status === "PASSED") {
            await tx.referredBacklog.updateMany({
                where: {
                    studentId: existing.studentId,
                    semesterId: existing.semesterId,
                    status: "PENDING",
                },
                data: {
                    status: "CLEARED",
                    clearedAt: new Date(),
                    clearedRemark: `Cleared via re-scrutiny: ${payload.reason}`,
                },
            });
        } else if (payload.referredCodes !== undefined) {
            const parsedSubs = parseReferredSubjectCodes(payload.referredCodes);
            for (const sub of parsedSubs) {
                await tx.referredBacklog.upsert({
                    where: {
                        studentId_semesterId_subjectCode: {
                            studentId: existing.studentId,
                            semesterId: existing.semesterId,
                            subjectCode: sub.subjectCode,
                        },
                    },
                    create: {
                        studentId: existing.studentId,
                        semesterId: existing.semesterId,
                        semesterResultId: existing.id,
                        subjectCode: sub.subjectCode,
                        failType: sub.failType,
                        status: "PENDING",
                    },
                    update: {
                        failType: sub.failType,
                        status: "PENDING",
                    },
                });
            }
        }

        const pendingForSemester = await tx.referredBacklog.findMany({
            where: {
                studentId: existing.studentId,
                semesterId: existing.semesterId,
                status: "PENDING",
            },
        });

        const allPending = await tx.referredBacklog.findMany({
            where: { studentId: existing.studentId, status: "PENDING" },
            include: { semester: { select: { number: true } } },
        });

        const sem1To6Count = allPending.filter((b) => b.semester.number <= 6).length;
        const sem1To7Count = allPending.filter((b) => b.semester.number <= 7).length;
        const hasTcPcFail = pendingForSemester.some(
            (b) => b.failType === "TC" || b.failType === "PC"
        );

        const totalSubjects = payload.totalSubjects ?? existing.totalSubjects;
        const passedSubjects =
            payload.passedSubjects ??
            (payload.status === "PASSED"
                ? totalSubjects
                : Math.max(0, totalSubjects - pendingForSemester.length));

        const newOutcome = evaluatePromotionOutcome({
            regulation: existing.batch.regulation,
            semesterNumber: existing.batch.semester.number,
            status: payload.status,
            passedSubjects,
            referredCount: pendingForSemester.length,
            hasTcPcFail,
            totalPendingBacklogsSem1To6: sem1To6Count,
            totalPendingBacklogsSem1To7: sem1To7Count,
        });

        const finalGpa = payload.status === "PASSED" ? (payload.gpa ?? existing.gpa) : null;

        await tx.resultRevisionLog.create({
            data: {
                semesterResultId: existing.id,
                previousStatus: existing.status,
                newStatus: payload.status,
                previousGpa: existing.gpa,
                newGpa: finalGpa,
                reason: payload.reason,
                changedById: user.id,
            },
        });

        const saved = await tx.semesterResult.update({
            where: { id: existing.id },
            data: {
                status: payload.status,
                gpa: finalGpa,
                totalSubjects,
                passedSubjects,
                referredCount: pendingForSemester.length,
                promotionOutcome: newOutcome,
                revision: { increment: 1 },
                isReScrutinyUpdated: true,
                updatedById: user.id,
            },
            include: {
                revisionLogs: { orderBy: { createdAt: "desc" } },
                referredBacklogs: true,
            },
        });

        await recomputeStudentCgpa(tx, existing.studentId);
        return saved;
    });

    await recordAuditLog({
        actorId: user.id,
        actorRole: user.role,
        action: "RESULT_RE_SCRUTINY_UPDATED",
        entityType: "SemesterResult",
        entityId: existing.id,
        summary: `Re-scrutiny update for roll ${existing.rollSnapshot}: ${existing.status} -> ${payload.status}`,
        metadata: {
            previousStatus: existing.status,
            newStatus: payload.status,
            previousGpa: existing.gpa,
            newGpa: updated.gpa,
            reason: payload.reason,
        },
        ipAddress: ipAddress ?? null,
    });

    return updated;
};

const getResultRevisions = async (resultId: string) => {
    const logs = await prisma.resultRevisionLog.findMany({
        where: { semesterResultId: resultId },
        orderBy: { createdAt: "desc" },
        include: {
            changedBy: { select: { id: true, name: true, role: true } },
        },
    });
    return logs;
};

const clearBacklog = async (
    user: AuthUser,
    backlogId: string,
    payload: {
        clearedInBatchId?: string | undefined;
        clearedRemark?: string | undefined;
        newSemesterGpa?: number | undefined;
    },
    ipAddress?: string
) => {
    const backlog = await prisma.referredBacklog.findUnique({
        where: { id: backlogId },
        include: {
            student: { select: { id: true, name: true, roll: true } },
            semester: { select: { id: true, number: true, name: true } },
            semesterResult: true,
        },
    });

    if (!backlog) {
        throw new AppError(httpCode.NOT_FOUND, "Referred backlog record not found");
    }

    const result = await prisma.$transaction(async (tx) => {
        const updatedBacklog = await tx.referredBacklog.update({
            where: { id: backlogId },
            data: {
                status: "CLEARED",
                clearedAt: new Date(),
                clearedInBatchId: payload.clearedInBatchId ?? null,
                clearedRemark: payload.clearedRemark ?? "Cleared via retake",
            },
        });

        const remainingPending = await tx.referredBacklog.count({
            where: {
                studentId: backlog.studentId,
                semesterId: backlog.semesterId,
                status: "PENDING",
            },
        });

        if (remainingPending === 0) {
            await tx.semesterResult.update({
                where: { id: backlog.semesterResultId },
                data: {
                    status: "PASSED",
                    referredCount: 0,
                    ...(payload.newSemesterGpa !== undefined ? { gpa: payload.newSemesterGpa } : {}),
                    updatedById: user.id,
                },
            });
        } else {
            await tx.semesterResult.update({
                where: { id: backlog.semesterResultId },
                data: {
                    referredCount: remainingPending,
                    updatedById: user.id,
                },
            });
        }

        const newCgpa = await recomputeStudentCgpa(tx, backlog.studentId);
        return { updatedBacklog, remainingPending, newCgpa };
    });

    await recordAuditLog({
        actorId: user.id,
        actorRole: user.role,
        action: "REFERRED_BACKLOG_CLEARED",
        entityType: "ReferredBacklog",
        entityId: backlogId,
        summary: `Cleared backlog ${backlog.subjectCode} (${backlog.failType}) for roll ${backlog.student.roll ?? backlog.student.name}`,
        metadata: {
            studentId: backlog.studentId,
            subjectCode: backlog.subjectCode,
            remainingPendingForSemester: result.remainingPending,
            newCgpa: result.newCgpa,
        },
        ipAddress: ipAddress ?? null,
    });

    return result;
};

const publishBatch = async (user: AuthUser, batchId: string, ipAddress?: string) => {
    const batch = await prisma.resultBatch.findUnique({ where: { id: batchId } });
    if (!batch) {
        throw new AppError(httpCode.NOT_FOUND, "Result batch not found");
    }

    const updated = await prisma.resultBatch.update({
        where: { id: batchId },
        data: {
            publishStatus: "PUBLISHED",
            publishedById: user.id,
            publishedAt: new Date(),
        },
    });

    await recordAuditLog({
        actorId: user.id,
        actorRole: user.role,
        action: "RESULT_BATCH_PUBLISHED",
        entityType: "ResultBatch",
        entityId: batchId,
        summary: `Published result batch "${batch.examName}"`,
        metadata: { batchId },
        ipAddress: ipAddress ?? null,
    });

    return updated;
};

const getPromotionPreview = async (user: AuthUser, batchId: string) => {
    const batch = await getBatchById(user, batchId);
    const studentIds = batch.semesterResults.map((r) => r.studentId);
    const backlogCounts = await getStudentPendingBacklogCounts(studentIds);

    const buckets: Record<PromotionOutcome, unknown[]> = {
        PROMOTED: [],
        PROMOTED_WITH_REFERRED: [],
        DROPPED_RETAINED: [],
        HELD_PENDING_RESULT: [],
        GRADUATED: [],
        COMPLETED_WITH_PENDING_REFERRED: [],
    };

    for (const res of batch.semesterResults) {
        const counts = backlogCounts.get(res.studentId) ?? { sem1To6: 0, sem1To7: 0 };
        const pendingSubs = res.referredBacklogs.filter((b) => b.status === "PENDING");
        const hasTcPcFail = pendingSubs.some((b) => b.failType === "TC" || b.failType === "PC");

        const outcome = evaluatePromotionOutcome({
            regulation: batch.regulation,
            semesterNumber: batch.semester.number,
            status: res.status,
            passedSubjects: res.passedSubjects,
            referredCount: pendingSubs.length,
            hasTcPcFail,
            totalPendingBacklogsSem1To6: counts.sem1To6,
            totalPendingBacklogsSem1To7: counts.sem1To7,
        });

        buckets[outcome].push({
            semesterResultId: res.id,
            studentId: res.studentId,
            name: res.student.name,
            roll: res.rollSnapshot,
            status: res.status,
            gpa: res.gpa,
            referredCount: pendingSubs.length,
            outcome,
        });
    }

    return {
        batchId: batch.id,
        examName: batch.examName,
        regulation: batch.regulation,
        semesterNumber: batch.semester.number,
        counts: {
            PROMOTED: buckets.PROMOTED.length,
            PROMOTED_WITH_REFERRED: buckets.PROMOTED_WITH_REFERRED.length,
            DROPPED_RETAINED: buckets.DROPPED_RETAINED.length,
            HELD_PENDING_RESULT: buckets.HELD_PENDING_RESULT.length,
            GRADUATED: buckets.GRADUATED.length,
            COMPLETED_WITH_PENDING_REFERRED: buckets.COMPLETED_WITH_PENDING_REFERRED.length,
        },
        buckets,
    };
};

const executePromotion = async (user: AuthUser, batchId: string, ipAddress?: string) => {
    const preview = await getPromotionPreview(user, batchId);
    const nextSemNumber = preview.semesterNumber + 1;

    const nextSemester =
        preview.semesterNumber < 8
            ? await prisma.semester.findUnique({ where: { number: nextSemNumber } })
            : null;

    if (preview.semesterNumber < 8 && !nextSemester) {
        throw new AppError(
            httpCode.BAD_REQUEST,
            `Target semester ${nextSemNumber} does not exist in database`
        );
    }

    const summaryCounts = await prisma.$transaction(async (tx) => {
        const counts = {
            promoted: 0,
            promotedWithReferred: 0,
            droppedRetained: 0,
            held: 0,
            graduated: 0,
            completedPendingReferred: 0,
        };

        const allEntries = [
            ...(preview.buckets.PROMOTED as Array<{ semesterResultId: string; studentId: string; outcome: PromotionOutcome }>),
            ...(preview.buckets.PROMOTED_WITH_REFERRED as Array<{ semesterResultId: string; studentId: string; outcome: PromotionOutcome }>),
            ...(preview.buckets.DROPPED_RETAINED as Array<{ semesterResultId: string; studentId: string; outcome: PromotionOutcome }>),
            ...(preview.buckets.HELD_PENDING_RESULT as Array<{ semesterResultId: string; studentId: string; outcome: PromotionOutcome }>),
            ...(preview.buckets.GRADUATED as Array<{ semesterResultId: string; studentId: string; outcome: PromotionOutcome }>),
            ...(preview.buckets.COMPLETED_WITH_PENDING_REFERRED as Array<{ semesterResultId: string; studentId: string; outcome: PromotionOutcome }>),
        ];

        for (const entry of allEntries) {
            await tx.semesterResult.update({
                where: { id: entry.semesterResultId },
                data: { promotionOutcome: entry.outcome, updatedById: user.id },
            });

            if (entry.outcome === "PROMOTED" || entry.outcome === "PROMOTED_WITH_REFERRED") {
                if (nextSemester) {
                    await tx.student.update({
                        where: { id: entry.studentId },
                        data: { semesterId: nextSemester.id },
                    });
                }
                if (entry.outcome === "PROMOTED") counts.promoted++;
                else counts.promotedWithReferred++;
            } else if (entry.outcome === "DROPPED_RETAINED") {
                await tx.student.update({
                    where: { id: entry.studentId },
                    data: { isIrregular: true },
                });
                counts.droppedRetained++;
            } else if (entry.outcome === "HELD_PENDING_RESULT") {
                counts.held++;
            } else if (entry.outcome === "GRADUATED") {
                await tx.student.update({
                    where: { id: entry.studentId },
                    data: { status: "GRADUATED" },
                });
                await recomputeStudentCgpa(tx, entry.studentId);
                counts.graduated++;
            } else if (entry.outcome === "COMPLETED_WITH_PENDING_REFERRED") {
                await tx.student.update({
                    where: { id: entry.studentId },
                    data: { status: "COMPLETED_PENDING_REFERRED" },
                });
                counts.completedPendingReferred++;
            }
        }

        return counts;
    });

    await recordAuditLog({
        actorId: user.id,
        actorRole: user.role,
        action: "SEMESTER_PROMOTION_EXECUTED",
        entityType: "ResultBatch",
        entityId: batchId,
        summary: `Executed promotion for "${preview.examName}" (Sem ${preview.semesterNumber}): ${summaryCounts.promoted} promoted, ${summaryCounts.promotedWithReferred} w/ referred, ${summaryCounts.droppedRetained} retained, ${summaryCounts.held} held, ${summaryCounts.graduated} graduated`,
        metadata: { batchId, ...summaryCounts },
        ipAddress: ipAddress ?? null,
    });

    return { batchId, ...summaryCounts };
};

const getStudentMyResults = async (user: AuthUser) => {
    const student = await prisma.student.findUnique({
        where: { userId: user.id },
        select: {
            id: true,
            name: true,
            roll: true,
            registrationNo: true,
            regulation: true,
            isIrregular: true,
            currentCgpa: true,
            status: true,
            department: { select: { name: true, code: true } },
            semester: { select: { name: true, number: true } },
        },
    });

    if (!student) {
        throw new AppError(httpCode.NOT_FOUND, "Student profile not found");
    }

    const [publishedResults, backlogs] = await Promise.all([
        prisma.semesterResult.findMany({
            where: {
                studentId: student.id,
                batch: { publishStatus: "PUBLISHED" },
            },
            orderBy: [{ semester: { number: "asc" } }, { createdAt: "desc" }],
            include: {
                semester: { select: { id: true, name: true, number: true } },
                batch: {
                    select: {
                        id: true,
                        examName: true,
                        regulation: true,
                        publishedAt: true,
                    },
                },
                referredBacklogs: {
                    orderBy: { subjectCode: "asc" },
                },
            },
        }),
        prisma.referredBacklog.findMany({
            where: {
                studentId: student.id,
                semesterResult: {
                    batch: { publishStatus: "PUBLISHED" },
                },
            },
            orderBy: [{ status: "asc" }, { semester: { number: "asc" } }, { subjectCode: "asc" }],
            include: {
                semester: { select: { id: true, name: true, number: true } },
            },
        }),
    ]);

    const pendingBacklogs = backlogs.filter((b) => b.status === "PENDING");
    const clearedSemesters = new Set(
        publishedResults.filter((r) => r.status === "PASSED").map((r) => r.semester.number)
    );

    return {
        student,
        cgpaProgress: {
            currentCgpa: student.currentCgpa,
            completedSemestersCount: clearedSemesters.size,
            totalSemesters: 8,
            pendingBacklogCount: pendingBacklogs.length,
            isCgpaBlocked: pendingBacklogs.length > 0 || clearedSemesters.size < 8,
        },
        pendingBacklogs,
        clearedBacklogs: backlogs.filter((b) => b.status === "CLEARED"),
        semesterResults: publishedResults,
    };
};

const getBacklogs = async (
    user: AuthUser,
    query: {
        departmentId?: string;
        semesterId?: string;
        subjectCode?: string;
        failType?: BacklogFailType;
        status?: BacklogStatus;
        search?: string;
    }
) => {
    const leadershipScope = await getLeadershipResultScope(user);
    const where: Prisma.ReferredBacklogWhereInput = {
        status: query.status ?? "PENDING",
    };

    if (query.semesterId) {
        where.semesterId = query.semesterId;
    }
    if (query.failType) {
        where.failType = query.failType;
    }
    if (query.subjectCode) {
        where.subjectCode = { contains: query.subjectCode.trim(), mode: "insensitive" };
    }

    const studentWhere: Prisma.StudentWhereInput = {};
    if (leadershipScope) {
        studentWhere.departmentId = leadershipScope.departmentId;
        studentWhere.shift = { in: leadershipScope.allowedShifts };
    } else if (query.departmentId) {
        studentWhere.departmentId = query.departmentId;
    }
    if (query.search) {
        const term = query.search.trim();
        if (term) {
            studentWhere.OR = [
                { roll: { contains: term, mode: "insensitive" } },
                { name: { contains: term, mode: "insensitive" } },
            ];
        }
    }

    if (Object.keys(studentWhere).length > 0) {
        where.student = studentWhere;
    }

    return prisma.referredBacklog.findMany({
        where,
        orderBy: [{ semester: { number: "asc" } }, { subjectCode: "asc" }, { createdAt: "desc" }],
        include: {
            semester: { select: { id: true, name: true, number: true } },
            student: {
                select: {
                    id: true,
                    name: true,
                    roll: true,
                    registrationNo: true,
                    department: { select: { id: true, name: true, code: true } },
                    semester: { select: { id: true, name: true, number: true } },
                },
            },
        },
        take: 200,
    });
};

export const resultService = {
    getBatches,
    getBatchById,
    createBatch,
    importPreview,
    importCommit,
    upsertManualResult,
    reScrutinyUpdate,
    getResultRevisions,
    clearBacklog,
    publishBatch,
    getPromotionPreview,
    executePromotion,
    getStudentMyResults,
    getBacklogs,
};
