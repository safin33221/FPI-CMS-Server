import { Prisma, Role, Shift, SystemAuditAction, Weekday } from "@prisma/client";
import { prisma } from "../../../lib/prisma.js";
import AppError from "../../error/AppError.js";
import { recordAuditLog } from "../../utils/auditLog.js";
import { getLeadershipScope } from "../../utils/departmentScope.js";
import httpCode from "../../utils/httpStatus.js";
import {
    assertTeacherShiftAccess,
    filterRoutinesByStudentShift,
    inferShiftFromStartTime,
    resolveTeacherQueryShiftFilter,
} from "../../utils/timeAndShift.js";

type RoutinePayload = {
    subjectAssignmentId?: string;
    teacherId?: string;
    roomId?: string;
    academicSessionId?: string;
    day?: Weekday;
    shift?: Shift;
    startTime?: string;
    endTime?: string;
};

const routineInclude = {
    subjectAssignment: {
        include: {
            subject: true,
            semester: true,
            department: true,
        },
    },
    teacher: {
        include: {
            user: {
                select: {
                    id: true,
                    name: true,
                    email: true,
                    phone: true,
                    profileImage: true,
                },
            },
        },
    },
    room: true,
    academicSession: true,
};

const isTime = (value: string | undefined): value is string =>
    Boolean(value && /^([01]\d|2[0-3]):[0-5]\d$/.test(value));

type ValidRoutinePayload = Required<Omit<RoutinePayload, "academicSessionId">> &
    Pick<RoutinePayload, "academicSessionId">;

const verifyPayload = (payload: RoutinePayload): ValidRoutinePayload => {
    if (
        !payload.subjectAssignmentId ||
        !payload.teacherId ||
        !payload.roomId ||
        !payload.day ||
        (payload.shift !== Shift.MORNING && payload.shift !== Shift.DAY) ||
        !isTime(payload.startTime) ||
        !isTime(payload.endTime)
    ) {
        throw new AppError(
            httpCode.BAD_REQUEST,
            "Subject, teacher, room, day, shift (MORNING or DAY), start time and end time are required"
        );
    }
    if (payload.startTime >= payload.endTime) {
        throw new AppError(
            httpCode.BAD_REQUEST,
            "End time must be later than start time"
        );
    }
    const inferredShift = inferShiftFromStartTime(payload.startTime);
    if (inferredShift && inferredShift !== payload.shift) {
        throw new AppError(
            httpCode.BAD_REQUEST,
            payload.shift === Shift.MORNING
                ? `Shift mismatch: MORNING shift classes must start before 13:15 (got ${payload.startTime})`
                : `Shift mismatch: DAY shift classes must start at or after 13:15 (got ${payload.startTime})`
        );
    }
    return payload as ValidRoutinePayload;
};

const getDepartmentId = async (userId: string) => {
    const teacher = await prisma.teacher.findUnique({
        where: { userId },
        select: { departmentId: true },
    });
    if (!teacher) {
        throw new AppError(
            httpCode.FORBIDDEN,
            "Department head profile not found"
        );
    }
    return teacher.departmentId;
};

const assertNoConflict = async (
    payload: Required<RoutinePayload>,
    cohort: { departmentId: string; semesterId: string }
) => {
    const candidates = await prisma.classRoutine.findMany({
        where: {
            academicSessionId: payload.academicSessionId,
            day: payload.day,
            isActive: true,
            OR: [
                { teacherId: payload.teacherId },
                { roomId: payload.roomId },
                {
                    shift: payload.shift,
                    subjectAssignment: {
                        departmentId: cohort.departmentId,
                        semesterId: cohort.semesterId,
                    },
                },
            ],
        },
        include: {
            room: true,
            teacher: { include: { user: true } },
            subjectAssignment: {
                include: {
                    subject: true,
                    department: true,
                    semester: true,
                },
            },
        },
    });

    const conflict = candidates.find(
        (routine) =>
            payload.startTime < routine.endTime &&
            payload.endTime > routine.startTime
    );

    if (!conflict) return;

    if (conflict.teacherId === payload.teacherId) {
        throw new AppError(
            httpCode.CONFLICT,
            `Teacher conflict: Teacher ${conflict.teacher.user.name} already has a class scheduled in Room ${conflict.room.roomCode} for ${conflict.subjectAssignment.subject.name} (${conflict.startTime} - ${conflict.endTime})`
        );
    }

    if (conflict.roomId === payload.roomId) {
        throw new AppError(
            httpCode.CONFLICT,
            `Room conflict: Room ${conflict.room.roomCode} is already occupied by ${conflict.subjectAssignment.subject.name} (${conflict.subjectAssignment.department.name}, Semester ${conflict.subjectAssignment.semester.number}) from ${conflict.startTime} to ${conflict.endTime}`
        );
    }

    throw new AppError(
        httpCode.CONFLICT,
        `Class conflict: ${conflict.subjectAssignment.department.name} Semester ${conflict.subjectAssignment.semester.number} (${conflict.shift} shift) already has ${conflict.subjectAssignment.subject.name} scheduled on ${conflict.day} from ${conflict.startTime} to ${conflict.endTime}`
    );
};

