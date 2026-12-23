import { AttendanceSessionStatus, AttendanceStatus } from "@prisma/client";
import { z } from "zod";

export const startSessionSchema = z.object({
    subjectAssignmentId: z.string().uuid("Invalid subjectAssignmentId"),
    date: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD")
        .optional(),
    shift: z.string().trim().max(40).optional(),
    isProxy: z.boolean().optional(),
    scheduledTeacherId: z.string().uuid("Invalid scheduledTeacherId").optional(),
    overrideRoomId: z.string().uuid("Invalid overrideRoomId").optional(),
    isExtraClass: z.boolean().optional(),
    periodCount: z.number().int().min(1).max(4).optional(),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
    accuracy: z.number().min(0).max(10000).optional(),
});

export const updateSessionStatusSchema = z.object({
    status: z.enum([
        AttendanceSessionStatus.ACTIVE,
        AttendanceSessionStatus.PAUSED,
        AttendanceSessionStatus.ENDED,
        AttendanceSessionStatus.CANCELLED,
    ]),
});

export const manualOverrideSchema = z.object({
    studentId: z.string().uuid("Invalid studentId"),
    status: z.enum([
        AttendanceStatus.PRESENT,
        AttendanceStatus.ABSENT,
        AttendanceStatus.LATE,
    ]),
    remarks: z.string().trim().max(250).optional(),
});

export const verifyScanSchema = z.object({
    token: z.string().min(10, "Invalid QR token"),
    deviceHash: z
        .string()
        .trim()
        .min(16, "Invalid device fingerprint")
        .max(128),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
});

export const submitWirelessSchema = z.object({
    sessionId: z.string().uuid("Invalid sessionId"),
    code: z.string().trim().regex(/^\d{4}$/, "Code must be 4 digits"),
    deviceHash: z
        .string()
        .trim()
        .min(16, "Invalid device fingerprint")
        .max(128),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
    accuracy: z.number().min(0).max(10000).optional(),
});

export const updateConfigSchema = z.object({
    campusLatitude: z.number().min(-90).max(90).optional(),
    campusLongitude: z.number().min(-180).max(180).optional(),
    geofenceRadiusMeters: z.number().int().min(50).max(200).optional(),
    geofenceEnabled: z.boolean().optional(),
    strictDeviceBinding: z.boolean().optional(),
    qrRotationSeconds: z.number().int().min(10).max(30).optional(),
    graceWindowSeconds: z.number().int().min(2).max(8).optional(),
});
