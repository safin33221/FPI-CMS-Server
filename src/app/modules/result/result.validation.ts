import { z } from "zod";

export const createBatchSchema = z.object({
    academicSessionId: z.string().uuid("Invalid academicSessionId"),
    departmentId: z.string().uuid("Invalid departmentId"),
    semesterId: z.string().uuid("Invalid semesterId"),
    regulation: z.enum(["REGULATION_2022", "REGULATION_2016"]).default("REGULATION_2022"),
    examName: z.string().trim().min(3, "Exam name is required").max(120),
});

export const manualResultSchema = z.object({
    roll: z.string().trim().min(1, "Student roll is required"),
    status: z.enum(["PASSED", "REFERRED", "DROPPED", "WITHHELD", "ABSENT", "EXPELLED"]),
    gpa: z.number().min(0).max(4).nullable().optional(),
    totalSubjects: z.number().int().min(0).max(20).optional(),
    passedSubjects: z.number().int().min(0).max(20).optional(),
    referredCodes: z.string().optional(),
    rawRemark: z.string().optional(),
});

export const importCommitSchema = z.object({
    rows: z
        .array(
            z.object({
                studentId: z.string().uuid(),
                rollSnapshot: z.string().min(1),
                status: z.enum(["PASSED", "REFERRED", "DROPPED", "WITHHELD", "ABSENT", "EXPELLED"]),
                gpa: z.number().min(0).max(4).nullable().optional(),
                totalSubjects: z.number().int().min(0).default(0),
                passedSubjects: z.number().int().min(0).default(0),
                referredCount: z.number().int().min(0).default(0),
                promotionOutcome: z
                    .enum([
                        "PROMOTED",
                        "PROMOTED_WITH_REFERRED",
                        "DROPPED_RETAINED",
                        "HELD_PENDING_RESULT",
                        "GRADUATED",
                        "COMPLETED_WITH_PENDING_REFERRED",
                    ])
                    .nullable()
                    .optional(),
                rawRemark: z.string().nullable().optional(),
                referredSubjects: z
                    .array(
                        z.object({
                            subjectCode: z.string().min(1),
                            failType: z.enum(["T", "P", "TP", "TC", "PC"]),
                        })
                    )
                    .default([]),
            })
        )
        .min(1, "At least one valid row is required to commit"),
});

export const reScrutinySchema = z.object({
    status: z.enum(["PASSED", "REFERRED", "DROPPED", "WITHHELD", "ABSENT", "EXPELLED"]),
    gpa: z.number().min(0).max(4).nullable().optional(),
    totalSubjects: z.number().int().min(0).max(20).optional(),
    passedSubjects: z.number().int().min(0).max(20).optional(),
    referredCodes: z.string().optional(),
    clearSubjectCodes: z.array(z.string()).optional(),
    reason: z.string().trim().min(3, "Reason for re-scrutiny / correction is required").max(500),
});

export const clearBacklogSchema = z.object({
    clearedInBatchId: z.string().uuid().optional(),
    clearedRemark: z.string().trim().max(300).optional(),
    newSemesterGpa: z.number().min(0).max(4).optional(),
});
