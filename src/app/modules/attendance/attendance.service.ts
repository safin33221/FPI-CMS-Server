import {
    AttendanceAuditReason,
    AttendanceMethod,
    AttendanceSessionStatus,
    AttendanceStatus,
    StudentStatus,
} from "@prisma/client";
import { prisma } from "../../../lib/prisma.js";
import AppError from "../../error/AppError.js";
import httpCode from "../../utils/httpStatus.js";
import {
    generateSessionSecret,
    getDhakaDateString,
    getTimeBucket,
    haversineDistanceMeters,
    parseQrToken,
    signQrToken,
    verifyQrToken,
} from "./attendance.utils.js";

const getOrCreateConfig = async () => {
    return prisma.attendanceConfig.upsert({
        where: { id: "default" },
        update: {},
        create: { id: "default" },
    });
};

const resolveTeacher = async (userId: string) => {
    const teacher = await prisma.teacher.findUnique({
        where: { userId },
        select: { id: true, user: { select: { name: true } } },
    });
    if (!teacher) {
        throw new AppError(httpCode.NOT_FOUND, "Teacher profile not found");
    }
    return teacher;
};

const assertTeacherOwnsAssignment = async (
    teacherId: string,
    subjectAssignmentId: string
) => {
    const assignment = await prisma.teachingAssignment.findUnique({
        where: {
            teacherId_subjectAssignmentId: {
                teacherId,
                subjectAssignmentId,
            },
        },
        include: {
            subjectAssignment: {
                include: {
                    subject: { select: { id: true, code: true, name: true } },
                    department: { select: { id: true, code: true, name: true } },
                    semester: { select: { id: true, name: true, number: true } },
                },
            },
        },
    });

    if (!assignment || !assignment.isActive) {
        throw new AppError(
            httpCode.FORBIDDEN,
            "You are not assigned to this class"
        );
    }

    return assignment.subjectAssignment;
};

const buildTokenPayload = (
    sessionId: string,
    secret: string,
    rotationSeconds: number,
    graceSeconds: number
) => {
    const serverUtcMs = Date.now();
    const stepMs = rotationSeconds * 1000;
    const bucket = getTimeBucket(serverUtcMs, rotationSeconds);
    const expiresAtMs = (bucket + 1) * stepMs;
    const token = signQrToken(sessionId, bucket, secret);

    return {
        token,
        bucket,
        serverUtcMs,
        expiresAtMs,
        rotationSeconds,
        graceSeconds,
    };
};

const startOrResumeSession = async (
    userId: string,
    payload: {
        subjectAssignmentId: string;
        date?: string | undefined;
        shift?: string | undefined;
    }
) => {
    const teacher = await resolveTeacher(userId);
    const subjectAssignment = await assertTeacherOwnsAssignment(
        teacher.id,
        payload.subjectAssignmentId
    );
    const targetDate = payload.date || getDhakaDateString();
    const config = await getOrCreateConfig();

    const currentAcademicSession = await prisma.academicSession.findFirst({
        where: { isCurrent: true },
        select: { id: true },
    });

    // Resume an existing ACTIVE or PAUSED session for today's class if one exists
    let session = await prisma.attendanceSession.findFirst({
        where: {
            teacherId: teacher.id,
            subjectAssignmentId: payload.subjectAssignmentId,
            date: targetDate,
            status: {
                in: [AttendanceSessionStatus.ACTIVE, AttendanceSessionStatus.PAUSED],
            },
        },
        orderBy: { createdAt: "desc" },
    });

    if (session && session.status === AttendanceSessionStatus.PAUSED) {
        session = await prisma.attendanceSession.update({
            where: { id: session.id },
            data: {
                status: AttendanceSessionStatus.ACTIVE,
                pausedAt: null,
            },
        });
    } else if (!session) {
        session = await prisma.attendanceSession.create({
            data: {
                subjectAssignmentId: payload.subjectAssignmentId,
                teacherId: teacher.id,
                academicSessionId: currentAcademicSession?.id ?? null,
                date: targetDate,
                shift: payload.shift ?? null,
                status: AttendanceSessionStatus.ACTIVE,
                sessionSecret: generateSessionSecret(),
                rotationSeconds: config.qrRotationSeconds,
                graceSeconds: config.graceWindowSeconds,
                geofenceRequired: config.geofenceEnabled,
            },
        });
    }

    const tokenData = buildTokenPayload(
        session.id,
        session.sessionSecret,
        session.rotationSeconds,
        session.graceSeconds
    );

    return {
        session: {
            id: session.id,
            status: session.status,
            date: session.date,
            shift: session.shift,
            rotationSeconds: session.rotationSeconds,
            graceSeconds: session.graceSeconds,
            geofenceRequired: session.geofenceRequired,
            startedAt: session.startedAt,
            subject: subjectAssignment.subject,
            department: subjectAssignment.department,
            semester: subjectAssignment.semester,
        },
        qr: tokenData,
    };
};

