import { AdmissionStatus, StudentStatus } from "@prisma/client";
import { prisma } from "../../../lib/prisma.js";
import AppError from "../../error/AppError.js";
import httpCode from "../../utils/httpStatus.js";

const getRegistrarOverview = async () => {
    const [
        currentSession,
        totalStudents,
        activeStudents,
        pendingActivationStudents,
        graduatedStudents,
        suspendedStudents,
        admissionsRaw,
        feeVerifiedCount,
        documentVerifiedCount,
        departmentsRaw,
        semestersRaw,
        recentAdmissionsRaw,
        recentStudentsRaw,
    ] = await Promise.all([
        prisma.academicSession.findFirst({
            where: { isCurrent: true },
            select: {
                id: true,
                name: true,
                startDate: true,
                endDate: true,
                isCurrent: true,
                isActive: true,
            },
        }),
        prisma.student.count(),
        prisma.student.count({ where: { status: StudentStatus.ACTIVE } }),
        prisma.student.count({ where: { status: StudentStatus.PENDING_ACTIVATION } }),
        prisma.student.count({ where: { status: StudentStatus.GRADUATED } }),
        prisma.student.count({ where: { status: StudentStatus.SUSPENDED } }),
        prisma.admission.groupBy({
            by: ["status"],
            _count: { _all: true },
        }),
        prisma.admission.count({ where: { isFeeVerified: true } }),
        prisma.admission.count({ where: { isDocumentVerified: true } }),
        prisma.department.findMany({
            where: { isActive: true },
            orderBy: { name: "asc" },
            include: {
                students: {
                    select: { id: true, status: true },
                },
            },
        }),
        prisma.semester.findMany({
            orderBy: { number: "asc" },
            include: {
                _count: { select: { students: true } },
            },
        }),
        prisma.admission.findMany({
            take: 8,
            orderBy: { createdAt: "desc" },
            include: {
                student: {
                    include: {
                        department: { select: { name: true, code: true } },
                        semester: { select: { name: true } },
                    },
                },
            },
        }),
        prisma.student.findMany({
            take: 6,
            orderBy: { createdAt: "desc" },
            include: {
                department: { select: { name: true, code: true } },
                semester: { select: { name: true } },
            },
        }),
    ]);

    const admissions = {
        total: 0,
        pending: 0,
        confirmed: 0,
        rejected: 0,
    };

    for (const row of admissionsRaw) {
        const count = row._count._all;
        admissions.total += count;
        if (row.status === AdmissionStatus.PENDING) admissions.pending = count;
        if (row.status === AdmissionStatus.CONFIRMED) admissions.confirmed = count;
        if (row.status === AdmissionStatus.REJECTED) admissions.rejected = count;
    }

    return {
        currentSession,
        kpis: {
            totalStudents,
            activeStudents,
            pendingActivationStudents,
            graduatedStudents,
            suspendedStudents,
            admissions,
            feeVerifiedCount,
            documentVerifiedCount,
            pendingDocumentCount: Math.max(0, admissions.total - documentVerifiedCount),
            totalDepartments: departmentsRaw.length,
        },
        departmentEnrollment: departmentsRaw.map((d) => ({
            id: d.id,
            name: d.name,
            code: d.code,
            totalStudents: d.students.length,
            activeStudents: d.students.filter((s) => s.status === StudentStatus.ACTIVE).length,
            pendingStudents: d.students.filter(
                (s) => s.status === StudentStatus.PENDING_ACTIVATION
            ).length,
        })),
        semesterDistribution: semestersRaw.map((s) => ({
            id: s.id,
            name: s.name,
            number: s.number,
            studentCount: s._count.students,
        })),
        recentAdmissions: recentAdmissionsRaw.map((a) => ({
            id: a.id,
            studentId: a.student.id,
            studentName: a.student.name,
            roll: a.student.roll,
            registrationNo: a.student.registrationNo,
            departmentCode: a.student.department.code,
            semesterName: a.student.semester.name,
            isFeeVerified: a.isFeeVerified,
            isDocumentVerified: a.isDocumentVerified,
            status: a.status,
            createdAt: a.createdAt,
        })),
        recentStudents: recentStudentsRaw.map((s) => ({
            id: s.id,
            name: s.name,
            roll: s.roll,
            registrationNo: s.registrationNo,
            departmentCode: s.department.code,
            semesterName: s.semester.name,
            status: s.status,
            createdAt: s.createdAt,
        })),
    };
};

interface RegistrationsQuery {
    departmentId?: string | undefined;
    semesterId?: string | undefined;
    status?: string | undefined;
    search?: string | undefined;
}

