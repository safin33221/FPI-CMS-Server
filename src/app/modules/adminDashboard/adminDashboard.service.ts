import { AdmissionStatus, Role, StudentStatus } from "@prisma/client";
import { prisma } from "../../../lib/prisma.js";
import AppError from "../../error/AppError.js";
import httpCode from "../../utils/httpStatus.js";

const getAdminOverview = async () => {
    const [
        totalStudents,
        activeStudents,
        pendingStudents,
        totalStaffUsers,
        activeStaffUsers,
        totalTeachers,
        totalDepartments,
        activeDepartments,
        departmentsWithHead,
        totalSubjects,
        activeSubjects,
        totalSubjectAssignments,
        totalRooms,
        activeRooms,
        roomCapacityAgg,
        totalRoutines,
        currentSession,
        departmentsRaw,
        studentsByStatusRaw,
        semestersRaw,
        staffByRoleRaw,
        roomsRaw,
        admissionsByStatusRaw,
        recentAdmissionsRaw,
        recentStaffRaw,
        subjectsCreditRaw,
    ] = await Promise.all([
        prisma.student.count(),
        prisma.student.count({ where: { status: StudentStatus.ACTIVE } }),
        prisma.student.count({ where: { status: StudentStatus.PENDING_ACTIVATION } }),
        prisma.user.count({ where: { role: { not: Role.STUDENT } } }),
        prisma.user.count({ where: { role: { not: Role.STUDENT }, isActive: true } }),
        prisma.teacher.count(),
        prisma.department.count(),
        prisma.department.count({ where: { isActive: true } }),
        prisma.department.count({ where: { headId: { not: null } } }),
        prisma.subject.count(),
        prisma.subject.count({ where: { isActive: true } }),
        prisma.subjectAssignment.count({ where: { isActive: true } }),
        prisma.room.count(),
        prisma.room.count({ where: { isActive: true } }),
        prisma.room.aggregate({ _sum: { capacity: true } }),
        prisma.classRoutine.count({ where: { isActive: true } }),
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
        prisma.department.findMany({
            orderBy: { name: "asc" },
            select: {
                id: true,
                name: true,
                code: true,
                isActive: true,
                head: {
                    select: {
                        id: true,
                        designation: true,
                        user: { select: { name: true } },
                    },
                },
                _count: {
                    select: {
                        students: true,
                        teachers: true,
                        subjects: true,
                        subjectAssignments: true,
                    },
                },
            },
        }),
        prisma.student.groupBy({
            by: ["status"],
            _count: { _all: true },
        }),
        prisma.semester.findMany({
            orderBy: { number: "asc" },
            select: {
                id: true,
                name: true,
                number: true,
                _count: {
                    select: {
                        students: true,
                        subjectAssignments: true,
                    },
                },
            },
        }),
        prisma.user.groupBy({
            by: ["role"],
            where: { role: { not: Role.STUDENT } },
            _count: { _all: true },
        }),
        prisma.room.findMany({
            select: {
                id: true,
                buildingName: true,
                capacity: true,
                isActive: true,
                _count: { select: { routines: true } },
            },
        }),
        prisma.admission.groupBy({
            by: ["status"],
            _count: { _all: true },
        }),
        prisma.admission.findMany({
            take: 6,
            orderBy: { createdAt: "desc" },
            select: {
                id: true,
                status: true,
                isFeeVerified: true,
                isDocumentVerified: true,
                createdAt: true,
                student: {
                    select: {
                        id: true,
                        name: true,
                        roll: true,
                        department: { select: { name: true, code: true } },
                    },
                },
            },
        }),
        prisma.user.findMany({
            take: 6,
            where: { role: { not: Role.STUDENT } },
            orderBy: { createdAt: "desc" },
            select: {
                id: true,
                name: true,
                email: true,
                role: true,
                isActive: true,
                createdAt: true,
                teacher: {
                    select: {
                        designation: true,
                        department: { select: { code: true } },
                    },
                },
            },
        }),
        prisma.subject.findMany({
            select: {
                credit: true,
                theoryMarks: true,
                practicalMarks: true,
                totalMarks: true,
            },
        }),
    ]);

    const admissionCounts = {
        total: 0,
        pending: 0,
        confirmed: 0,
        rejected: 0,
    };

    for (const row of admissionsByStatusRaw) {
        const count = row._count._all;
        admissionCounts.total += count;
        if (row.status === AdmissionStatus.PENDING) admissionCounts.pending = count;
        if (row.status === AdmissionStatus.CONFIRMED) admissionCounts.confirmed = count;
        if (row.status === AdmissionStatus.REJECTED) admissionCounts.rejected = count;
    }

    // Aggregate rooms by building
    const buildingMap = new Map<
        string,
        { buildingName: string; roomCount: number; activeRooms: number; totalCapacity: number; scheduledSlots: number }
    >();

    for (const room of roomsRaw) {
        const key = room.buildingName || "Unassigned";
        const existing = buildingMap.get(key) ?? {
            buildingName: key,
            roomCount: 0,
            activeRooms: 0,
            totalCapacity: 0,
            scheduledSlots: 0,
        };
        existing.roomCount += 1;
        if (room.isActive) existing.activeRooms += 1;
        existing.totalCapacity += room.capacity ?? 0;
        existing.scheduledSlots += room._count.routines;
        buildingMap.set(key, existing);
    }

    const totalCredits = subjectsCreditRaw.reduce(
        (sum, s) => sum + (s.credit ? Number(s.credit) : 0),
        0
    );
    const theorySubjects = subjectsCreditRaw.filter((s) => (s.theoryMarks ?? 0) > 0).length;
    const practicalSubjects = subjectsCreditRaw.filter((s) => (s.practicalMarks ?? 0) > 0).length;

    return {
        kpis: {
            totalStudents,
            activeStudents,
            pendingStudents,
            totalStaff: totalStaffUsers,
            activeStaff: activeStaffUsers,
            totalTeachers,
            totalDepartments,
            activeDepartments,
            departmentsWithHead,
            totalSubjects,
            activeSubjects,
            totalSubjectAssignments,
            totalRooms,
            activeRooms,
            totalRoomCapacity: roomCapacityAgg._sum.capacity ?? 0,
            totalRoutines,
            admissions: admissionCounts,
        },
        currentSession,
        curriculumMetrics: {
            totalCredits: Number(totalCredits.toFixed(1)),
            theorySubjects,
            practicalSubjects,
        },
        departmentsSummary: departmentsRaw.map((dept) => ({
            id: dept.id,
            name: dept.name,
            code: dept.code,
            isActive: dept.isActive,
            headName: dept.head?.user.name ?? null,
            headDesignation: dept.head?.designation ?? null,
            studentCount: dept._count.students,
            teacherCount: dept._count.teachers,
            subjectCount: dept._count.subjects,
            assignmentCount: dept._count.subjectAssignments,
        })),
        studentsByStatus: studentsByStatusRaw.map((s) => ({
            status: s.status,
            count: s._count._all,
        })),
        studentsBySemester: semestersRaw.map((sem) => ({
            id: sem.id,
            name: sem.name,
            number: sem.number,
            studentCount: sem._count.students,
            subjectAssignmentCount: sem._count.subjectAssignments,
        })),
        staffByRole: staffByRoleRaw.map((r) => ({
            role: r.role,
            count: r._count._all,
        })),
        roomsByBuilding: Array.from(buildingMap.values()).sort((a, b) =>
            a.buildingName.localeCompare(b.buildingName)
        ),
        recentAdmissions: recentAdmissionsRaw.map((adm) => ({
            id: adm.id,
            status: adm.status,
            isFeeVerified: adm.isFeeVerified,
            isDocumentVerified: adm.isDocumentVerified,
            createdAt: adm.createdAt,
            studentId: adm.student.id,
            studentName: adm.student.name,
            roll: adm.student.roll,
            departmentName: adm.student.department.name,
            departmentCode: adm.student.department.code,
        })),
        recentStaff: recentStaffRaw.map((u) => ({
            id: u.id,
            name: u.name,
            email: u.email,
            role: u.role,
            isActive: u.isActive,
            createdAt: u.createdAt,
            designation: u.teacher?.designation ?? null,
            departmentCode: u.teacher?.department.code ?? null,
        })),
    };
};