const getQrToken = async (userId: string, sessionId: string) => {
    const teacher = await resolveTeacher(userId);
    const session = await prisma.attendanceSession.findUnique({
        where: { id: sessionId },
    });

    if (!session || session.teacherId !== teacher.id) {
        throw new AppError(httpCode.NOT_FOUND, "Attendance session not found");
    }

    if (session.status !== AttendanceSessionStatus.ACTIVE) {
        return {
            status: session.status,
            qr: null,
        };
    }

    return {
        status: session.status,
        qr: buildTokenPayload(
            session.id,
            session.sessionSecret,
            session.rotationSeconds,
            session.graceSeconds
        ),
    };
};

const getSessionLiveFeed = async (userId: string, sessionId: string) => {
    const teacher = await resolveTeacher(userId);
    const session = await prisma.attendanceSession.findUnique({
        where: { id: sessionId },
        include: {
            subjectAssignment: {
                include: {
                    subject: { select: { id: true, code: true, name: true } },
                    department: { select: { id: true, code: true, name: true } },
                    semester: { select: { id: true, name: true, number: true } },
                },
            },
        },
    });

    if (!session || session.teacherId !== teacher.id) {
        throw new AppError(httpCode.NOT_FOUND, "Attendance session not found");
    }

    const [students, records, auditCount] = await Promise.all([
        prisma.student.findMany({
            where: {
                departmentId: session.subjectAssignment.departmentId,
                semesterId: session.subjectAssignment.semesterId,
                status: { not: StudentStatus.DROPPED },
            },
            select: {
                id: true,
                name: true,
                roll: true,
                registrationNo: true,
                boundDeviceHash: true,
            },
            orderBy: [{ roll: "asc" }, { name: "asc" }],
        }),
        prisma.attendanceRecord.findMany({
            where: {
                subjectAssignmentId: session.subjectAssignmentId,
                date: session.date,
            },
            orderBy: { scannedAt: "desc" },
        }),
        prisma.attendanceAuditLog.count({
            where: {
                sessionId: session.id,
                reason: { not: AttendanceAuditReason.DUPLICATE_SCAN },
            },
        }),
    ]);

    const recordMap = new Map(records.map((r) => [r.studentId, r]));

    const roster = students.map((s) => {
        const rec = recordMap.get(s.id);
        return {
            id: s.id,
            name: s.name,
            roll: s.roll,
            registrationNo: s.registrationNo,
            status: rec?.status ?? null,
            markedVia: rec?.markedVia ?? null,
            scannedAt: rec?.scannedAt ?? null,
            hasBoundDevice: Boolean(s.boundDeviceHash),
        };
    });

    const presentCount = roster.filter((r) => r.status === AttendanceStatus.PRESENT).length;
    const lateCount = roster.filter((r) => r.status === AttendanceStatus.LATE).length;
    const absentCount = roster.filter((r) => r.status === AttendanceStatus.ABSENT).length;

    const recentScans = roster
        .filter((r) => r.markedVia === AttendanceMethod.QR && r.scannedAt)
        .sort(
            (a, b) =>
                new Date(b.scannedAt!).getTime() - new Date(a.scannedAt!).getTime()
        )
        .slice(0, 8);

    return {
        session: {
            id: session.id,
            status: session.status,
            date: session.date,
            startedAt: session.startedAt,
            endedAt: session.endedAt,
            subject: session.subjectAssignment.subject,
            department: session.subjectAssignment.department,
            semester: session.subjectAssignment.semester,
        },
        stats: {
            totalStudents: students.length,
            presentCount,
            lateCount,
            absentCount,
            unmarkedCount: students.length - (presentCount + lateCount + absentCount),
            auditWarningsCount: auditCount,
        },
        recentScans,
        roster,
    };
};

const updateSessionStatus = async (
    userId: string,
    sessionId: string,
    status: AttendanceSessionStatus
) => {
    const teacher = await resolveTeacher(userId);
    const session = await prisma.attendanceSession.findUnique({
        where: { id: sessionId },
    });

    if (!session || session.teacherId !== teacher.id) {
        throw new AppError(httpCode.NOT_FOUND, "Attendance session not found");
    }

    if (session.status === AttendanceSessionStatus.ENDED) {
        throw new AppError(
            httpCode.BAD_REQUEST,
            "Session has already ended. Start a new session instead."
        );
    }

    const updated = await prisma.attendanceSession.update({
        where: { id: sessionId },
        data: {
            status,
            pausedAt: status === AttendanceSessionStatus.PAUSED ? new Date() : null,
            endedAt: status === AttendanceSessionStatus.ENDED ? new Date() : null,
        },
    });

    return {
        id: updated.id,
        status: updated.status,
        pausedAt: updated.pausedAt,
        endedAt: updated.endedAt,
    };
};

