import { Role, Shift, TeacherShift } from "@prisma/client";
import { prisma } from "../../../lib/prisma.js";
import AppError from "../../error/AppError.js";
import { getLeadershipScope } from "../../utils/departmentScope.js";
import httpCode from "../../utils/httpStatus.js";
import { assertTeacherShiftAccess } from "../../utils/timeAndShift.js";
const createSubjects = async (
    payload: any,
    userId: string
) => {
    if (
        !payload.subjects ||
        !Array.isArray(payload.subjects) ||
        payload.subjects.length === 0
    ) {
        throw new AppError(
            httpCode.BAD_REQUEST,
            "At least one subject is required"
        );
    }

    const teacher =
        await prisma.teacher.findUnique({
            where: {
                userId,
            },

            select: {
                departmentId: true,
            },
        });

    if (!teacher) {
        throw new AppError(
            httpCode.NOT_FOUND,
            "Department not found for this user"
        );
    }

    return prisma.$transaction(async (tx) => {
        const createdSubjects = [];

        for (const subject of payload.subjects) {
            const existingSubject =
                await tx.subject.findFirst({
                    where: {
                        OR: [
                            {
                                code: subject.code,
                            },
                            {
                                name: subject.name,
                            },
                        ],
                    },
                });

            if (existingSubject) {
                throw new AppError(
                    httpCode.BAD_REQUEST,
                    `Subject "${subject.code}" already exists`
                );
            }

            const created =
                await tx.subject.create({
                    data: {
                        code: subject.code,
                        name: subject.name,

                        credit: Number(
                            subject.credit
                        ),

                        theoryMarks: Number(
                            subject.theoryMarks
                        ),

                        practicalMarks: Number(
                            subject.practicalMarks
                        ),

                        totalMarks: Number(
                            subject.totalMarks
                        ),

                        departmentId:
                            teacher.departmentId,
                    },
                });

            createdSubjects.push(created);
        }

        return createdSubjects;
    });
};
const getAllSubjects = async (
    userId: string
) => {
    const user = await prisma.user.findUnique({
        where: {
            id: userId,
        },

        include: {
            teacher: {
                select: {
                    departmentId: true,
                    shift: true,
                },
            },
            student: {
                select: {
                    departmentId: true,
                    shift: true,
                },
            },
        },
    });

    if (!user) {
        throw new AppError(
            httpCode.NOT_FOUND,
            "User not found"
        );
    }

    const where: any = {};
    const teachingAssignmentWhere: any = { isActive: true };

    if (
        user.role === Role.DEPARTMENT_HEAD ||
        user.role === Role.CHIEF_INSTRUCTOR
    ) {
        const scope = await getLeadershipScope(user.id, user.role);
        if (!scope.unbounded) {
            where.departmentId = scope.departmentId;
            if (scope.allowedShifts.length > 0) {
                teachingAssignmentWhere.shift = { in: scope.allowedShifts };
            }
        }
    } else if (user.role === Role.TEACHER) {
        if (!user.teacher) {
            throw new AppError(
                httpCode.NOT_FOUND,
                "Teacher profile not found"
            );
        }
        where.departmentId = user.teacher.departmentId;
        if (user.teacher.shift !== TeacherShift.BOTH) {
            teachingAssignmentWhere.shift = user.teacher.shift as unknown as Shift;
        }
    } else if (user.role === Role.STUDENT) {
        if (!user.student) {
            throw new AppError(
                httpCode.NOT_FOUND,
                "Student profile not found"
            );
        }
        where.departmentId = user.student.departmentId;
        teachingAssignmentWhere.shift = user.student.shift;
    }

    return prisma.subject.findMany({
        where,

        include: {
            department: true,

            subjectAssignments: {
                include: {
                    department: true,

                    semester: true,

                    teachingAssignments: {
                        where: teachingAssignmentWhere,

                        include: {
                            teacher: {
                                include: {
                                    user: true,
                                },
                            },
                        },
                    },
                },
            },
        },

        orderBy: {
            code: "asc",
        },
    });
};

const getSingleSubject = async (
    subjectId: string
) => {
    const subject =
        await prisma.subject.findUnique({
            where: {
                id: subjectId,
            },

            include: {
                subjectAssignments: {
                    include: {
                        department: true,
                        semester: true,

                        teachingAssignments: {
                            where: {
                                isActive: true,
                            },

                            include: {
                                teacher: {
                                    include: {
                                        user: true,
                                    },
                                },

                                academicSession: true,
                            },
                        },
                    },
                },
            },
        });

    if (!subject) {
        throw new AppError(
            httpCode.NOT_FOUND,
            "Subject not found"
        );
    }

    return subject;
};

