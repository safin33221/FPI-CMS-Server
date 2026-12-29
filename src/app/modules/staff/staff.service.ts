



import bcrypt from "bcrypt";
import { prisma } from "../../../lib/prisma.js";
import AppError from "../../error/AppError.js";
import httpCode from "../../utils/httpStatus.js";
import { Role, Shift, TeacherShift } from "@prisma/client";
import { getLeadershipScope } from "../../utils/departmentScope.js";

const STAFF_ROLES: Role[] = [
    "ADMIN",
    "REGISTRAR",
    "ACCOUNTANT",
    "TEACHER",
    "DEPARTMENT_HEAD",
    "EXAM_CONTROLLER",
];

export const createStaff = async (payload: any) => {
    if (!STAFF_ROLES.includes(payload.role)) {
        throw new AppError(
            httpCode.BAD_REQUEST,
            "Invalid staff role"
        );
    }

    const existingUser = await prisma.user.findFirst({
        where: {
            OR: [
                { email: payload.email },
                { phone: payload.phone },
            ],
        },
    });

    if (existingUser) {
        throw new AppError(
            httpCode.BAD_REQUEST,
            "Email or phone already exists"
        );
    }

    if (
        payload.role === "TEACHER" ||
        payload.role === "DEPARTMENT_HEAD"
    ) {
        const department =
            await prisma.department.findUnique({
                where: {
                    id: payload.departmentId,
                },
            });

        if (!department) {
            throw new AppError(
                httpCode.NOT_FOUND,
                "Department not found"
            );
        }
    }


    const result = await prisma.$transaction(
        async (tx) => {
            const lastUser = await tx.user.findFirst({
                where: {
                    role: {
                        in: [
                            "PRINCIPAL",
                            "ADMIN",
                            "REGISTRAR",
                            "ACCOUNTANT",
                            "TEACHER",
                            "DEPARTMENT_HEAD",
                            "EXAM_CONTROLLER",
                        ],
                    },
                },
                orderBy: {
                    loginId: "desc",
                },
                select: {
                    loginId: true,
                },
            });

            const nextLoginId = lastUser
                ? Number(lastUser.loginId) + 1
                : 1001;

            const loginId =
                nextLoginId.toString();


            const tempPassword = `FPI@${loginId}`;


            const hashedPassword =
                await bcrypt.hash(tempPassword, 10);

            const user =
                await tx.user.create({
                    data: {
                        name: payload.name,
                        email: payload.email,
                        phone: payload.phone,
                        address: payload.address,
                        gender: payload.gender,

                        role: payload.role,

                        loginId,

                        password:
                            hashedPassword,

                        isVerified: true,
                        mustChangePassword: true,
                    },
                });

            if (
                payload.role === "TEACHER" ||
                payload.role ===
                "DEPARTMENT_HEAD"
            ) {
                const rawShift = typeof payload.shift === "string" ? payload.shift.toUpperCase() : undefined;
                const teacherShift: TeacherShift =
                    rawShift === "MORNING" || rawShift === "DAY" || rawShift === "BOTH"
                        ? (rawShift as TeacherShift)
                        : payload.primaryShift === "MORNING" || payload.primaryShift === "DAY"
                            ? (payload.primaryShift as TeacherShift)
                            : TeacherShift.BOTH;
                const primaryShift: Shift | null =
                    teacherShift === TeacherShift.BOTH ? null : (teacherShift as Shift);

                await tx.teacher.create({
                    data: {
                        userId: user.id,

                        teacherId: loginId,
                        designation:
                            payload.designation,

                        qualification:
                            payload.qualification,

                        shift: teacherShift,
                        primaryShift,

                        joiningDate:
                            payload.joiningDate
                                ? new Date(
                                    payload.joiningDate
                                )
                                : null,

                        experienceYears:
                            payload.experienceYears
                                ? Number(
                                    payload.experienceYears
                                )
                                : null,

                        departmentId:
                            payload.departmentId,
                    },
                });
            }

            return {
                user,
                loginId,
                password: tempPassword,
            };
        }
    );

    return result;
};