export type ReportType = "departments" | "students" | "staff" | "rooms" | "admissions";

interface ReportQuery {
    type: ReportType;
    departmentId?: string | undefined;
    status?: string | undefined;
    role?: string | undefined;
}

const getAdminReport = async (query: ReportQuery) => {
    const { type, departmentId, status, role } = query;
    const generatedAt = new Date().toISOString();

    if (type === "departments") {
        const departments = await prisma.department.findMany({
            orderBy: { name: "asc" },
            include: {
                head: { include: { user: { select: { name: true, email: true } } } },
                _count: {
                    select: { students: true, teachers: true, subjects: true, subjectAssignments: true },
                },
            },
        });

        const rows = departments.map((d) => ({
            code: d.code,
            name: d.name,
            headName: d.head?.user.name ?? "Not Assigned",
            students: d._count.students,
            teachers: d._count.teachers,
            subjects: d._count.subjects,
            curriculumAssignments: d._count.subjectAssignments,
            status: d.isActive ? "Active" : "Inactive",
        }));

        return { type, generatedAt, totalRecords: rows.length, rows };
    }

    if (type === "students") {
        const students = await prisma.student.findMany({
            where: {
                ...(departmentId ? { departmentId } : {}),
                ...(status ? { status: status as StudentStatus } : {}),
            },
            orderBy: [{ department: { code: "asc" } }, { roll: "asc" }],
            include: {
                department: { select: { name: true, code: true } },
                semester: { select: { name: true, number: true } },
            },
        });

        const rows = students.map((s) => ({
            roll: s.roll ?? "N/A",
            registrationNo: s.registrationNo ?? "N/A",
            name: s.name,
            department: `${s.department.code} - ${s.department.name}`,
            semester: s.semester.name,
            session: s.session ?? "N/A",
            phone: s.phone ?? "N/A",
            status: s.status,
        }));

        return { type, generatedAt, totalRecords: rows.length, rows };
    }

    if (type === "staff") {
        const users = await prisma.user.findMany({
            where: {
                role: role ? (role as Role) : { not: Role.STUDENT },
            },
            orderBy: { name: "asc" },
            include: {
                teacher: {
                    include: {
                        department: { select: { code: true, name: true } },
                    },
                },
            },
        });

        const filtered = departmentId
            ? users.filter((u) => u.teacher?.departmentId === departmentId)
            : users;

        const rows = filtered.map((u) => ({
            loginId: u.loginId,
            name: u.name,
            email: u.email,
            role: u.role,
            designation: u.teacher?.designation ?? "Staff",
            department: u.teacher?.department.code ?? "Administration",
            phone: u.phone ?? "N/A",
            status: u.isActive ? "Active" : "Inactive",
        }));

        return { type, generatedAt, totalRecords: rows.length, rows };
    }

    if (type === "rooms") {
        const rooms = await prisma.room.findMany({
            orderBy: [{ buildingName: "asc" }, { roomCode: "asc" }],
            include: {
                _count: { select: { routines: true } },
            },
        });

        const rows = rooms.map((r) => ({
            roomCode: r.roomCode,
            buildingName: r.buildingName,
            capacity: r.capacity ?? 0,
            scheduledClasses: r._count.routines,
            status: r.isActive ? "Active" : "Inactive",
        }));

        return { type, generatedAt, totalRecords: rows.length, rows };
    }

    if (type === "admissions") {
        const admissions = await prisma.admission.findMany({
            where: {
                ...(status ? { status: status as AdmissionStatus } : {}),
            },
            orderBy: { createdAt: "desc" },
            include: {
                student: {
                    include: {
                        department: { select: { code: true, name: true } },
                        semester: { select: { name: true } },
                    },
                },
                confirmedBy: { select: { name: true } },
            },
        });

        const filtered = departmentId
            ? admissions.filter((a) => a.student.departmentId === departmentId)
            : admissions;

        const rows = filtered.map((a) => ({
            studentName: a.student.name,
            roll: a.student.roll ?? "N/A",
            department: a.student.department.code,
            semester: a.student.semester.name,
            feeVerified: a.isFeeVerified ? "Yes" : "No",
            documentVerified: a.isDocumentVerified ? "Yes" : "No",
            status: a.status,
            confirmedBy: a.confirmedBy?.name ?? "Pending",
            createdAt: a.createdAt.toISOString().split("T")[0],
        }));

        return { type, generatedAt, totalRecords: rows.length, rows };
    }

    throw new AppError(httpCode.BAD_REQUEST, "Invalid report type requested");
};

