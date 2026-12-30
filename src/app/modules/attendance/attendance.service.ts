import {
    AttendanceAuditReason,
    AttendanceMethod,
    AttendanceSessionStatus,
    AttendanceStatus,
    Prisma,
    Role,
    Shift,
    StudentStatus,
    SystemAuditAction,
} from "@prisma/client";
import { prisma } from "../../../lib/prisma.js";
import AppError from "../../error/AppError.js";
import { recordAuditLog } from "../../utils/auditLog.js";
import { getLeadershipScope } from "../../utils/departmentScope.js";
import httpCode from "../../utils/httpStatus.js";
import { assertTeacherShiftAccess } from "../../utils/timeAndShift.js";
import {
    INACTIVE_STUDENT_STATUSES,
    isReadOnlyStudentStatus,
} from "../../utils/studentStatus.js";
import {
    generateLive4DigitCode,
    generateSessionSecret,
    getDhakaDateString,
    getTimeBucket,
    haversineDistanceMeters,
    parseQrToken,
    signQrToken,
    verifyLive4DigitCode,
    verifyQrToken,
} from "./attendance.utils.js";

const SESSION_INACTIVITY_TIMEOUT_MS = 25_000;
const HEARTBEAT_WRITE_INTERVAL_MS = 5_000;

const isSessionStale = (session: {
    status: AttendanceSessionStatus;
    updatedAt: Date;
}): boolean =>
    (session.status === AttendanceSessionStatus.ACTIVE ||
        session.status === AttendanceSessionStatus.PAUSED) &&
    Date.now() - session.updatedAt.getTime() > SESSION_INACTIVITY_TIMEOUT_MS;

const expireStaleSessions = async (
    filter?: Prisma.AttendanceSessionWhereInput
) => {
    const cutoff = new Date(Date.now() - SESSION_INACTIVITY_TIMEOUT_MS);
    await prisma.attendanceSession.updateMany({
        where: {
            ...filter,
            status: {
                in: [
                    AttendanceSessionStatus.ACTIVE,
                    AttendanceSessionStatus.PAUSED,
                ],
            },
            updatedAt: { lt: cutoff },
        },
        data: {
            status: AttendanceSessionStatus.ENDED,
            endedAt: new Date(),
        },
    });
};