const getRegistrations = async (query: RegistrationsQuery) => {
    const students = await prisma.student.findMany({
        where: {
            ...(query.departmentId ? { departmentId: query.departmentId } : {}),
            ...(query.semesterId ? { semesterId: query.semesterId } : {}),
            ...(query.status ? { status: query.status as StudentStatus } : {}),
            ...(query.search
                ? {
                      OR: [
                          { name: { contains: query.search, mode: "insensitive" } },
                          { roll: { contains: query.search, mode: "insensitive" } },
                          { registrationNo: { contains: query.search, mode: "insensitive" } },
                      ],
                  }
                : {}),
        },
        orderBy: [{ department: { code: "asc" } }, { semester: { number: "asc" } }, { roll: "asc" }],
        include: {
            department: { select: { id: true, name: true, code: true } },
            semester: { select: { id: true, name: true, number: true } },
            user: { select: { id: true, email: true, isVerified: true, isActive: true } },
        },
    });

    return students.map((s) => ({
        id: s.id,
        name: s.name,
        roll: s.roll,
        registrationNo: s.registrationNo,
        session: s.session,
        batch: s.batch,
        phone: s.phone,
        status: s.status,
        departmentId: s.departmentId,
        departmentName: s.department.name,
        departmentCode: s.department.code,
        semesterId: s.semesterId,
        semesterName: s.semester.name,
        semesterNumber: s.semester.number,
        accountEmail: s.user?.email ?? null,
        isAccountVerified: s.user?.isVerified ?? false,
        isAccountActive: s.user?.isActive ?? false,
        createdAt: s.createdAt,
    }));
};

const promoteStudents = async (payload: {
    studentIds: string[];
    targetSemesterId: string;
}) => {
    if (!payload.studentIds || payload.studentIds.length === 0) {
        throw new AppError(httpCode.BAD_REQUEST, "Please select at least one student to promote");
    }

    const targetSemester = await prisma.semester.findUnique({
        where: { id: payload.targetSemesterId },
    });

    if (!targetSemester) {
        throw new AppError(httpCode.NOT_FOUND, "Target semester not found");
    }

    const result = await prisma.student.updateMany({
        where: { id: { in: payload.studentIds } },
        data: { semesterId: targetSemester.id },
    });

    return {
        promotedCount: result.count,
        targetSemester: {
            id: targetSemester.id,
            name: targetSemester.name,
            number: targetSemester.number,
        },
    };
};

interface DocumentsQuery {
    departmentId?: string | undefined;
    status?: string | undefined;
}

const getDocumentsVerificationList = async (query: DocumentsQuery) => {
    const admissions = await prisma.admission.findMany({
        where: {
            ...(query.status ? { status: query.status as AdmissionStatus } : {}),
        },
        orderBy: { createdAt: "desc" },
        include: {
            student: {
                include: {
                    department: { select: { id: true, name: true, code: true } },
                    semester: { select: { id: true, name: true } },
                },
            },
            confirmedBy: { select: { name: true } },
        },
    });

    const filtered = query.departmentId
        ? admissions.filter((a) => a.student.departmentId === query.departmentId)
        : admissions;

    return filtered.map((a) => ({
        id: a.id,
        studentId: a.student.id,
        studentName: a.student.name,
        roll: a.student.roll,
        registrationNo: a.student.registrationNo,
        departmentId: a.student.department.id,
        departmentCode: a.student.department.code,
        departmentName: a.student.department.name,
        semesterName: a.student.semester.name,
        isFeeVerified: a.isFeeVerified,
        isDocumentVerified: a.isDocumentVerified,
        status: a.status,
        remarks: a.remarks,
        confirmedByName: a.confirmedBy?.name ?? null,
        confirmedAt: a.confirmedAt,
        createdAt: a.createdAt,
    }));
};

const updateDocumentVerification = async (
    admissionId: string,
    payload: {
        isDocumentVerified?: boolean | undefined;
        isFeeVerified?: boolean | undefined;
        remarks?: string | undefined;
    }
) => {
    const existing = await prisma.admission.findUnique({
        where: { id: admissionId },
    });

    if (!existing) {
        throw new AppError(httpCode.NOT_FOUND, "Admission record not found");
    }

    const updated = await prisma.admission.update({
        where: { id: admissionId },
        data: {
            ...(payload.isDocumentVerified !== undefined
                ? { isDocumentVerified: payload.isDocumentVerified }
                : {}),
            ...(payload.isFeeVerified !== undefined
                ? { isFeeVerified: payload.isFeeVerified }
                : {}),
            ...(payload.remarks !== undefined ? { remarks: payload.remarks } : {}),
        },
    });

    return updated;
};

export const registrarDashboardService = {
    getRegistrarOverview,
    getRegistrations,
    promoteStudents,
    getDocumentsVerificationList,
    updateDocumentVerification,
};