const getSystemHealth = async () => {
    const start = Date.now();
    await prisma.$queryRaw`SELECT 1`;
    const dbLatencyMs = Date.now() - start;

    const [
        totalUsers,
        activeUsers,
        verifiedUsers,
        mustChangePasswordUsers,
        totalSessions,
        activeSessions,
        currentSession,
        roleBreakdown,
    ] = await Promise.all([
        prisma.user.count(),
        prisma.user.count({ where: { isActive: true } }),
        prisma.user.count({ where: { isVerified: true } }),
        prisma.user.count({ where: { mustChangePassword: true } }),
        prisma.academicSession.count(),
        prisma.academicSession.count({ where: { isActive: true } }),
        prisma.academicSession.findFirst({ where: { isCurrent: true } }),
        prisma.user.groupBy({
            by: ["role"],
            _count: { _all: true },
        }),
    ]);

    return {
        database: {
            status: "HEALTHY",
            latencyMs: dbLatencyMs,
        },
        users: {
            totalUsers,
            activeUsers,
            inactiveUsers: totalUsers - activeUsers,
            verifiedUsers,
            unverifiedUsers: totalUsers - verifiedUsers,
            mustChangePasswordUsers,
        },
        academicConfig: {
            totalSessions,
            activeSessions,
            currentSession,
        },
        roleBreakdown: roleBreakdown.map((r) => ({
            role: r.role,
            count: r._count._all,
        })),
        checkedAt: new Date().toISOString(),
    };
};

export const adminDashboardService = {
    getAdminOverview,
    getAdminReport,
    getSystemHealth,
};