const createRoutine = async (
    rawPayload: RoutinePayload,
    user: { id: string; role: string }
) => {
    const validatedPayload = verifyPayload(rawPayload);
    let session = await prisma.academicSession.findFirst({
        where: validatedPayload.academicSessionId
            ? { id: validatedPayload.academicSessionId, isActive: true }
            : { isCurrent: true, isActive: true },
    });

    if (!session) {
        // Fallback to any active academic session
        session = await prisma.academicSession.findFirst({
            where: { isActive: true },
            orderBy: { startDate: "desc" },
        });
    }

    if (!session) {
        // Auto-provision current academic session if not initialized yet
        const currentYear = new Date().getFullYear();
        session = await prisma.academicSession.create({
            data: {
                name: `${currentYear}-${currentYear + 1}`,
                startDate: new Date(`${currentYear}-01-01`),
                endDate: new Date(`${currentYear}-12-31`),
                isCurrent: true,
                isActive: true,
            },
        });
    }

    const payload: Required<RoutinePayload> = {
        ...validatedPayload,
        academicSessionId: session.id,
    };

    let departmentId: string | undefined;
    let allowedShifts: string[] | null = null;
    if (user.role === Role.DEPARTMENT_HEAD || user.role === Role.CHIEF_INSTRUCTOR) {
        const scope = await getLeadershipScope(user.id, user.role);
        if (!scope.unbounded) {
            departmentId = scope.departmentId;
            allowedShifts = scope.allowedShifts;
        }
    }

    const [assignment, teacher, room] = await Promise.all([
        prisma.subjectAssignment.findFirst({
            where: {
                id: payload.subjectAssignmentId,
                ...(departmentId ? { departmentId } : {}),
            },
        }),
        prisma.teacher.findFirst({
            where: {
                id: payload.teacherId,
                ...(departmentId ? { departmentId } : {}),
            },
        }),
        prisma.room.findFirst({
            where: { id: payload.roomId, isActive: true },
        }),
    ]);

    if (!assignment || !teacher || !room) {
        throw new AppError(
            httpCode.BAD_REQUEST,
            "Invalid subject assignment, teacher, or room"
        );
    }

    assertTeacherShiftAccess(teacher.shift, payload.shift, "be assigned to a routine in another shift");

    if (
        allowedShifts &&
        allowedShifts.length === 1 &&
        !allowedShifts.includes(payload.shift)
    ) {
        throw new AppError(
            httpCode.FORBIDDEN,
            "Cannot create routine for another shift"
        );
    }

    // Auto-assign teacher to this subject+shift if not already assigned (seamless workflow)
    await prisma.teachingAssignment.upsert({
        where: {
            teacherId_subjectAssignmentId_shift: {
                teacherId: teacher.id,
                subjectAssignmentId: assignment.id,
                shift: payload.shift,
            },
        },
        create: {
            teacherId: teacher.id,
            subjectAssignmentId: assignment.id,
            shift: payload.shift,
            academicSessionId: payload.academicSessionId,
            isActive: true,
        },
        update: {
            isActive: true,
            academicSessionId: payload.academicSessionId,
        },
    });

    await assertNoConflict(payload, {
        departmentId: assignment.departmentId,
        semesterId: assignment.semesterId,
    });
    const created = await prisma.classRoutine.create({
        data: payload,
        include: routineInclude,
    });

    await recordAuditLog({
        actorId: user.id,
        actorRole: user.role,
        action: SystemAuditAction.ROUTINE_CHANGED,
        entityType: "ClassRoutine",
        entityId: created.id,
        summary: `Created class routine (${created.day} ${created.startTime}-${created.endTime})`,
        metadata: {
            subjectAssignmentId: created.subjectAssignmentId,
            teacherId: created.teacherId,
            roomId: created.roomId,
        },
    });

    return created;
};

