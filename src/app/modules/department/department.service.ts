import { Role, Shift, SystemAuditAction, TeacherShift } from "@prisma/client";
import { prisma } from "../../../lib/prisma.js";
import AppError from "../../error/AppError.js";
import { recordAuditLog } from "../../utils/auditLog.js";
import httpCode from "../../utils/httpStatus.js";
import { updateDepartmentLeadershipSchema } from "./department.validation.js";

const createDepartment = async (
    payload: {
        name: string;
        code: string;
        headId?: string;
    },
    actor?: { id: string; role: string }
) => {

    const existingDepartment =
        await prisma.department.findFirst({
            where: {
                OR: [
                    {
                        name: payload.name,
                    },
                    {
                        code: payload.code,
                    },
                ],
            },
        });

    if (existingDepartment) {
        throw new AppError(
            httpCode.CONFLICT,
            "Department already exists"
        );
    }

    if (payload.headId) {
        const teacher =
            await prisma.teacher.findUnique({
                where: {
                    id: payload.headId,
                },
            });

        if (!teacher) {
            throw new AppError(
                httpCode.NOT_FOUND,
                "Department head not found"
            );
        }
    }

    const departmentData: {
        name: string;
        code: string;
        headId?: string;
    } = {
        name: payload.name,
        code: payload.code,
    };

    if (payload.headId) {
        departmentData.headId = payload.headId;
    }

    const department =
        await prisma.department.create({
            data: departmentData,
            include: {
                head: {
                    include: {
                        user: {
                            select: {
                                id: true,
                                name: true,
                                email: true,
                                role: true,
                            },
                        },
                    },
                },
            },
        });

    await recordAuditLog({
        actorId: actor?.id ?? null,
        actorRole: actor?.role ?? Role.ADMIN,
        action: SystemAuditAction.DEPARTMENT_CHANGED,
        entityType: "Department",
        entityId: department.id,
        summary: `Created department ${department.name} (${department.code})`,
        metadata: payload,
    });

    return department;
};

const leadershipInclude = {
    head: {
        include: {
            user: {
                select: {
                    id: true,
                    name: true,
                    email: true,
                    role: true,
                },
            },
        },
    },
    morningCi: {
        include: {
            user: {
                select: {
                    id: true,
                    name: true,
                    email: true,
                    role: true,
                },
            },
        },
    },
    dayCi: {
        include: {
            user: {
                select: {
                    id: true,
                    name: true,
                    email: true,
                    role: true,
                },
            },
        },
    },
};

const getAllDepartment = async () => {
    const departments =
        await prisma.department.findMany({
            include: {
                ...leadershipInclude,
                _count: {
                    select: {
                        students: true,
                        teachers: true,
                    },
                },
            },
            orderBy: {
                name: "asc",
            },
        });

    return departments;
};

const getSingleDepartment = async (
    departmentId: string
) => {
    const department =
        await prisma.department.findUnique({
            where: {
                id: departmentId,
            },
            include: {
                ...leadershipInclude,
                teachers: {
                    include: {
                        user: {
                            select: {
                                id: true,
                                name: true,
                                email: true,
                                role: true,
                            },
                        },
                    },
                },
                students: true,
            },
        });

    if (!department) {
        throw new AppError(
            httpCode.NOT_FOUND,
            "Department not found"
        );
    }

    return department;
};

const updateDepartment = async (
    departmentId: string,
    payload: {
        name?: string;
        code?: string;
        headId?: string;
    },
    actor?: { id: string; role: string }
) => {

    const department =
        await prisma.department.findUnique({
            where: {
                id: departmentId,
            },
        });

    if (!department) {
        throw new AppError(
            httpCode.NOT_FOUND,
            "Department not found"
        );
    }

    if (payload.headId) {
        const teacher =
            await prisma.teacher.findUnique({
                where: {
                    id: payload.headId,
                },
            });

        if (!teacher) {
            throw new AppError(
                httpCode.NOT_FOUND,
                "Department head not found"
            );
        }
    }

    const updatedDepartment =
        await prisma.department.update({
            where: {
                id: departmentId,
            },
            data: payload,
            include: {
                head: {
                    include: {
                        user: true,
                    },
                },
            },
        });

    await recordAuditLog({
        actorId: actor?.id ?? null,
        actorRole: actor?.role ?? Role.ADMIN,
        action: SystemAuditAction.DEPARTMENT_CHANGED,
        entityType: "Department",
        entityId: updatedDepartment.id,
        summary: `Updated department ${updatedDepartment.name} (${updatedDepartment.code})`,
        metadata: payload,
    });

    return updatedDepartment;
};

