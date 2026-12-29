import { Gender, Prisma, Role, SystemAuditAction } from "@prisma/client";
import { prisma } from "../../../lib/prisma.js";
import AppError from "../../error/AppError.js";
import { recordAuditLog } from "../../utils/auditLog.js";
import httpCode from "../../utils/httpStatus.js";

const SAFE_USER_SELECT = {
    id: true,
    name: true,
    email: true,
    loginId: true,
    role: true,
    isVerified: true,
    isActive: true,
    mustChangePassword: true,
    lastLogin: true,
    profileImage: true,
    gender: true,
    dateOfBirth: true,
    phone: true,
    address: true,
    city: true,
    district: true,
    createdAt: true,
    updatedAt: true,
} satisfies Prisma.UserSelect;

const getAllUser = async (query: { role?: Role; search?: string }) => {
    const where: Prisma.UserWhereInput = {};
    if (query?.role && Object.values(Role).includes(query.role)) {
        where.role = query.role;
    }
    if (query?.search) {
        where.OR = [
            { name: { contains: query.search, mode: "insensitive" } },
            { email: { contains: query.search, mode: "insensitive" } },
            { loginId: { contains: query.search, mode: "insensitive" } },
        ];
    }

    return prisma.user.findMany({
        where,
        select: SAFE_USER_SELECT,
        orderBy: { createdAt: "desc" },
    });
};

const getSingleUser = async (userId: string) => {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: SAFE_USER_SELECT,
    });

    if (!user) {
        throw new AppError(httpCode.NOT_FOUND, "User not found");
    }

    return user;
};

const getMyProfile = async (userId: string) => {
    const user = await prisma.user.findUnique({
        where: {
            id: userId,
        },
        select: {
            ...SAFE_USER_SELECT,

            student: {
                select: {
                    id: true,
                    name: true,
                    roll: true,
                    registrationNo: true,
                    shift: true,
                    session: true,
                    batch: true,
                    phone: true,
                    dob: true,

                    department: {
                        select: {
                            id: true,
                            name: true,
                        },
                    },

                    semester: {
                        select: {
                            id: true,
                            name: true,
                        },
                    },
                },
            },

            teacher: {
                select: {
                    id: true,
                    teacherId: true,
                    designation: true,
                    qualification: true,
                    shift: true,
                    primaryShift: true,
                    joiningDate: true,
                    experienceYears: true,

                    department: {
                        select: {
                            id: true,
                            name: true,
                        },
                    },
                    headedDepartment: {
                        select: {
                            id: true,
                            name: true,
                        },
                    },
                    morningCiDepartments: {
                        select: {
                            id: true,
                            name: true,
                        },
                    },
                    dayCiDepartments: {
                        select: {
                            id: true,
                            name: true,
                        },
                    },
                },
            },
        },
    });

    if (!user) {
        throw new AppError(httpCode.NOT_FOUND, "User not found");
    }

    return user;
};

const updateUser = async (
    userId: string,
    payload: {
        name?: string;
        phone?: string | null;
        gender?: Gender | null;
        address?: string | null;
        city?: string | null;
        district?: string | null;
    }
) => {
    const existing = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true },
    });
    if (!existing) {
        throw new AppError(httpCode.NOT_FOUND, "User not found");
    }

    const data: Prisma.UserUpdateInput = {};
    if (payload.name !== undefined) data.name = payload.name;
    if (payload.phone !== undefined) data.phone = payload.phone;
    if (payload.gender !== undefined) data.gender = payload.gender;
    if (payload.address !== undefined) data.address = payload.address;
    if (payload.city !== undefined) data.city = payload.city;
    if (payload.district !== undefined) data.district = payload.district;

    return prisma.user.update({
        where: { id: userId },
        data,
        select: SAFE_USER_SELECT,
    });
};

