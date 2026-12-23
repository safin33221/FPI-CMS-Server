



import bcrypt from "bcrypt";
import { prisma } from "../../../lib/prisma.js";
import AppError from "../../error/AppError.js";
import httpCode from "../../utils/httpStatus.js";
import { Role } from "@prisma/client";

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
                await tx.teacher.create({
                    data: {
                        userId: user.id,

                        teacherId: loginId,
                        designation:
                            payload.designation,

                        qualification:
                            payload.qualification,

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

const getDepartmentTeachers = async (departmentHeadId: string) => {
    // Department Head-এর department বের করা
    const departmentHead = await prisma.teacher.findUnique({
        where: {
            userId: departmentHeadId,
        },
        select: {
            departmentId: true,
        },
    });

    if (!departmentHead?.departmentId) {
        throw new Error("Department not found for this department head.");
    }

    // ঐ department-এর সব teacher
    return prisma.teacher.findMany({
        where: {
            departmentId: departmentHead.departmentId,

        },
        include: {
            user: {
                select: {
                    name: true,
                    loginId: true,
                    email: true,
                    phone: true
                }
            },
            department: {
                select: {
                    name: true,
                    code: true
                }
            }
        }



        // orderBy: {
        //     name: "asc",
        // },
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
    primaryShift: "MORNING" | "DAY" | null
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

    return prisma.teacher.update({
        where: { id: teacherId },
        data: { primaryShift },
        select: { id: true, primaryShift: true },
    });
};

export const staffService = {
    createStaff,
    getAllStaff,
    getDepartmentTeachers,
    getSingleStaff,
    updateTeacherShift,
};