const getRoutines = async (
    user: { id: string; role: string },
    filter: {
        semesterId?: string | undefined;
        departmentId?: string | undefined;
        day?: Weekday | undefined;
        shift?: Shift | undefined;
        mine?: boolean | undefined;
    }
) => {
    const whereClause: Prisma.ClassRoutineWhereInput = { isActive: true };

    const currentSession = await prisma.academicSession.findFirst({
        where: { isCurrent: true, isActive: true },
        select: { id: true },
    });
    if (currentSession) {
        whereClause.academicSessionId = currentSession.id;
    }

    if (filter.day) {
        whereClause.day = filter.day;
    }

    let studentShift: Shift | null = null;

    const isTeachingLeader =
        user.role === Role.DEPARTMENT_HEAD ||
        user.role === Role.CHIEF_INSTRUCTOR;

    if (user.role === Role.TEACHER || (filter.mine && isTeachingLeader)) {
        const teacher = await prisma.teacher.findUnique({
            where: { userId: user.id },
        });
        if (!teacher) {
            throw new AppError(httpCode.NOT_FOUND, "Teacher profile not found");
        }
        whereClause.teacherId = teacher.id;
        const shiftFilter = resolveTeacherQueryShiftFilter(teacher.shift, filter.shift);
        if (shiftFilter.shift) {
            whereClause.shift = shiftFilter.shift;
        }
    } else if (user.role === Role.STUDENT) {
        const student = await prisma.student.findUnique({
            where: { userId: user.id },
            include: { semester: { select: { number: true } } },
        });
        if (!student) {
            throw new AppError(httpCode.NOT_FOUND, "Student profile not found");
        }
        if (student.semester.number === 8) {
            return [];
        }
        studentShift = student.shift;
        whereClause.shift = student.shift;
        whereClause.subjectAssignment = {
            departmentId: student.departmentId,
            semesterId: student.semesterId,
        };
    } else if (user.role === Role.DEPARTMENT_HEAD || user.role === Role.CHIEF_INSTRUCTOR) {
        const scope = await getLeadershipScope(user.id, user.role);
        if (!scope.unbounded) {
            whereClause.subjectAssignment = {
                departmentId: scope.departmentId,
                ...(filter.semesterId ? { semesterId: filter.semesterId } : {}),
            };
            const allowedShift = scope.allowedShifts[0];
            if (scope.allowedShifts.length === 1 && allowedShift) {
                whereClause.shift = allowedShift;
            } else if (filter.shift) {
                whereClause.shift = filter.shift;
            }
        } else if (filter.shift) {
            whereClause.shift = filter.shift;
        }
    } else {
        // ADMIN or PRINCIPAL
        if (filter.shift) {
            whereClause.shift = filter.shift;
        }
        if (filter.departmentId || filter.semesterId) {
            whereClause.subjectAssignment = {
                ...(filter.departmentId ? { departmentId: filter.departmentId } : {}),
                ...(filter.semesterId ? { semesterId: filter.semesterId } : {}),
            };
        }
    }

    const routines = await prisma.classRoutine.findMany({
        where: whereClause,
        include: routineInclude,
        orderBy: [{ day: "asc" }, { startTime: "asc" }],
    });

    if (studentShift) {
        return filterRoutinesByStudentShift(routines, studentShift);
    }

    return routines;
};

const deleteRoutine = async (
    id: string,
    user: { id: string; role: string }
) => {
    let departmentId: string | undefined;
    let allowedShifts: string[] | null = null;
    if (user.role === Role.DEPARTMENT_HEAD || user.role === Role.CHIEF_INSTRUCTOR) {
        const scope = await getLeadershipScope(user.id, user.role);
        if (!scope.unbounded) {
            departmentId = scope.departmentId;
            allowedShifts = scope.allowedShifts;
        }
    }

    const routine = await prisma.classRoutine.findFirst({
        where: {
            id,
            ...(departmentId ? { subjectAssignment: { departmentId } } : {}),
        },
        select: {
            id: true,
            day: true,
            shift: true,
            startTime: true,
            endTime: true,
        },
    });

    if (!routine) {
        throw new AppError(httpCode.NOT_FOUND, "Routine not found");
    }

    if (
        allowedShifts &&
        allowedShifts.length === 1 &&
        !allowedShifts.includes(routine.shift)
    ) {
        throw new AppError(
            httpCode.FORBIDDEN,
            "Cannot delete routine from another shift"
        );
    }

    await prisma.classRoutine.delete({ where: { id } });

    await recordAuditLog({
        actorId: user.id,
        actorRole: user.role,
        action: SystemAuditAction.ROUTINE_CHANGED,
        entityType: "ClassRoutine",
        entityId: id,
        summary: `Deleted class routine (${routine.day} ${routine.startTime}-${routine.endTime})`,
    });
};

export const routineService = { createRoutine, getRoutines, deleteRoutine };