const deleteDepartment = async (
    departmentId: string,
    actor?: { id: string; role: string }
) => {

    const department =
        await prisma.department.findUnique({
            where: {
                id: departmentId,
            },
            include: {
                _count: {
                    select: {
                        students: true,
                        teachers: true,
                    },
                },
            },
        });

    if (!department) {
        throw new AppError(
            httpCode.NOT_FOUND,
            "Department not found"
        );
    }

    if (
        department._count.students > 0 ||
        department._count.teachers > 0
    ) {
        throw new AppError(
            httpCode.BAD_REQUEST,
            "Cannot delete department with students or teachers"
        );
    }

    await prisma.department.delete({
        where: {
            id: departmentId,
        },
    });

    await recordAuditLog({
        actorId: actor?.id ?? null,
        actorRole: actor?.role ?? Role.ADMIN,
        action: SystemAuditAction.DEPARTMENT_CHANGED,
        entityType: "Department",
        entityId: departmentId,
        summary: `Deleted department ${department.name} (${department.code})`,
    });

    return null;
};

const PROTECTED_LEADERSHIP_ROLES = new Set<Role>([
    Role.ADMIN,
    Role.PRINCIPAL,
    Role.VICE_PRINCIPAL,
]);

const normalizeTeacherId = (val: string | null | undefined): string | null | undefined => {
    if (val === undefined) return undefined;
    if (val === null) return null;
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : null;
};

