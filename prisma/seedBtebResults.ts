import "dotenv/config";
import bcrypt from "bcrypt";
import { prisma } from "../src/lib/prisma.js";
import {
    calculateWeightedCgpa,
    evaluatePromotionOutcome,
    parseReferredSubjectCodes,
} from "../src/app/modules/result/btebRules.js";

async function main() {
    console.log("Seeding real BTEB Probidhan 2022 & 2016 data...");

    const examController = await prisma.user.findFirst({
        where: { role: "EXAM_CONTROLLER" },
    });
    if (!examController) {
        throw new Error("EXAM_CONTROLLER user not found. Please ensure an EXAM_CONTROLLER exists.");
    }

    const [departments, semesters, sessions] = await Promise.all([
        prisma.department.findMany(),
        prisma.semester.findMany({ orderBy: { number: "asc" } }),
        prisma.academicSession.findMany({ orderBy: { name: "asc" } }),
    ]);

    const deptByCode = new Map(departments.map((d) => [d.code, d]));
    const semByNum = new Map(semesters.map((s) => [s.number, s]));
    const session2425 = sessions.find((s) => s.name === "2024-2025") ?? sessions[0]!;
    const session2526 = sessions.find((s) => s.name === "2025-2026") ?? sessions[sessions.length - 1]!;

    const cstDept = deptByCode.get("CST")!;
    const etDept = deptByCode.get("ET")!;
    const cvtDept = deptByCode.get("CVT")!;

    // Ensure additional realistic BTEB students exist across CST, ET, CVT
    const demoStudentsSpec = [
        { roll: "754101", reg: "1502401001", name: "Rafiqul Islam", deptId: cstDept.id, semNum: 4, regType: "REGULATION_2022" as const },
        { roll: "754102", reg: "1502401002", name: "Nusrat Jahan", deptId: cstDept.id, semNum: 4, regType: "REGULATION_2022" as const },
        { roll: "754103", reg: "1502401003", name: "Mehedi Hasan", deptId: cstDept.id, semNum: 4, regType: "REGULATION_2022" as const },
        { roll: "754104", reg: "1502401004", name: "Sadia Afrin", deptId: cstDept.id, semNum: 3, regType: "REGULATION_2022" as const },
        { roll: "754105", reg: "1502401005", name: "Ariful Islam", deptId: cstDept.id, semNum: 4, regType: "REGULATION_2022" as const },
        { roll: "764201", reg: "1502302001", name: "Tariqul Alam", deptId: etDept.id, semNum: 6, regType: "REGULATION_2022" as const },
        { roll: "764202", reg: "1502302002", name: "Farhana Yasmin", deptId: etDept.id, semNum: 6, regType: "REGULATION_2022" as const },
        { roll: "764203", reg: "1502302003", name: "Rakibul Hossain", deptId: etDept.id, semNum: 6, regType: "REGULATION_2022" as const },
        { roll: "774301", reg: "1502103001", name: "Mahmudul Hasan", deptId: cvtDept.id, semNum: 8, regType: "REGULATION_2016" as const },
        { roll: "774302", reg: "1502103002", name: "Sharmin Sultana", deptId: cvtDept.id, semNum: 8, regType: "REGULATION_2016" as const },
    ];

    const defaultPassHash = await bcrypt.hash("FPI@12345", 10);
    for (const s of demoStudentsSpec) {
        const sem = semByNum.get(s.semNum)!;
        const existing = await prisma.student.findUnique({ where: { roll: s.roll } });
        if (!existing) {
            const user = await prisma.user.upsert({
                where: { loginId: s.roll },
                update: {},
                create: {
                    name: s.name,
                    email: `student.${s.roll}@fpi.edu.bd`,
                    loginId: s.roll,
                    password: defaultPassHash,
                    role: "STUDENT",
                    isVerified: true,
                    isActive: true,
                    mustChangePassword: false,
                },
            });

            await prisma.student.create({
                data: {
                    userId: user.id,
                    name: s.name,
                    roll: s.roll,
                    registrationNo: s.reg,
                    session: "2023-2024",
                    status: "ACTIVE",
                    shift: "MORNING",
                    regulation: s.regType,
                    departmentId: s.deptId,
                    semesterId: sem.id,
                },
            });
        }
    }

    const allStudents = await prisma.student.findMany({
        where: {
            roll: {
                in: [
                    "654321",
                    "654322",
                    ...demoStudentsSpec.map((d) => d.roll),
                ],
            },
        },
    });
    const studentByRoll = new Map(allStudents.map((s) => [s.roll!, s]));

    // Helper to get or create a ResultBatch idempotently
    async function ensureBatch(params: {
        examName: string;
        departmentId: string;
        semesterNumber: number;
        academicSessionId: string;
        regulation: "REGULATION_2022" | "REGULATION_2016";
        publishStatus: "DRAFT" | "PUBLISHED";
    }) {
        const sem = semByNum.get(params.semesterNumber)!;
        const existing = await prisma.resultBatch.findFirst({
            where: {
                examName: params.examName,
                departmentId: params.departmentId,
                semesterId: sem.id,
            },
        });
        if (existing) return existing;

        return prisma.resultBatch.create({
            data: {
                examName: params.examName,
                departmentId: params.departmentId,
                semesterId: sem.id,
                academicSessionId: params.academicSessionId,
                regulation: params.regulation,
                publishStatus: params.publishStatus,
                createdById: examController!.id,
                ...(params.publishStatus === "PUBLISHED"
                    ? { publishedById: examController!.id, publishedAt: new Date() }
                    : {}),
            },
        });
    }

    // Helper to upsert SemesterResult + ReferredBacklogs
    async function upsertResult(params: {
        batchId: string;
        studentId: string;
        semesterNumber: number;
        academicSessionId: string;
        regulation: "REGULATION_2022" | "REGULATION_2016";
        roll: string;
        status: "PASSED" | "REFERRED" | "DROPPED" | "WITHHELD" | "ABSENT" | "EXPELLED";
        gpa: number | null;
        totalSubjects: number;
        passedSubjects: number;
        referredRaw?: string;
        isReScrutinyUpdated?: boolean;
        totalPendingSem1To7?: number;
    }) {
        const sem = semByNum.get(params.semesterNumber)!;
        const parsedSubs = parseReferredSubjectCodes(params.referredRaw);
        const hasTcPc = parsedSubs.some((s) => s.failType === "TC" || s.failType === "PC");
        const outcome = evaluatePromotionOutcome({
            regulation: params.regulation,
            semesterNumber: params.semesterNumber,
            status: params.status,
            passedSubjects: params.passedSubjects,
            referredCount: parsedSubs.length,
            hasTcPcFail: hasTcPc,
            totalPendingBacklogsSem1To6: parsedSubs.length,
            totalPendingBacklogsSem1To7: params.totalPendingSem1To7 ?? 0,
        });

        const res = await prisma.semesterResult.upsert({
            where: {
                studentId_semesterId_batchId: {
                    studentId: params.studentId,
                    semesterId: sem.id,
                    batchId: params.batchId,
                },
            },
            create: {
                batchId: params.batchId,
                studentId: params.studentId,
                semesterId: sem.id,
                academicSessionId: params.academicSessionId,
                rollSnapshot: params.roll,
                status: params.status,
                gpa: params.status === "PASSED" ? params.gpa : null,
                totalSubjects: params.totalSubjects,
                passedSubjects: params.passedSubjects,
                referredCount: parsedSubs.length,
                promotionOutcome: outcome,
                rawRemark: params.referredRaw ?? null,
                isReScrutinyUpdated: params.isReScrutinyUpdated ?? false,
                revision: params.isReScrutinyUpdated ? 2 : 1,
                updatedById: examController!.id,
            },
            update: {},
        });

        for (const sub of parsedSubs) {
            await prisma.referredBacklog.upsert({
                where: {
                    studentId_semesterId_subjectCode: {
                        studentId: params.studentId,
                        semesterId: sem.id,
                        subjectCode: sub.subjectCode,
                    },
                },
                create: {
                    studentId: params.studentId,
                    semesterId: sem.id,
                    semesterResultId: res.id,
                    subjectCode: sub.subjectCode,
                    failType: sub.failType,
                    status: "PENDING",
                },
                update: {},
            });
        }

        return res;
    }

    // 1. Seed Tanvir Hasan (654321) Sem 1, 2, 3 Published BTEB Results (CST, Reg 2022)
    const tanvir = studentByRoll.get("654321");
    if (tanvir) {
        const b1 = await ensureBatch({
            examName: "Diploma in Engineering 1st Sem Final 2024 (CST)",
            departmentId: cstDept.id,
            semesterNumber: 1,
            academicSessionId: session2425.id,
            regulation: "REGULATION_2022",
            publishStatus: "PUBLISHED",
        });
        await upsertResult({
            batchId: b1.id,
            studentId: tanvir.id,
            semesterNumber: 1,
            academicSessionId: session2425.id,
            regulation: "REGULATION_2022",
            roll: "654321",
            status: "PASSED",
            gpa: 3.45,
            totalSubjects: 6,
            passedSubjects: 6,
        });

        const b2 = await ensureBatch({
            examName: "Diploma in Engineering 2nd Sem Final 2024 (CST)",
            departmentId: cstDept.id,
            semesterNumber: 2,
            academicSessionId: session2425.id,
            regulation: "REGULATION_2022",
            publishStatus: "PUBLISHED",
        });
        await upsertResult({
            batchId: b2.id,
            studentId: tanvir.id,
            semesterNumber: 2,
            academicSessionId: session2425.id,
            regulation: "REGULATION_2022",
            roll: "654321",
            status: "PASSED",
            gpa: 3.55,
            totalSubjects: 6,
            passedSubjects: 6,
        });
    }

    // 2. CST 3rd Semester Published Batch (Probidhan 2022)
    const cstSem3Batch = await ensureBatch({
        examName: "Diploma in Engineering 3rd Sem Final 2025 (CST)",
        departmentId: cstDept.id,
        semesterNumber: 3,
        academicSessionId: session2526.id,
        regulation: "REGULATION_2022",
        publishStatus: "PUBLISHED",
    });

    if (tanvir) {
        await upsertResult({
            batchId: cstSem3Batch.id,
            studentId: tanvir.id,
            semesterNumber: 3,
            academicSessionId: session2526.id,
            regulation: "REGULATION_2022",
            roll: "654321",
            status: "REFERRED",
            gpa: null,
            totalSubjects: 6,
            passedSubjects: 5,
            referredRaw: "25931(T)",
        });
    }

    const r754101 = studentByRoll.get("754101");
    if (r754101) {
        const res101 = await upsertResult({
            batchId: cstSem3Batch.id,
            studentId: r754101.id,
            semesterNumber: 3,
            academicSessionId: session2526.id,
            regulation: "REGULATION_2022",
            roll: "754101",
            status: "PASSED",
            gpa: 3.82,
            totalSubjects: 6,
            passedSubjects: 6,
            isReScrutinyUpdated: true,
        });
        const existingLog = await prisma.resultRevisionLog.count({
            where: { semesterResultId: res101.id },
        });
        if (existingLog === 0) {
            await prisma.resultRevisionLog.create({
                data: {
                    semesterResultId: res101.id,
                    previousStatus: "REFERRED",
                    newStatus: "PASSED",
                    previousGpa: null,
                    newGpa: 3.82,
                    reason: "BTEB Re-scrutiny Gazette #2025-114: 26831(T) cleared",
                    changedById: examController.id,
                },
            });
        }
    }

    const r754102 = studentByRoll.get("754102");
    if (r754102) {
        await upsertResult({
            batchId: cstSem3Batch.id,
            studentId: r754102.id,
            semesterNumber: 3,
            academicSessionId: session2526.id,
            regulation: "REGULATION_2022",
            roll: "754102",
            status: "REFERRED",
            gpa: null,
            totalSubjects: 6,
            passedSubjects: 4,
            referredRaw: "25931(T), 26831(T,P)",
        });
    }

    const r754104 = studentByRoll.get("754104");
    if (r754104) {
        await upsertResult({
            batchId: cstSem3Batch.id,
            studentId: r754104.id,
            semesterNumber: 3,
            academicSessionId: session2526.id,
            regulation: "REGULATION_2022",
            roll: "754104",
            status: "DROPPED",
            gpa: null,
            totalSubjects: 6,
            passedSubjects: 1,
            referredRaw: "25931(T), 26831(T), 28531(P), 25831(T), 28532(T)",
        });
    }

    const r754105 = studentByRoll.get("754105");
    if (r754105) {
        await upsertResult({
            batchId: cstSem3Batch.id,
            studentId: r754105.id,
            semesterNumber: 3,
            academicSessionId: session2526.id,
            regulation: "REGULATION_2022",
            roll: "754105",
            status: "WITHHELD",
            gpa: null,
            totalSubjects: 6,
            passedSubjects: 0,
        });
    }

    // 3. CST 4th Semester DRAFT Batch (Ready for Exam Controller Publish & Promotion Console)
    const cstSem4Draft = await ensureBatch({
        examName: "Diploma in Engineering 4th Sem Final 2026 (CST)",
        departmentId: cstDept.id,
        semesterNumber: 4,
        academicSessionId: session2526.id,
        regulation: "REGULATION_2022",
        publishStatus: "DRAFT",
    });

    if (r754101) {
        await upsertResult({
            batchId: cstSem4Draft.id,
            studentId: r754101.id,
            semesterNumber: 4,
            academicSessionId: session2526.id,
            regulation: "REGULATION_2022",
            roll: "754101",
            status: "PASSED",
            gpa: 3.88,
            totalSubjects: 6,
            passedSubjects: 6,
        });
    }
    if (r754102) {
        await upsertResult({
            batchId: cstSem4Draft.id,
            studentId: r754102.id,
            semesterNumber: 4,
            academicSessionId: session2526.id,
            regulation: "REGULATION_2022",
            roll: "754102",
            status: "REFERRED",
            gpa: null,
            totalSubjects: 6,
            passedSubjects: 5,
            referredRaw: "28541(T)",
        });
    }
    if (r754105) {
        await upsertResult({
            batchId: cstSem4Draft.id,
            studentId: r754105.id,
            semesterNumber: 4,
            academicSessionId: session2526.id,
            regulation: "REGULATION_2022",
            roll: "754105",
            status: "WITHHELD",
            gpa: null,
            totalSubjects: 6,
            passedSubjects: 0,
        });
    }

    // 4. ET 6th Semester Published Batch (Probidhan 2022)
    const etSem6Batch = await ensureBatch({
        examName: "Diploma in Engineering 6th Sem Final 2025 (ET)",
        departmentId: etDept.id,
        semesterNumber: 6,
        academicSessionId: session2526.id,
        regulation: "REGULATION_2022",
        publishStatus: "PUBLISHED",
    });

    const et1 = studentByRoll.get("764201");
    if (et1) {
        await upsertResult({
            batchId: etSem6Batch.id,
            studentId: et1.id,
            semesterNumber: 6,
            academicSessionId: session2526.id,
            regulation: "REGULATION_2022",
            roll: "764201",
            status: "PASSED",
            gpa: 3.74,
            totalSubjects: 6,
            passedSubjects: 6,
        });
    }
    const et2 = studentByRoll.get("764202");
    if (et2) {
        await upsertResult({
            batchId: etSem6Batch.id,
            studentId: et2.id,
            semesterNumber: 6,
            academicSessionId: session2526.id,
            regulation: "REGULATION_2022",
            roll: "764202",
            status: "REFERRED",
            gpa: null,
            totalSubjects: 6,
            passedSubjects: 5,
            referredRaw: "26761(T,P)",
        });
    }
    const et3 = studentByRoll.get("764203");
    if (et3) {
        await upsertResult({
            batchId: etSem6Batch.id,
            studentId: et3.id,
            semesterNumber: 6,
            academicSessionId: session2526.id,
            regulation: "REGULATION_2022",
            roll: "764203",
            status: "DROPPED",
            gpa: null,
            totalSubjects: 6,
            passedSubjects: 5,
            referredRaw: "26762(TC)",
        });
    }

    // 5. CVT 8th Semester Published Batch (Probidhan 2016 - Graduation vs Pending Referred)
    const cvtSem8Batch = await ensureBatch({
        examName: "Diploma in Engineering 8th Sem Industrial Attachment 2025 (CVT)",
        departmentId: cvtDept.id,
        semesterNumber: 8,
        academicSessionId: session2526.id,
        regulation: "REGULATION_2016",
        publishStatus: "PUBLISHED",
    });

    const cvtGrad = studentByRoll.get("774301");
    if (cvtGrad) {
        const gpas = [3.4, 3.5, 3.55, 3.6, 3.7, 3.75, 3.8, 3.9];
        await upsertResult({
            batchId: cvtSem8Batch.id,
            studentId: cvtGrad.id,
            semesterNumber: 8,
            academicSessionId: session2526.id,
            regulation: "REGULATION_2016",
            roll: "774301",
            status: "PASSED",
            gpa: 3.9,
            totalSubjects: 1,
            passedSubjects: 1,
            totalPendingSem1To7: 0,
        });
        const cgpa = calculateWeightedCgpa(
            gpas.map((gpa, i) => ({ semesterNumber: i + 1, gpa, status: "PASSED" as const })),
            0
        );
        await prisma.student.update({
            where: { id: cvtGrad.id },
            data: { status: "GRADUATED", currentCgpa: cgpa },
        });
    }

    const cvtPending = studentByRoll.get("774302");
    if (cvtPending) {
        await upsertResult({
            batchId: cvtSem8Batch.id,
            studentId: cvtPending.id,
            semesterNumber: 8,
            academicSessionId: session2526.id,
            regulation: "REGULATION_2016",
            roll: "774302",
            status: "PASSED",
            gpa: 3.75,
            totalSubjects: 1,
            passedSubjects: 1,
            totalPendingSem1To7: 1,
        });
        await prisma.student.update({
            where: { id: cvtPending.id },
            data: { status: "COMPLETED_PENDING_REFERRED", currentCgpa: null },
        });
    }

    console.log("BTEB Probidhan 2022 & 2016 seed completed!");
    await prisma.$disconnect();
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