const manualOverride = async (
    userId: string,
    sessionId: string,
    payload: {
        studentId: string;
        status: AttendanceStatus;
        remarks?: string | undefined;
    }
) => {
    const teacher = await resolveTeacher(userId);
    const session = await prisma.attendanceSession.findUnique({
        where: { id: sessionId },
        include: {
            subjectAssignment: {
                select: { departmentId: true, semesterId: true },
            },
        },
    });

    if (!session || session.teacherId !== teacher.id) {
        throw new AppError(httpCode.NOT_FOUND, "Attendance session not found");
    }

    const student = await prisma.student.findUnique({
        where: { id: payload.studentId },
        select: { id: true, departmentId: true, semesterId: true },
    });

    if (
        !student ||
        student.departmentId !== session.subjectAssignment.departmentId ||
        student.semesterId !== session.subjectAssignment.semesterId
    ) {
        throw new AppError(
            httpCode.BAD_REQUEST,
            "Student is not enrolled in this class"
        );
    }

    const record = await prisma.attendanceRecord.upsert({
        where: {
            studentId_subjectAssignmentId_date: {
                studentId: payload.studentId,
                subjectAssignmentId: session.subjectAssignmentId,
                date: session.date,
            },
        },
        update: {
            status: payload.status,
            remarks: payload.remarks ?? null,
            sessionId: session.id,
            markedVia: AttendanceMethod.MANUAL,
            teacherId: teacher.id,
            academicSessionId: session.academicSessionId,
        },
        create: {
            studentId: payload.studentId,
            subjectAssignmentId: session.subjectAssignmentId,
            teacherId: teacher.id,
            academicSessionId: session.academicSessionId,
            date: session.date,
            status: payload.status,
            remarks: payload.remarks ?? null,
            sessionId: session.id,
            markedVia: AttendanceMethod.MANUAL,
        },
    });

    return record;
};

const logAudit = async (data: {
    sessionId?: string | undefined;
    studentId?: string | undefined;
    userId?: string | undefined;
    deviceHash?: string | undefined;
    reason: AttendanceAuditReason;
    metadata?: Record<string, unknown> | undefined;
    ipAddress?: string | undefined;
}) => {
    try {
        await prisma.attendanceAuditLog.create({
            data: {
                sessionId: data.sessionId ?? null,
                studentId: data.studentId ?? null,
                userId: data.userId ?? null,
                deviceHash: data.deviceHash ?? null,
                reason: data.reason,
                metadata: (data.metadata as any) ?? undefined,
                ipAddress: data.ipAddress ?? null,
            },
        });
    } catch {
        // Never break user flow if audit logging fails
    }
};

