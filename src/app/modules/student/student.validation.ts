import { Shift, StudentStatus } from "@prisma/client";
import { z } from "zod";

const optionalTrimmedString = z
    .string()
    .trim()
    .transform((val) => (val === "" ? null : val))
    .nullable()
    .optional();

export const createStudentSchema = z.object({
    name: z.string().trim().min(2, "Student name is required"),
    departmentId: z.string().min(1, "Department is required"),
    semesterId: z.string().min(1, "Semester is required"),
    shift: z.nativeEnum(Shift).default(Shift.MORNING),
    roll: optionalTrimmedString,
    registrationNo: optionalTrimmedString,
    session: optionalTrimmedString,
    batch: optionalTrimmedString,
    phone: optionalTrimmedString,
    dob: z.string().nullable().optional(),
    isTransferredIn: z.boolean().optional().default(false),
    joinedSemester: z.number().int().min(1).max(8).optional().default(1),
    transferDate: z.string().nullable().optional(),
    tcNumber: optionalTrimmedString,
});

export const updateStudentSchema = z.object({
    name: z.string().trim().min(2).optional(),
    departmentId: z.string().min(1).optional(),
    semesterId: z.string().min(1).optional(),
    shift: z.nativeEnum(Shift).optional(),
    overrideShift: z.boolean().optional(),
    roll: optionalTrimmedString,
    registrationNo: optionalTrimmedString,
    session: optionalTrimmedString,
    batch: optionalTrimmedString,
    phone: optionalTrimmedString,
    dob: z.string().nullable().optional(),
    status: z.nativeEnum(StudentStatus).optional(),
    isTransferredIn: z.boolean().optional(),
    joinedSemester: z.number().int().min(1).max(8).optional(),
    transferDate: z.string().nullable().optional(),
    tcNumber: optionalTrimmedString,
});

export const transferOutSchema = z.object({
    tcNumber: z.string().trim().min(1, "TC number is required"),
    transferDate: z.string().optional(),
});

export const bulkBoardRollSchema = z.object({
    updates: z
        .array(
            z
                .object({
                    studentId: z.string().min(1).optional(),
                    admissionId: z.string().min(1).optional(),
                    roll: z.string().trim().min(1, "Roll is required"),
                    registrationNo: z
                        .string()
                        .trim()
                        .min(1, "Registration No is required"),
                })
                .refine((item) => Boolean(item.studentId || item.admissionId), {
                    message: "Either studentId or admissionId is required",
                })
        )
        .min(1, "At least one student update is required"),
});

export type CreateStudentInput = z.infer<typeof createStudentSchema>;
export type UpdateStudentInput = z.infer<typeof updateStudentSchema>;
export type TransferOutInput = z.infer<typeof transferOutSchema>;
export type BulkBoardRollInput = z.infer<typeof bulkBoardRollSchema>;