const updateProfile = async (
    userId: string,
    payload: {
        name?: string;
        phone?: string | null;
        gender?: Gender | null;
        dateOfBirth?: string | null;
        address?: string | null;
        city?: string | null;
        district?: string | null;
        profileImage?: string | null;
    }
) => {
    // Strictly allow self-editable fields only; never role, isActive, or isVerified
    const data: Prisma.UserUpdateInput = {};
    if (payload.name !== undefined) data.name = payload.name;
    if (payload.phone !== undefined) data.phone = payload.phone;
    if (payload.gender !== undefined) data.gender = payload.gender;
    if (payload.dateOfBirth !== undefined) {
        data.dateOfBirth = payload.dateOfBirth ? new Date(payload.dateOfBirth) : null;
    }
    if (payload.address !== undefined) data.address = payload.address;
    if (payload.city !== undefined) data.city = payload.city;
    if (payload.district !== undefined) data.district = payload.district;
    if (payload.profileImage !== undefined) data.profileImage = payload.profileImage;

    return prisma.user.update({
        where: { id: userId },
        data,
        select: SAFE_USER_SELECT,
    });
};

const updateUserStatus = async (
    userId: string,
    payload: { isActive?: boolean },
    actorUserId: string,
    actorRole = "ADMIN"
) => {
    if (typeof payload?.isActive !== "boolean") {
        throw new AppError(httpCode.BAD_REQUEST, "isActive boolean is required");
    }
    if (userId === actorUserId && payload.isActive === false) {
        throw new AppError(
            httpCode.FORBIDDEN,
            "You cannot deactivate your own account"
        );
    }

    const before = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, name: true, isActive: true },
    });
    if (!before) {
        throw new AppError(httpCode.NOT_FOUND, "User not found");
    }

    const updated = await prisma.user.update({
        where: { id: userId },
        data: { isActive: payload.isActive },
        select: SAFE_USER_SELECT,
    });

    await recordAuditLog({
        actorId: actorUserId,
        actorRole,
        action: SystemAuditAction.USER_STATUS_CHANGED,
        entityType: "User",
        entityId: userId,
        summary: `${updated.isActive ? "Activated" : "Deactivated"} user ${updated.name}`,
        metadata: {
            before: { isActive: before.isActive },
            after: { isActive: updated.isActive },
        },
    });

    return updated;
};

const updateUserRole = async (
    userId: string,
    payload: { role?: Role },
    actorUserId: string,
    actorRole = "ADMIN"
) => {
    if (!payload?.role || !Object.values(Role).includes(payload.role)) {
        throw new AppError(httpCode.BAD_REQUEST, "Valid role is required");
    }
    if (userId === actorUserId) {
        throw new AppError(
            httpCode.FORBIDDEN,
            "You cannot change or demote your own role"
        );
    }

    const before = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, name: true, role: true },
    });
    if (!before) {
        throw new AppError(httpCode.NOT_FOUND, "User not found");
    }

    const updated = await prisma.user.update({
        where: { id: userId },
        data: { role: payload.role },
        select: SAFE_USER_SELECT,
    });

    await recordAuditLog({
        actorId: actorUserId,
        actorRole,
        action: SystemAuditAction.ROLE_CHANGED,
        entityType: "User",
        entityId: userId,
        summary: `Changed role of ${updated.name} from ${before.role} to ${updated.role}`,
        metadata: {
            before: { role: before.role },
            after: { role: updated.role },
        },
    });

    return updated;
};

const uploadAvatar = async (
    userId: string,
    payload: { profileImage?: string }
) => {
    if (!payload?.profileImage) {
        throw new AppError(httpCode.BAD_REQUEST, "profileImage is required");
    }

    return prisma.user.update({
        where: { id: userId },
        data: { profileImage: payload.profileImage },
        select: SAFE_USER_SELECT,
    });
};

const deleteUser = async (
    userId: string,
    actorUserId: string,
    actorRole = "ADMIN"
) => {
    if (userId === actorUserId) {
        throw new AppError(
            httpCode.FORBIDDEN,
            "You cannot delete your own account"
        );
    }

    const existing = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, name: true, email: true, role: true },
    });
    if (!existing) {
        throw new AppError(httpCode.NOT_FOUND, "User not found");
    }

    const deleted = await prisma.user.delete({
        where: { id: userId },
        select: SAFE_USER_SELECT,
    });

    await recordAuditLog({
        actorId: actorUserId,
        actorRole,
        action: SystemAuditAction.USER_DELETED,
        entityType: "User",
        entityId: userId,
        summary: `Deleted user ${existing.name} (${existing.role})`,
        metadata: { before: existing },
    });

    return deleted;
};

export const userService = {
    getAllUser,
    getSingleUser,
    getMyProfile,
    updateUser,
    updateProfile,
    updateUserStatus,
    updateUserRole,
    uploadAvatar,
    deleteUser,
};