const verifyScan = async (
    userId: string,
    payload: {
        token: string;
        deviceHash: string;
        latitude?: number | undefined;
        longitude?: number | undefined;
    },
    ipAddress?: string | undefined
) => {
    const parsed = parseQrToken(payload.token);
    if (!parsed) {
        throw new AppError(
            httpCode.BAD_REQUEST,
            "Invalid QR code. Please scan the classroom attendance QR."
        );
    }

    const student = await prisma.student.findUnique({
        where: { userId },
        select: {
            id: true,
            name: true,
            roll: true,
            status: true,
            departmentId: true,
            semesterId: true,
            boundDeviceHash: true,
        },
    });

    if (!student) {
        throw new AppError(httpCode.NOT_FOUND, "Student profile not found");
    }

    if (student.status === StudentStatus.DROPPED || student.status === StudentStatus.SUSPENDED) {
        throw new AppError(httpCode.FORBIDDEN, "Your student account is not active");
    }

    const session = await prisma.attendanceSession.findUnique({
        where: { id: parsed.sessionId },
        include: {
            subjectAssignment: {
                include: {
                    subject: { select: { code: true, name: true } },
                },
            },
            teacher: {
                include: {
                    user: { select: { name: true } },
                },
            },
        },
    });

    if (!session) {
        throw new AppError(httpCode.NOT_FOUND, "Attendance session not found");
    }

    // 1. Check session is ACTIVE
    if (session.status !== AttendanceSessionStatus.ACTIVE) {
        await logAudit({
            sessionId: session.id,
            studentId: student.id,
            userId,
            deviceHash: payload.deviceHash,
            reason: AttendanceAuditReason.SESSION_INACTIVE,
            metadata: { sessionStatus: session.status },
            ipAddress,
        });
        throw new AppError(
            httpCode.BAD_REQUEST,
            session.status === AttendanceSessionStatus.PAUSED
                ? "Attendance is currently paused by your teacher"
                : "This attendance session has already ended"
        );
    }

    // 2. Cryptographic signature & UTC time-bucket + grace window verification
    const verification = verifyQrToken(
        parsed,
        session.sessionSecret,
        session.rotationSeconds,
        session.graceSeconds,
        Date.now()
    );

    if (!verification.valid) {
        await logAudit({
            sessionId: session.id,
            studentId: student.id,
            userId,
            deviceHash: payload.deviceHash,
            reason:
                verification.reason === "INVALID_SIGNATURE"
                    ? AttendanceAuditReason.INVALID_SIGNATURE
                    : AttendanceAuditReason.EXPIRED_TOKEN,
            metadata: {
                bucketDelta: verification.bucketDelta,
            },
            ipAddress,
        });
        throw new AppError(
            httpCode.BAD_REQUEST,
            verification.reason === "EXPIRED_TOKEN"
                ? "Code just refreshed — hold steady for a second"
                : "Invalid QR signature"
        );
    }

    // 3. Enrollment guard
    if (
        student.departmentId !== session.subjectAssignment.departmentId ||
        student.semesterId !== session.subjectAssignment.semesterId
    ) {
        await logAudit({
            sessionId: session.id,
            studentId: student.id,
            userId,
            deviceHash: payload.deviceHash,
            reason: AttendanceAuditReason.NOT_ENROLLED,
            ipAddress,
        });
        throw new AppError(
            httpCode.FORBIDDEN,
            "You are not enrolled in this class"
        );
    }

    // 4. Idempotency guard (already marked for this class today)
    const existingRecord = await prisma.attendanceRecord.findUnique({
        where: {
            studentId_subjectAssignmentId_date: {
                studentId: student.id,
                subjectAssignmentId: session.subjectAssignmentId,
                date: session.date,
            },
        },
    });

    if (
        existingRecord &&
        (existingRecord.status === AttendanceStatus.PRESENT ||
            existingRecord.status === AttendanceStatus.LATE)
    ) {
        return {
            alreadyMarked: true,
            status: existingRecord.status,
            subjectName: session.subjectAssignment.subject.name,
            subjectCode: session.subjectAssignment.subject.code,
            teacherName: session.teacher.user.name,
            scannedAt: existingRecord.scannedAt ?? existingRecord.updatedAt,
            message: "Attendance already recorded",
        };
    }

    // 5. Anti-Buddy-Scanning: One Device = One Student per Session
    const deviceCollision = await prisma.attendanceRecord.findFirst({
        where: {
            sessionId: session.id,
            deviceHash: payload.deviceHash,
            studentId: { not: student.id },
        },
        select: { id: true, studentId: true },
    });

    if (deviceCollision) {
        await logAudit({
            sessionId: session.id,
            studentId: student.id,
            userId,
            deviceHash: payload.deviceHash,
            reason: AttendanceAuditReason.DEVICE_COLLISION,
            metadata: { collidingStudentId: deviceCollision.studentId },
            ipAddress,
        });
        throw new AppError(
            httpCode.FORBIDDEN,
            "This device was already used for another student in this class"
        );
    }

    // 6. Optional primary device binding check
    const config = await getOrCreateConfig();
    if (
        config.strictDeviceBinding &&
        student.boundDeviceHash &&
        student.boundDeviceHash !== payload.deviceHash
    ) {
        await logAudit({
            sessionId: session.id,
            studentId: student.id,
            userId,
            deviceHash: payload.deviceHash,
            reason: AttendanceAuditReason.DEVICE_MISMATCH,
            ipAddress,
        });
        throw new AppError(
            httpCode.FORBIDDEN,
            "Unrecognized device. Ask your teacher or admin to reset your bound device."
        );
    }

    // 7. Optional Campus Geofencing
    if (session.geofenceRequired || config.geofenceEnabled) {
        if (
            typeof payload.latitude !== "number" ||
            typeof payload.longitude !== "number"
        ) {
            throw new AppError(
                httpCode.BAD_REQUEST,
                "Location permission is required to verify you are on campus"
            );
        }

        const distanceMeters = haversineDistanceMeters(
            payload.latitude,
            payload.longitude,
            config.campusLatitude,
            config.campusLongitude
        );

        if (distanceMeters > config.geofenceRadiusMeters) {
            await logAudit({
                sessionId: session.id,
                studentId: student.id,
                userId,
                deviceHash: payload.deviceHash,
                reason: AttendanceAuditReason.OUT_OF_RANGE,
                metadata: {
                    distanceMeters,
                    allowedMeters: config.geofenceRadiusMeters,
                },
                ipAddress,
            });
            throw new AppError(
                httpCode.FORBIDDEN,
                `You are ${distanceMeters}m away from campus (allowed: ${config.geofenceRadiusMeters}m)`
            );
        }
    }

    const now = new Date();

    // Persist attendance + soft-bind primary device atomically
    await prisma.$transaction([
        prisma.attendanceRecord.upsert({
            where: {
                studentId_subjectAssignmentId_date: {
                    studentId: student.id,
                    subjectAssignmentId: session.subjectAssignmentId,
                    date: session.date,
                },
            },
            update: {
                status: AttendanceStatus.PRESENT,
                sessionId: session.id,
                markedVia: AttendanceMethod.QR,
                deviceHash: payload.deviceHash,
                scannedAt: now,
                latitude: payload.latitude ?? null,
                longitude: payload.longitude ?? null,
                teacherId: session.teacherId,
                academicSessionId: session.academicSessionId,
            },
            create: {
                studentId: student.id,
                subjectAssignmentId: session.subjectAssignmentId,
                teacherId: session.teacherId,
                academicSessionId: session.academicSessionId,
                date: session.date,
                status: AttendanceStatus.PRESENT,
                sessionId: session.id,
                markedVia: AttendanceMethod.QR,
                deviceHash: payload.deviceHash,
                scannedAt: now,
                latitude: payload.latitude ?? null,
                longitude: payload.longitude ?? null,
            },
        }),
        ...(!student.boundDeviceHash
            ? [
                  prisma.student.update({
                      where: { id: student.id },
                      data: {
                          boundDeviceHash: payload.deviceHash,
                          deviceBoundAt: now,
                      },
                  }),
              ]
            : []),
    ]);

    return {
        alreadyMarked: false,
        status: AttendanceStatus.PRESENT,
        subjectName: session.subjectAssignment.subject.name,
        subjectCode: session.subjectAssignment.subject.code,
        teacherName: session.teacher.user.name,
        scannedAt: now,
        message: "Marked Present",
    };
};

