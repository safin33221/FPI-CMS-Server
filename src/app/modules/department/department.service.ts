import { Role, SystemAuditAction } from "@prisma/client";
import { prisma } from "../../../lib/prisma.js";
import AppError from "../../error/AppError.js";
import { recordAuditLog } from "../../utils/auditLog.js";
import httpCode from "../../utils/httpStatus.js";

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

const getAllDepartment = async () => {
    const departments =
        await prisma.department.findMany({
            include: {
                head: {
                    include: {
                        user: {
                            select: {
                                id: true,
                                name: true,
                                email: true,
                            },
                        },
                    },
                },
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
                head: {
                    include: {
                        user: true,
                    },
                },
                teachers: true,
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

export const departmentService = {
    createDepartment,
    getAllDepartment,
    getSingleDepartment,
    updateDepartment,
    deleteDepartment,
};