const updateDepartmentLeadership = async (
    departmentId: string,
    rawPayload: unknown,
    actor?: { id: string; role: string }
) => {
    const parsed = updateDepartmentLeadershipSchema.parse(rawPayload);
    const nextHeadId = normalizeTeacherId(parsed.headId);
    const nextMorningCiId = normalizeTeacherId(parsed.morningCiId);
    const nextDayCiId = normalizeTeacherId(parsed.dayCiId);

    const department = await prisma.department.findUnique({
        where: { id: departmentId },
        select: {
            id: true,
            name: true,
            code: true,
            headId: true,
            morningCiId: true,
            dayCiId: true,
        },
    });

    if (!department) {
        throw new AppError(httpCode.NOT_FOUND, "Department not found");
    }

    const teacherIdsToVerify = [nextHeadId, nextMorningCiId, nextDayCiId].filter(
        (id): id is string => typeof id === "string"
    );

    if (teacherIdsToVerify.length > 0) {
        const foundTeachers = await prisma.teacher.findMany({
            where: { id: { in: teacherIdsToVerify } },
            select: { id: true, headedDepartment: { select: { id: true } } },
        });
        const foundMap = new Map(foundTeachers.map((t) => [t.id, t]));

        if (nextHeadId) {
            const headTeacher = foundMap.get(nextHeadId);
            if (!headTeacher) {
                throw new AppError(httpCode.NOT_FOUND, "Selected Department Head teacher not found");
            }
            if (headTeacher.headedDepartment && headTeacher.headedDepartment.id !== departmentId) {
                throw new AppError(
                    httpCode.CONFLICT,
                    "Selected teacher is already Department Head of another department"
                );
            }
        }
        if (nextMorningCiId && !foundMap.has(nextMorningCiId)) {
            throw new AppError(httpCode.NOT_FOUND, "Selected Morning Shift CI teacher not found");
        }
        if (nextDayCiId && !foundMap.has(nextDayCiId)) {
            throw new AppError(httpCode.NOT_FOUND, "Selected Day Shift CI teacher not found");
        }
    }

    const finalHeadId = nextHeadId === undefined ? department.headId : nextHeadId;
    const finalMorningCiId =
        nextMorningCiId === undefined ? department.morningCiId : nextMorningCiId;
    const finalDayCiId = nextDayCiId === undefined ? department.dayCiId : nextDayCiId;

    if (finalMorningCiId && finalDayCiId && finalMorningCiId === finalDayCiId) {
        throw new AppError(
            httpCode.BAD_REQUEST,
            "The same teacher cannot be assigned as both Morning Shift CI and Day Shift CI"
        );
    }

    const affectedTeacherIds = Array.from(
        new Set(
            [
                department.headId,
                department.morningCiId,
                department.dayCiId,
                finalHeadId,
                finalMorningCiId,
                finalDayCiId,
            ].filter((id): id is string => Boolean(id))
        )
    );

    const roleChanges: Array<{ userId: string; from: Role; to: Role }> = [];

    const updatedDepartment = await prisma.$transaction(
        async (tx) => {
            const updated = await tx.department.update({
                where: { id: departmentId },
                data: {
                    headId: finalHeadId,
                    morningCiId: finalMorningCiId,
                    dayCiId: finalDayCiId,
                },
                include: leadershipInclude,
            });

            if (affectedTeacherIds.length > 0) {
                const teachers = await tx.teacher.findMany({
                    where: { id: { in: affectedTeacherIds } },
                    include: {
                        user: { select: { id: true, role: true } },
                        headedDepartment: { select: { id: true } },
                        morningCiDepartments: { select: { id: true } },
                        dayCiDepartments: { select: { id: true } },
                    },
                });

                const userUpdates: Array<Promise<unknown>> = [];
                const teacherShiftUpdates: Array<Promise<unknown>> = [];

                for (const teacher of teachers) {
                    // Sync primaryShift & ensure teacher.shift includes their CI shift
                    if (teacher.id === finalMorningCiId && teacher.id !== finalHeadId) {
                        const nextShift =
                            teacher.shift === TeacherShift.DAY
                                ? TeacherShift.MORNING
                                : teacher.shift;
                        teacherShiftUpdates.push(
                            tx.teacher.update({
                                where: { id: teacher.id },
                                data: { shift: nextShift, primaryShift: Shift.MORNING },
                            })
                        );
                    } else if (teacher.id === finalDayCiId && teacher.id !== finalHeadId) {
                        const nextShift =
                            teacher.shift === TeacherShift.MORNING
                                ? TeacherShift.DAY
                                : teacher.shift;
                        teacherShiftUpdates.push(
                            tx.teacher.update({
                                where: { id: teacher.id },
                                data: { shift: nextShift, primaryShift: Shift.DAY },
                            })
                        );
                    }

                    if (PROTECTED_LEADERSHIP_ROLES.has(teacher.user.role)) continue;

                    let targetRole: Role | null = null;
                    if (teacher.headedDepartment) {
                        targetRole = Role.DEPARTMENT_HEAD;
                    } else if (
                        teacher.morningCiDepartments.length > 0 ||
                        teacher.dayCiDepartments.length > 0
                    ) {
                        targetRole = Role.CHIEF_INSTRUCTOR;
                    } else if (
                        teacher.user.role === Role.DEPARTMENT_HEAD ||
                        teacher.user.role === Role.CHIEF_INSTRUCTOR
                    ) {
                        targetRole = Role.TEACHER;
                    }

                    if (targetRole && targetRole !== teacher.user.role) {
                        userUpdates.push(
                            tx.user.update({
                                where: { id: teacher.user.id },
                                data: { role: targetRole },
                            })
                        );
                        roleChanges.push({
                            userId: teacher.user.id,
                            from: teacher.user.role,
                            to: targetRole,
                        });
                    }
                }

                if (userUpdates.length > 0 || teacherShiftUpdates.length > 0) {
                    await Promise.all([...userUpdates, ...teacherShiftUpdates]);
                }
            }

            return updated;
        },
        { maxWait: 10000, timeout: 15000 }
    );

    await recordAuditLog({
        actorId: actor?.id ?? null,
        actorRole: actor?.role ?? Role.ADMIN,
        action: SystemAuditAction.DEPARTMENT_CHANGED,
        entityType: "Department",
        entityId: department.id,
        summary: `Updated leadership for ${department.name} (${department.code})`,
        metadata: {
            previous: {
                headId: department.headId,
                morningCiId: department.morningCiId,
                dayCiId: department.dayCiId,
            },
            current: {
                headId: finalHeadId,
                morningCiId: finalMorningCiId,
                dayCiId: finalDayCiId,
            },
            roleChanges,
        },
    });

    return updatedDepartment;
};

export const departmentService = {
    createDepartment,
    getAllDepartment,
    getSingleDepartment,
    updateDepartment,
    updateDepartmentLeadership,
    deleteDepartment,
};