const touchSessionHeartbeat = async (session: {
    id: string;
    status: AttendanceSessionStatus;
    updatedAt: Date;
}) => {
    if (
        session.status !== AttendanceSessionStatus.ACTIVE &&
        session.status !== AttendanceSessionStatus.PAUSED
    ) {
        return;
    }
    if (Date.now() - session.updatedAt.getTime() < HEARTBEAT_WRITE_INTERVAL_MS) {
        return;
    }
    await prisma.attendanceSession.updateMany({
        where: {
            id: session.id,
            status: {
                in: [
                    AttendanceSessionStatus.ACTIVE,
                    AttendanceSessionStatus.PAUSED,
                ],
            },
        },
        data: {
            updatedAt: new Date(),
        },
    });
};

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
        select: { id: true, shift: true, user: { select: { name: true } } },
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
    const assignment = await prisma.teachingAssignment.findFirst({
        where: {
            teacherId,
            subjectAssignmentId,
            isActive: true,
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

    if (!assignment) {
        throw new AppError(
            httpCode.FORBIDDEN,
            "You are not assigned to this class"
        );
    }

    return assignment.subjectAssignment;
};

const normalizeShiftValue = (shift?: string | null): Shift | null => {
    if (!shift) return null;
    const upper = shift.trim().toUpperCase();
    if (upper === Shift.MORNING) return Shift.MORNING;
    if (upper === Shift.DAY) return Shift.DAY;
    return null;
};

const isSessionConductor = (
    session: { teacherId: string; conductedByTeacherId: string | null },
    teacherId: string
): boolean =>
    session.teacherId === teacherId || session.conductedByTeacherId === teacherId;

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
    const code = generateLive4DigitCode(sessionId, bucket, secret);

    return {
        code,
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
        isProxy?: boolean | undefined;
        scheduledTeacherId?: string | undefined;
        overrideRoomId?: string | undefined;
        isExtraClass?: boolean | undefined;
        periodCount?: number | undefined;
        latitude?: number | undefined;
        longitude?: number | undefined;
        accuracy?: number | undefined;
    }
) => {
    const teacher = await resolveTeacher(userId);
    let subjectAssignment: {
        id: string;
        subject: { id: string; code: string; name: string };
        department: { id: string; code: string; name: string };
        semester: { id: string; name: string; number: number };
    };
    let scheduledTeacherId = teacher.id;

    if (payload.isProxy) {
        const assignment = await prisma.subjectAssignment.findUnique({
            where: { id: payload.subjectAssignmentId },
            include: {
                subject: { select: { id: true, code: true, name: true } },
                department: { select: { id: true, code: true, name: true } },
                semester: { select: { id: true, name: true, number: true } },
                teachingAssignments: {
                    where: { isActive: true },
                    select: { teacherId: true },
                    take: 1,
                },
            },
        });
        if (!assignment) {
            throw new AppError(httpCode.NOT_FOUND, "Subject assignment not found");
        }
        subjectAssignment = assignment;
        scheduledTeacherId =
            payload.scheduledTeacherId ??
            assignment.teachingAssignments[0]?.teacherId ??
            teacher.id;
    } else {
        subjectAssignment = await assertTeacherOwnsAssignment(
            teacher.id,
            payload.subjectAssignmentId
        );
    }

    let overrideRoom: { id: string; roomCode: string; buildingName: string } | null = null;
    if (payload.overrideRoomId) {
        overrideRoom = await prisma.room.findUnique({
            where: { id: payload.overrideRoomId },
            select: { id: true, roomCode: true, buildingName: true },
        });
        if (!overrideRoom) {
            throw new AppError(httpCode.NOT_FOUND, "Override room not found");
        }
    }

    const targetDate = payload.date || getDhakaDateString();
    const config = await getOrCreateConfig();
    const isExtraClass = payload.isExtraClass ?? false;
    const periodCount = payload.periodCount ?? 1;

    const currentAcademicSession = await prisma.academicSession.findFirst({
        where: { isCurrent: true },
        select: { id: true },
    });

    const requestedShift = normalizeShiftValue(payload.shift);
    const resolvedShift: Shift =
        requestedShift ??
        (teacher.shift === "DAY" ? Shift.DAY : Shift.MORNING);
    assertTeacherShiftAccess(
        teacher.shift,
        resolvedShift,
        "start an attendance session in another shift"
    );

    // Expire any stale sessions for this teacher or class+shift before starting/resuming
    await expireStaleSessions({
        OR: [
            { teacherId: teacher.id },
            { conductedByTeacherId: teacher.id },
            {
                subjectAssignmentId: payload.subjectAssignmentId,
                date: targetDate,
                shift: resolvedShift,
            },
        ],
    });

    // Resume an existing ACTIVE or PAUSED session for today's class if one exists
    let session = await prisma.attendanceSession.findFirst({
        where: {
            OR: [{ teacherId: teacher.id }, { conductedByTeacherId: teacher.id }],
            subjectAssignmentId: payload.subjectAssignmentId,
            date: targetDate,
            isExtraClass,
            shift: resolvedShift,
            status: {
                in: [AttendanceSessionStatus.ACTIVE, AttendanceSessionStatus.PAUSED],
            },
        },
        orderBy: { createdAt: "desc" },
    });

    // Ensure no duplicate/stale ACTIVE or PAUSED sessions remain open for this teacher or class+shift
    await prisma.attendanceSession.updateMany({
        where: {
            ...(session ? { id: { not: session.id } } : {}),
            status: {
                in: [AttendanceSessionStatus.ACTIVE, AttendanceSessionStatus.PAUSED],
            },
            OR: [
                { teacherId: teacher.id },
                { conductedByTeacherId: teacher.id },
                {
                    subjectAssignmentId: payload.subjectAssignmentId,
                    date: targetDate,
                    shift: resolvedShift,
                },
            ],
        },
        data: {
            status: AttendanceSessionStatus.ENDED,
            endedAt: new Date(),
        },
    });

    const gpsUpdate =
        typeof payload.latitude === "number" && typeof payload.longitude === "number"
            ? {
                  teacherLatitude: payload.latitude,
                  teacherLongitude: payload.longitude,
                  teacherGpsAccuracy: payload.accuracy ?? null,
              }
            : {};

    if (session && session.status === AttendanceSessionStatus.PAUSED) {
        session = await prisma.attendanceSession.update({
            where: { id: session.id },
            data: {
                status: AttendanceSessionStatus.ACTIVE,
                pausedAt: null,
                ...(payload.overrideRoomId !== undefined
                    ? { overrideRoomId: payload.overrideRoomId }
                    : {}),
                ...gpsUpdate,
            },
        });
    } else if (session && Object.keys(gpsUpdate).length > 0) {
        session = await prisma.attendanceSession.update({
            where: { id: session.id },
            data: gpsUpdate,
        });
    } else if (!session) {
        session = await prisma.attendanceSession.create({
            data: {
                subjectAssignmentId: payload.subjectAssignmentId,
                teacherId: scheduledTeacherId,
                conductedByTeacherId: teacher.id,
                overrideRoomId: payload.overrideRoomId ?? null,
                isExtraClass,
                periodCount,
                academicSessionId: currentAcademicSession?.id ?? null,
                date: targetDate,
                shift: resolvedShift,
                status: AttendanceSessionStatus.ACTIVE,
                sessionSecret: generateSessionSecret(),
                rotationSeconds: config.qrRotationSeconds,
                graceSeconds: config.graceWindowSeconds,
                geofenceRequired: config.geofenceEnabled,
                teacherLatitude: payload.latitude ?? null,
                teacherLongitude: payload.longitude ?? null,
                teacherGpsAccuracy: payload.accuracy ?? null,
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
            isExtraClass: session.isExtraClass,
            periodCount: session.periodCount,
            isProxy:
                session.conductedByTeacherId !== null &&
                session.conductedByTeacherId !== session.teacherId,
            overrideRoom,
            rotationSeconds: session.rotationSeconds,
            graceSeconds: session.graceSeconds,
            geofenceRequired: session.geofenceRequired,
            teacherGpsActive:
                session.teacherLatitude !== null && session.teacherLongitude !== null,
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

    if (!session || !isSessionConductor(session, teacher.id)) {
        throw new AppError(httpCode.NOT_FOUND, "Attendance session not found");
    }

    if (session.status !== AttendanceSessionStatus.ACTIVE) {
        return {
            status: session.status,
            qr: null,
        };
    }

    await touchSessionHeartbeat(session);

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
            overrideRoom: { select: { id: true, roomCode: true, buildingName: true } },
            conductedByTeacher: {
                include: { user: { select: { name: true } } },
            },
            subjectAssignment: {
                include: {
                    subject: { select: { id: true, code: true, name: true } },
                    department: { select: { id: true, code: true, name: true } },
                    semester: { select: { id: true, name: true, number: true } },
                },
            },
        },
    });

    if (!session || !isSessionConductor(session, teacher.id)) {
        throw new AppError(httpCode.NOT_FOUND, "Attendance session not found");
    }

    await touchSessionHeartbeat(session);

    const sessionShiftFilter = normalizeShiftValue(session.shift);

    const [students, records, auditCount] = await Promise.all([
        prisma.student.findMany({
            where: {
                departmentId: session.subjectAssignment.departmentId,
                semesterId: session.subjectAssignment.semesterId,
                status: { notIn: INACTIVE_STUDENT_STATUSES },
                ...(sessionShiftFilter ? { shift: sessionShiftFilter } : {}),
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
                ...(sessionShiftFilter ? { shift: sessionShiftFilter } : {}),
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
            isFlagged: rec?.isFlagged ?? false,
            flagReason: rec?.flagReason ?? null,
            gpsAccuracy: rec?.gpsAccuracy ?? null,
        };
    });

    const presentCount = roster.filter((r) => r.status === AttendanceStatus.PRESENT).length;
    const lateCount = roster.filter((r) => r.status === AttendanceStatus.LATE).length;
    const absentCount = roster.filter((r) => r.status === AttendanceStatus.ABSENT).length;
    const flaggedCount = roster.filter((r) => r.isFlagged).length;

    const recentScans = roster
        .filter(
            (r) =>
                (r.markedVia === AttendanceMethod.QR ||
                    r.markedVia === AttendanceMethod.WIRELESS_CODE) &&
                r.scannedAt
        )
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
            shift: session.shift,
            isExtraClass: session.isExtraClass,
            periodCount: session.periodCount,
            isProxy:
                session.conductedByTeacherId !== null &&
                session.conductedByTeacherId !== session.teacherId,
            conductedByTeacherName: session.conductedByTeacher?.user.name ?? null,
            overrideRoom: session.overrideRoom,
            startedAt: session.startedAt,
            endedAt: session.endedAt,
            teacherGpsActive:
                session.teacherLatitude !== null && session.teacherLongitude !== null,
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
            flaggedCount,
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

    if (!session || !isSessionConductor(session, teacher.id)) {
        throw new AppError(httpCode.NOT_FOUND, "Attendance session not found");
    }

    if (
        session.status === AttendanceSessionStatus.ENDED &&
        status === AttendanceSessionStatus.ENDED
    ) {
        return {
            id: session.id,
            status: session.status,
            pausedAt: session.pausedAt,
            endedAt: session.endedAt,
        };
    }

    if (
        session.status === AttendanceSessionStatus.ENDED ||
        session.status === AttendanceSessionStatus.CANCELLED
    ) {
        throw new AppError(
            httpCode.BAD_REQUEST,
            "Session has already ended or been cancelled. Start a new session instead."
        );
    }

    const isTerminalStatus =
        status === AttendanceSessionStatus.ENDED ||
        status === AttendanceSessionStatus.CANCELLED;

    const updated = await prisma.attendanceSession.update({
        where: { id: sessionId },
        data: {
            status,
            pausedAt: status === AttendanceSessionStatus.PAUSED ? new Date() : null,
            endedAt: isTerminalStatus ? new Date() : null,
        },
    });

    if (status === AttendanceSessionStatus.CANCELLED) {
        await recordAuditLog({
            actorId: userId,
            actorRole: Role.TEACHER,
            action: SystemAuditAction.ATTENDANCE_SESSION_CANCELLED,
            entityType: "AttendanceSession",
            entityId: sessionId,
            summary: `Cancelled attendance session (${updated.date})`,
            metadata: { date: updated.date, shift: updated.shift },
        });
    }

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

    if (!session || !isSessionConductor(session, teacher.id)) {
        throw new AppError(httpCode.NOT_FOUND, "Attendance session not found");
    }

    const student = await prisma.student.findUnique({
        where: { id: payload.studentId },
        select: { id: true, departmentId: true, semesterId: true, shift: true },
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

    const sessionShift = normalizeShiftValue(session.shift);
    if (sessionShift && student.shift !== sessionShift) {
        throw new AppError(
            httpCode.FORBIDDEN,
            `Student belongs to ${student.shift} shift and cannot be marked in a ${sessionShift} shift session`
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
            shift: student.shift,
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
            shift: student.shift,
            status: payload.status,
            remarks: payload.remarks ?? null,
            sessionId: session.id,
            markedVia: AttendanceMethod.MANUAL,
        },
    });

    await recordAuditLog({
        actorId: userId,
        actorRole: Role.TEACHER,
        action: SystemAuditAction.ATTENDANCE_MANUAL_OVERRIDE,
        entityType: "AttendanceRecord",
        entityId: record.id,
        summary: `Manual attendance override (${payload.status}) for student ${payload.studentId}`,
        metadata: {
            sessionId,
            studentId: payload.studentId,
            status: payload.status,
            remarks: payload.remarks ?? null,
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
        accuracy?: number | undefined;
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
            shift: true,
            departmentId: true,
            semesterId: true,
            boundDeviceHash: true,
        },
    });

    if (!student) {
        throw new AppError(httpCode.NOT_FOUND, "Student profile not found");
    }

    if (isReadOnlyStudentStatus(student.status)) {
        throw new AppError(
            httpCode.FORBIDDEN,
            "Your student account is in read-only mode and cannot submit attendance"
        );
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

    if (isSessionStale(session)) {
        await prisma.attendanceSession.updateMany({
            where: {
                id: session.id,
                status: {
                    in: [
                        AttendanceSessionStatus.ACTIVE,
                        AttendanceSessionStatus.PAUSED,
                    ],
                },
            },
            data: {
                status: AttendanceSessionStatus.ENDED,
                endedAt: new Date(),
            },
        });
        session.status = AttendanceSessionStatus.ENDED;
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

    // 3. Enrollment & shift guard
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

    const qrSessionShift = normalizeShiftValue(session.shift);
    if (qrSessionShift && student.shift !== qrSessionShift) {
        await logAudit({
            sessionId: session.id,
            studentId: student.id,
            userId,
            deviceHash: payload.deviceHash,
            reason: AttendanceAuditReason.NOT_ENROLLED,
            metadata: {
                reason: "SHIFT_MISMATCH",
                studentShift: student.shift,
                sessionShift: qrSessionShift,
            },
            ipAddress,
        });
        throw new AppError(
            httpCode.FORBIDDEN,
            `This session is for ${qrSessionShift} shift students only`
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

    // 6. Strict 1 Account <-> 1 Primary Device binding check (across all semesters/departments)
    const config = await getOrCreateConfig();
    if (config.strictDeviceBinding) {
        if (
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

        const otherStudentOnDevice = await prisma.student.findFirst({
            where: {
                boundDeviceHash: payload.deviceHash,
                id: { not: student.id },
            },
            select: { id: true },
        });

        if (otherStudentOnDevice) {
            await logAudit({
                sessionId: session.id,
                studentId: student.id,
                userId,
                deviceHash: payload.deviceHash,
                reason: AttendanceAuditReason.DEVICE_COLLISION,
                metadata: { boundOwnerStudentId: otherStudentOnDevice.id },
                ipAddress,
            });
            throw new AppError(
                httpCode.FORBIDDEN,
                "This device is already bound to another student account. One device cannot mark attendance for multiple students."
            );
        }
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

        const centerLat =
            session.teacherLatitude !== null
                ? session.teacherLatitude
                : config.campusLatitude;
        const centerLng =
            session.teacherLongitude !== null
                ? session.teacherLongitude
                : config.campusLongitude;

        const distanceMeters = haversineDistanceMeters(
            payload.latitude,
            payload.longitude,
            centerLat,
            centerLng
        );

        const teacherAcc =
            session.teacherLatitude !== null &&
            typeof session.teacherGpsAccuracy === "number"
                ? Math.min(Math.max(0, session.teacherGpsAccuracy), 250)
                : 0;
        const studentAcc =
            typeof payload.accuracy === "number"
                ? Math.min(Math.max(0, payload.accuracy), 150)
                : 0;
        const effectiveRadiusMeters =
            config.geofenceRadiusMeters + Math.round(teacherAcc + studentAcc);

        if (distanceMeters > effectiveRadiusMeters) {
            await logAudit({
                sessionId: session.id,
                studentId: student.id,
                userId,
                deviceHash: payload.deviceHash,
                reason: AttendanceAuditReason.OUT_OF_RANGE,
                metadata: {
                    distanceMeters,
                    allowedMeters: effectiveRadiusMeters,
                    baseRadiusMeters: config.geofenceRadiusMeters,
                    teacherAccuracy: session.teacherGpsAccuracy ?? null,
                    studentAccuracy: payload.accuracy ?? null,
                },
                ipAddress,
            });
            throw new AppError(
                httpCode.FORBIDDEN,
                `You are ${distanceMeters}m away from classroom (allowed: ${effectiveRadiusMeters}m)`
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
                shift: student.shift,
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
                shift: student.shift,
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

const getStudentActiveSessions = async (userId: string) => {
    const student = await prisma.student.findUnique({
        where: { userId },
        select: {
            id: true,
            shift: true,
            departmentId: true,
            semesterId: true,
            semester: { select: { number: true } },
        },
    });

    if (!student) {
        throw new AppError(httpCode.NOT_FOUND, "Student profile not found");
    }

    // 8th-semester students are on Industrial Attachment; skip mandatory classroom attendance
    if (student.semester.number === 8) {
        return [];
    }

    const today = getDhakaDateString();
    await expireStaleSessions({
        date: today,
        shift: student.shift,
        subjectAssignment: {
            departmentId: student.departmentId,
            semesterId: student.semesterId,
        },
    });

    const sessions = await prisma.attendanceSession.findMany({
        where: {
            status: AttendanceSessionStatus.ACTIVE,
            date: today,
            shift: student.shift,
            subjectAssignment: {
                departmentId: student.departmentId,
                semesterId: student.semesterId,
            },
        },
        include: {
            subjectAssignment: {
                include: {
                    subject: { select: { id: true, code: true, name: true } },
                },
            },
            teacher: {
                include: {
                    user: { select: { name: true } },
                },
            },
        },
        orderBy: { startedAt: "desc" },
    });

    if (sessions.length === 0) return [];

    const existingRecords = await prisma.attendanceRecord.findMany({
        where: {
            studentId: student.id,
            date: today,
            subjectAssignmentId: {
                in: sessions.map((s) => s.subjectAssignmentId),
            },
        },
        select: {
            subjectAssignmentId: true,
            status: true,
            scannedAt: true,
            updatedAt: true,
        },
    });

    const recordMap = new Map(
        existingRecords.map((r) => [r.subjectAssignmentId, r])
    );

    return sessions.map((s) => {
        const rec = recordMap.get(s.subjectAssignmentId);
        const alreadyMarked =
            rec?.status === AttendanceStatus.PRESENT ||
            rec?.status === AttendanceStatus.LATE;
        return {
            sessionId: s.id,
            subjectAssignmentId: s.subjectAssignmentId,
            subjectName: s.subjectAssignment.subject.name,
            subjectCode: s.subjectAssignment.subject.code,
            teacherName: s.teacher.user.name,
            startedAt: s.startedAt,
            geofenceRequired: s.geofenceRequired,
            alreadyMarked,
            markedStatus: rec?.status ?? null,
            markedAt: rec ? rec.scannedAt ?? rec.updatedAt : null,
        };
    });
};

const submitWirelessAttendance = async (
    userId: string,
    payload: {
        sessionId: string;
        code: string;
        deviceHash: string;
        latitude?: number | undefined;
        longitude?: number | undefined;
        accuracy?: number | undefined;
    },
    ipAddress?: string | undefined
) => {
    const student = await prisma.student.findUnique({
        where: { userId },
        select: {
            id: true,
            name: true,
            roll: true,
            status: true,
            shift: true,
            departmentId: true,
            semesterId: true,
            boundDeviceHash: true,
        },
    });

    if (!student) {
        throw new AppError(httpCode.NOT_FOUND, "Student profile not found");
    }

    if (isReadOnlyStudentStatus(student.status)) {
        throw new AppError(
            httpCode.FORBIDDEN,
            "Your student account is in read-only mode and cannot submit attendance"
        );
    }

    const session = await prisma.attendanceSession.findUnique({
        where: { id: payload.sessionId },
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

    if (isSessionStale(session)) {
        await prisma.attendanceSession.updateMany({
            where: {
                id: session.id,
                status: {
                    in: [
                        AttendanceSessionStatus.ACTIVE,
                        AttendanceSessionStatus.PAUSED,
                    ],
                },
            },
            data: {
                status: AttendanceSessionStatus.ENDED,
                endedAt: new Date(),
            },
        });
        session.status = AttendanceSessionStatus.ENDED;
    }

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

    // 1. Verify 4-digit rotating code with strict 3-5s grace window on server UTC
    const codeCheck = verifyLive4DigitCode(
        session.id,
        payload.code,
        session.sessionSecret,
        session.rotationSeconds,
        session.graceSeconds,
        Date.now()
    );

    if (!codeCheck.valid) {
        await logAudit({
            sessionId: session.id,
            studentId: student.id,
            userId,
            deviceHash: payload.deviceHash,
            reason: AttendanceAuditReason.EXPIRED_TOKEN,
            ipAddress,
        });
        throw new AppError(
            httpCode.BAD_REQUEST,
            "Code just refreshed — enter the new code"
        );
    }

    // 2. Enrollment & shift check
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

    const wirelessSessionShift = normalizeShiftValue(session.shift);
    if (wirelessSessionShift && student.shift !== wirelessSessionShift) {
        await logAudit({
            sessionId: session.id,
            studentId: student.id,
            userId,
            deviceHash: payload.deviceHash,
            reason: AttendanceAuditReason.NOT_ENROLLED,
            metadata: {
                reason: "SHIFT_MISMATCH",
                studentShift: student.shift,
                sessionShift: wirelessSessionShift,
            },
            ipAddress,
        });
        throw new AppError(
            httpCode.FORBIDDEN,
            `This session is for ${wirelessSessionShift} shift students only`
        );
    }

    // 3. Idempotency check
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
            message: "Already marked Present",
        };
    }

    // 4. 1 Device = 1 Student per Session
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
            "This device was already used by another student in this class"
        );
    }

    // 5. Strict 1 Account <-> 1 Primary Device (across all semesters/departments)
    const config = await getOrCreateConfig();
    if (config.strictDeviceBinding) {
        if (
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
                "Account is locked to another device. Ask your teacher or admin to reset your device."
            );
        }

        const otherStudentOnDevice = await prisma.student.findFirst({
            where: {
                boundDeviceHash: payload.deviceHash,
                id: { not: student.id },
            },
            select: { id: true },
        });

        if (otherStudentOnDevice) {
            await logAudit({
                sessionId: session.id,
                studentId: student.id,
                userId,
                deviceHash: payload.deviceHash,
                reason: AttendanceAuditReason.DEVICE_COLLISION,
                metadata: { boundOwnerStudentId: otherStudentOnDevice.id },
                ipAddress,
            });
            throw new AppError(
                httpCode.FORBIDDEN,
                "This device is already bound to another student account. One device cannot mark attendance for multiple students."
            );
        }
    }

    // 6. Teacher-Centered GPS Geofencing
    if (session.geofenceRequired || config.geofenceEnabled) {
        if (
            typeof payload.latitude !== "number" ||
            typeof payload.longitude !== "number"
        ) {
            throw new AppError(
                httpCode.BAD_REQUEST,
                "Location permission is required to mark attendance in this class"
            );
        }

        const centerLat =
            session.teacherLatitude !== null
                ? session.teacherLatitude
                : config.campusLatitude;
        const centerLng =
            session.teacherLongitude !== null
                ? session.teacherLongitude
                : config.campusLongitude;

        const distanceMeters = haversineDistanceMeters(
            payload.latitude,
            payload.longitude,
            centerLat,
            centerLng
        );

        const teacherAcc =
            session.teacherLatitude !== null &&
            typeof session.teacherGpsAccuracy === "number"
                ? Math.min(Math.max(0, session.teacherGpsAccuracy), 250)
                : 0;
        const studentAcc =
            typeof payload.accuracy === "number"
                ? Math.min(Math.max(0, payload.accuracy), 150)
                : 0;
        const effectiveRadiusMeters =
            config.geofenceRadiusMeters + Math.round(teacherAcc + studentAcc);

        if (distanceMeters > effectiveRadiusMeters) {
            await logAudit({
                sessionId: session.id,
                studentId: student.id,
                userId,
                deviceHash: payload.deviceHash,
                reason: AttendanceAuditReason.OUT_OF_RANGE,
                metadata: {
                    distanceMeters,
                    allowedMeters: effectiveRadiusMeters,
                    baseRadiusMeters: config.geofenceRadiusMeters,
                    teacherAccuracy: session.teacherGpsAccuracy ?? null,
                    accuracy: payload.accuracy ?? null,
                },
                ipAddress,
            });
            throw new AppError(
                httpCode.FORBIDDEN,
                `You appear to be outside the ${effectiveRadiusMeters}m classroom range (${distanceMeters}m away)`
            );
        }
    }

    // 7. Soft anomaly flags (never hard-block by IP)
    const flagReasons: string[] = [];
    if (typeof payload.accuracy === "number" && payload.accuracy > 150) {
        flagReasons.push(`Weak GPS accuracy (${Math.round(payload.accuracy)}m)`);
        await logAudit({
            sessionId: session.id,
            studentId: student.id,
            userId,
            deviceHash: payload.deviceHash,
            reason: AttendanceAuditReason.LOW_GPS_ACCURACY,
            metadata: { accuracy: payload.accuracy },
            ipAddress,
        });
    }

    const now = new Date();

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
                shift: student.shift,
                sessionId: session.id,
                markedVia: AttendanceMethod.WIRELESS_CODE,
                deviceHash: payload.deviceHash,
                scannedAt: now,
                latitude: payload.latitude ?? null,
                longitude: payload.longitude ?? null,
                gpsAccuracy: payload.accuracy ?? null,
                ipAddress: ipAddress ?? null,
                isFlagged: flagReasons.length > 0,
                flagReason: flagReasons.length > 0 ? flagReasons.join("; ") : null,
                teacherId: session.teacherId,
                academicSessionId: session.academicSessionId,
            },
            create: {
                studentId: student.id,
                subjectAssignmentId: session.subjectAssignmentId,
                teacherId: session.teacherId,
                academicSessionId: session.academicSessionId,
                date: session.date,
                shift: student.shift,
                status: AttendanceStatus.PRESENT,
                sessionId: session.id,
                markedVia: AttendanceMethod.WIRELESS_CODE,
                deviceHash: payload.deviceHash,
                scannedAt: now,
                latitude: payload.latitude ?? null,
                longitude: payload.longitude ?? null,
                gpsAccuracy: payload.accuracy ?? null,
                ipAddress: ipAddress ?? null,
                isFlagged: flagReasons.length > 0,
                flagReason: flagReasons.length > 0 ? flagReasons.join("; ") : null,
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

const resetStudentDevice = async (
    studentId: string,
    actorUserId?: string | undefined,
    actorRole?: Role | undefined
) => {
    const student = await prisma.student.findUnique({
        where: { id: studentId },
        select: {
            id: true,
            name: true,
            departmentId: true,
            semesterId: true,
            shift: true,
        },
    });

    if (!student) {
        throw new AppError(httpCode.NOT_FOUND, "Student not found");
    }

    if (actorRole === Role.DEPARTMENT_HEAD || actorRole === Role.CHIEF_INSTRUCTOR) {
        if (!actorUserId) {
            throw new AppError(httpCode.UNAUTHORIZED, "Unauthorized");
        }
        const scope = await getLeadershipScope(actorUserId, actorRole);
        if (!scope.unbounded) {
            if (
                student.departmentId !== scope.departmentId ||
                !scope.allowedShifts.includes(student.shift)
            ) {
                throw new AppError(
                    httpCode.FORBIDDEN,
                    "You can only reset devices for students in your assigned department and shift"
                );
            }
        }
    }

    if (actorRole === Role.TEACHER) {
        if (!actorUserId) {
            throw new AppError(httpCode.UNAUTHORIZED, "Unauthorized");
        }
        const teacher = await resolveTeacher(actorUserId);
        const assignedClass = await prisma.teachingAssignment.findFirst({
            where: {
                teacherId: teacher.id,
                isActive: true,
                subjectAssignment: {
                    departmentId: student.departmentId,
                    semesterId: student.semesterId,
                    isActive: true,
                },
            },
            select: { id: true },
        });
        if (!assignedClass) {
            throw new AppError(
                httpCode.FORBIDDEN,
                "Teachers can only reset devices for students in their assigned classes"
            );
        }
    }

    await prisma.$transaction([
        prisma.student.update({
            where: { id: studentId },
            data: {
                boundDeviceHash: null,
                deviceBoundAt: null,
            },
        }),
        prisma.attendanceAuditLog.create({
            data: {
                studentId: student.id,
                userId: actorUserId ?? null,
                reason: AttendanceAuditReason.DEVICE_RESET,
                ...(actorRole ? { metadata: { actorRole } } : {}),
            },
        }),
    ]);

    await recordAuditLog({
        actorId: actorUserId ?? null,
        actorRole: actorRole ?? Role.ADMIN,
        action: SystemAuditAction.DEVICE_RESET,
        entityType: "Student",
        entityId: student.id,
        summary: `Reset bound attendance device for ${student.name}`,
    });

    return { studentId: student.id, name: student.name };
};

const getConfig = async () => getOrCreateConfig();

const updateConfig = async (
    payload: {
        campusLatitude?: number | undefined;
        campusLongitude?: number | undefined;
        geofenceRadiusMeters?: number | undefined;
        geofenceEnabled?: boolean | undefined;
        strictDeviceBinding?: boolean | undefined;
        qrRotationSeconds?: number | undefined;
        graceWindowSeconds?: number | undefined;
    },
    actor?: { id: string; role: string }
) => {
    const cleanData: Record<string, number | boolean> = {};
    if (payload.campusLatitude !== undefined) cleanData.campusLatitude = payload.campusLatitude;
    if (payload.campusLongitude !== undefined) cleanData.campusLongitude = payload.campusLongitude;
    if (payload.geofenceRadiusMeters !== undefined) cleanData.geofenceRadiusMeters = payload.geofenceRadiusMeters;
    if (payload.geofenceEnabled !== undefined) cleanData.geofenceEnabled = payload.geofenceEnabled;
    if (payload.strictDeviceBinding !== undefined) cleanData.strictDeviceBinding = payload.strictDeviceBinding;
    if (payload.qrRotationSeconds !== undefined) cleanData.qrRotationSeconds = payload.qrRotationSeconds;
    if (payload.graceWindowSeconds !== undefined) cleanData.graceWindowSeconds = payload.graceWindowSeconds;

    const updated = await prisma.attendanceConfig.upsert({
        where: { id: "default" },
        update: cleanData,
        create: {
            id: "default",
            ...cleanData,
        },
    });

    await recordAuditLog({
        actorId: actor?.id ?? null,
        actorRole: actor?.role ?? Role.ADMIN,
        action: SystemAuditAction.ATTENDANCE_CONFIG_UPDATED,
        entityType: "AttendanceConfig",
        entityId: "default",
        summary: "Updated campus attendance & geofence configuration",
        metadata: cleanData,
    });

    return updated;
};

export const attendanceService = {
    startOrResumeSession,
    getQrToken,
    getSessionLiveFeed,
    updateSessionStatus,
    manualOverride,
    verifyScan,
    getStudentActiveSessions,
    submitWirelessAttendance,
    resetStudentDevice,
    getConfig,
    updateConfig,
};