const getAllStaff = async () => {
    return prisma.user.findMany({
        where: {
            role: {
                in: [
                    "REGISTRAR",
                    "DEPARTMENT_HEAD",
                    "TEACHER",
                    "ACCOUNTANT",
                    "EXAM_CONTROLLER",
                ],
            },
        },

        include: {
            teacher: {
                include: {
                    department: true,
                },
            },
        },

        orderBy: {
            createdAt: "desc",
        },
    });
};

const getDepartmentTeachers = async (actor: { id: string; role: string }) => {
    const where: any = {};

    if (
        actor.role === Role.DEPARTMENT_HEAD ||
        actor.role === Role.CHIEF_INSTRUCTOR
    ) {
        const scope = await getLeadershipScope(actor.id, actor.role);
        if (!scope.unbounded) {
            where.departmentId = scope.departmentId;
            if (scope.allowedShifts.length === 1 && scope.allowedShifts[0]) {
                where.shift = {
                    in: [
                        scope.allowedShifts[0] as unknown as TeacherShift,
                        TeacherShift.BOTH,
                    ],
                };
            }
        }
    } else if (actor.role === Role.TEACHER) {
        const teacher = await prisma.teacher.findUnique({
            where: { userId: actor.id },
            select: { departmentId: true, shift: true },
        });
        if (!teacher?.departmentId) {
            throw new AppError(
                httpCode.NOT_FOUND,
                "Department not found for this teacher."
            );
        }
        where.departmentId = teacher.departmentId;
        if (teacher.shift !== TeacherShift.BOTH) {
            where.shift = { in: [teacher.shift, TeacherShift.BOTH] };
        }
    }

    return prisma.teacher.findMany({
        where,
        include: {
            user: {
                select: {
                    name: true,
                    loginId: true,
                    email: true,
                    phone: true,
                    role: true,
                },
            },
            department: {
                select: {
                    name: true,
                    code: true,
                },
            },
        },
    });
};

const getSingleStaff = async (
    staffId: string
) => {
    const staff =
        await prisma.user.findUnique({
            where: {
                id: staffId,
            },

            include: {
                teacher: {
                    include: {
                        department: true,
                    },
                },
            },
        });

    if (!staff) {
        throw new AppError(
            httpCode.NOT_FOUND,
            "Staff not found"
        );
    }

    return staff;
};

const updateTeacherShift = async (
    actor: { id: string; role: string },
    teacherId: string,
    shift: TeacherShift
) => {
    const teacher = await prisma.teacher.findUnique({
        where: { id: teacherId },
        select: { id: true, departmentId: true },
    });

    if (!teacher) {
        throw new AppError(httpCode.NOT_FOUND, "Teacher not found");
    }

    if (actor.role === "DEPARTMENT_HEAD") {
        const head = await prisma.teacher.findUnique({
            where: { userId: actor.id },
            select: {
                departmentId: true,
                headedDepartment: { select: { id: true } },
            },
        });
        const headDeptId = head?.headedDepartment?.id ?? head?.departmentId;
        if (!headDeptId || headDeptId !== teacher.departmentId) {
            throw new AppError(
                httpCode.FORBIDDEN,
                "You can only manage shifts for teachers in your department"
            );
        }
    }

    const primaryShift: Shift | null =
        shift === TeacherShift.BOTH ? null : (shift as Shift);

    return prisma.$transaction(async (tx) => {
        const updated = await tx.teacher.update({
            where: { id: teacherId },
            data: { shift, primaryShift },
            select: { id: true, shift: true, primaryShift: true },
        });

        // Deactivate any routines and teaching assignments in the disallowed shift
        if (shift === TeacherShift.MORNING || shift === TeacherShift.DAY) {
            const disallowedShift =
                shift === TeacherShift.MORNING ? Shift.DAY : Shift.MORNING;

            await Promise.all([
                tx.classRoutine.updateMany({
                    where: {
                        teacherId,
                        shift: disallowedShift,
                        isActive: true,
                    },
                    data: { isActive: false },
                }),
                tx.teachingAssignment.updateMany({
                    where: {
                        teacherId,
                        shift: disallowedShift,
                        isActive: true,
                    },
                    data: { isActive: false },
                }),
            ]);
        }

        return updated;
    });
};

export const staffService = {
    createStaff,
    getAllStaff,
    getDepartmentTeachers,
    getSingleStaff,
    updateTeacherShift,
};