const assignTeacher = async (
    subjectId: string,
    payload: {
        teacherId?: string;
        semesterId?: string;
        subjectAssignmentId?: string;
        academicSessionId?: string;
        sessionId?: string;
        shift?: Shift;
    },
    currentUser: { id: string; role: string }
) => {
    if (!payload.teacherId) {
        throw new AppError(
            httpCode.BAD_REQUEST,
            "teacherId is required"
        );
    }

    if (payload.shift !== Shift.MORNING && payload.shift !== Shift.DAY) {
        throw new AppError(
            httpCode.BAD_REQUEST,
            "shift (MORNING or DAY) is required when assigning a teacher to a subject"
        );
    }

    const shift = payload.shift;

    const teacherId = payload.teacherId;
    const subjectAssignmentId =
        payload.subjectAssignmentId;
    const semesterId = payload.semesterId;
    const academicSessionId =
        payload.academicSessionId ?? payload.sessionId;

    const subject = await prisma.subject.findUnique({
            where: { id: subjectId },
            select: { id: true },
        });

        if (!subject) {
            throw new AppError(
                httpCode.NOT_FOUND,
                "Subject not found"
            );
        }

    let scopedDepartmentId: string | undefined;
    if (
        currentUser.role === Role.DEPARTMENT_HEAD ||
        currentUser.role === Role.CHIEF_INSTRUCTOR
    ) {
        const scope = await getLeadershipScope(currentUser.id, currentUser.role);
        if (!scope.unbounded) {
            scopedDepartmentId = scope.departmentId;
            if (!scope.allowedShifts.includes(shift)) {
                throw new AppError(
                    httpCode.FORBIDDEN,
                    `You do not have permission to assign teachers for ${shift} shift`
                );
            }
        }
    }

    const subjectAssignments =
        await prisma.subjectAssignment.findMany({
                where: {
                    subjectId,
                    ...(subjectAssignmentId
                        ? { id: subjectAssignmentId }
                        : semesterId
                            ? { semesterId }
                            : {}),
                    ...(scopedDepartmentId
                        ? { departmentId: scopedDepartmentId }
                        : {}),
                },
                include: {
                    subject: true,
                    semester: true,
                    department: true,
                },
                take: 2,
            });

    if (subjectAssignments.length === 0) {
            throw new AppError(
                httpCode.NOT_FOUND,
                "Subject is not assigned to the specified semester"
            );
        }

    if (subjectAssignments.length > 1) {
            throw new AppError(
                httpCode.BAD_REQUEST,
                "semesterId is required because this subject is assigned to multiple semesters"
            );
        }

    const subjectAssignment = subjectAssignments[0]!;

    const teacher = await prisma.teacher.findUnique({
            where: { id: teacherId },
            select: {
                id: true,
                departmentId: true,
                shift: true,
            },
        });

    if (!teacher) {
            throw new AppError(
                httpCode.NOT_FOUND,
                "Teacher not found"
            );
        }

    assertTeacherShiftAccess(teacher.shift, shift, "be assigned to a subject in another shift");

    if (teacher.departmentId !== subjectAssignment.departmentId) {
            throw new AppError(
                httpCode.BAD_REQUEST,
                "Teacher must belong to the subject's department"
            );
        }

    if (academicSessionId) {
        const academicSession =
            await prisma.academicSession.findUnique({
                    where: { id: academicSessionId },
                    select: { id: true },
                });

        if (!academicSession) {
                throw new AppError(
                    httpCode.NOT_FOUND,
                    "Academic session not found"
                );
        }
    }

    await prisma.teachingAssignment.updateMany({
        where: {
            subjectAssignmentId: subjectAssignment.id,
            shift,
            teacherId: { not: teacher.id },
            isActive: true,
        },
        data: { isActive: false },
    });

    return prisma.teachingAssignment.upsert({
        where: {
            teacherId_subjectAssignmentId_shift: {
                teacherId: teacher.id,
                subjectAssignmentId: subjectAssignment.id,
                shift,
            },
        },
        update: {
            isActive: true,
            academicSessionId: academicSessionId ?? null,
        },
        create: {
            teacherId: teacher.id,
            subjectAssignmentId: subjectAssignment.id,
            shift,
            academicSessionId: academicSessionId ?? null,
        },
        include: {
            teacher: { include: { user: true } },
            subjectAssignment: {
                include: {
                    subject: true,
                    semester: true,
                    department: true,
                },
            },
            academicSession: true,
        },
    });
};

const updateSubject = async (
    subjectId: string,
    payload: any
) => {
    const subject =
        await prisma.subject.findUnique({
            where: {
                id: subjectId,
            },
        });

    if (!subject) {
        throw new AppError(
            httpCode.NOT_FOUND,
            "Subject not found"
        );
    }

    const existingSubject =
        await prisma.subject.findFirst({
            where: {
                NOT: {
                    id: subjectId,
                },

                OR: [
                    {
                        code: payload.code,
                    },
                    {
                        name: payload.name,
                    },
                ],
            },
        });

    if (existingSubject) {
        throw new AppError(
            httpCode.BAD_REQUEST,
            "Subject already exists"
        );
    }

    return prisma.subject.update({
        where: {
            id: subjectId,
        },

        data: {
            code: payload.code,
            name: payload.name,

            credit: payload.credit,

            theoryMarks:
                payload.theoryMarks,

            practicalMarks:
                payload.practicalMarks,

            totalMarks:
                payload.totalMarks,

            isActive:
                payload.isActive,
        },
    });
};

const deleteSubject = async (
    subjectId: string
) => {
    const subject =
        await prisma.subject.findUnique({
            where: {
                id: subjectId,
            },

            include: {
                subjectAssignments: true,
            },
        });

    if (!subject) {
        throw new AppError(
            httpCode.NOT_FOUND,
            "Subject not found"
        );
    }

    if (
        subject.subjectAssignments.length >
        0
    ) {
        throw new AppError(
            httpCode.BAD_REQUEST,
            "This subject is already assigned and cannot be deleted."
        );
    }

    await prisma.subject.delete({
        where: {
            id: subjectId,
        },
    });

    return null;
};

export const subjectService = {
    createSubjects,
    getAllSubjects,
    getSingleSubject,
    assignTeacher,
    updateSubject,
    deleteSubject,
};