const resetStudentDevice = async (studentId: string) => {
    const student = await prisma.student.findUnique({
        where: { id: studentId },
        select: { id: true, name: true },
    });

    if (!student) {
        throw new AppError(httpCode.NOT_FOUND, "Student not found");
    }

    await prisma.student.update({
        where: { id: studentId },
        data: {
            boundDeviceHash: null,
            deviceBoundAt: null,
        },
    });

    return { studentId: student.id, name: student.name };
};

const getConfig = async () => getOrCreateConfig();

const updateConfig = async (payload: {
    campusLatitude?: number | undefined;
    campusLongitude?: number | undefined;
    geofenceRadiusMeters?: number | undefined;
    geofenceEnabled?: boolean | undefined;
    strictDeviceBinding?: boolean | undefined;
    qrRotationSeconds?: number | undefined;
    graceWindowSeconds?: number | undefined;
}) => {
    const cleanData: Record<string, number | boolean> = {};
    if (payload.campusLatitude !== undefined) cleanData.campusLatitude = payload.campusLatitude;
    if (payload.campusLongitude !== undefined) cleanData.campusLongitude = payload.campusLongitude;
    if (payload.geofenceRadiusMeters !== undefined) cleanData.geofenceRadiusMeters = payload.geofenceRadiusMeters;
    if (payload.geofenceEnabled !== undefined) cleanData.geofenceEnabled = payload.geofenceEnabled;
    if (payload.strictDeviceBinding !== undefined) cleanData.strictDeviceBinding = payload.strictDeviceBinding;
    if (payload.qrRotationSeconds !== undefined) cleanData.qrRotationSeconds = payload.qrRotationSeconds;
    if (payload.graceWindowSeconds !== undefined) cleanData.graceWindowSeconds = payload.graceWindowSeconds;

    return prisma.attendanceConfig.upsert({
        where: { id: "default" },
        update: cleanData,
        create: {
            id: "default",
            ...cleanData,
        },
    });
};

export const attendanceService = {
    startOrResumeSession,
    getQrToken,
    getSessionLiveFeed,
    updateSessionStatus,
    manualOverride,
    verifyScan,
    resetStudentDevice,
    getConfig,
    updateConfig,
};
