import {
    AdmissionStatus,
    AttendanceSessionStatus,
    AttendanceStatus,
    Shift,
    StudentStatus,
    SystemAuditAction,
} from "@prisma/client";
import { prisma } from "../../../lib/prisma.js";
import { getDhakaDateString } from "../attendance/attendance.utils.js";

const getExecutiveOverview = async () => {
    const today = getDhakaDateString();
    const startOfToday = new Date(`${today}T00:00:00.000Z`);
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const [
        totalTeachers,
        departments,
        activeStudentsByShift,
        lifecycleGroups,
        todaySessions,
        todayAttendanceRecords,
        pendingAdmissions,
        anomaliesToday,
        deviceResetsLast7d,
        shiftOverridesLast7d,
        recentActivity,
    ] = await Promise.all([
        prisma.teacher.count(),
        prisma.department.findMany({
            where: { isActive: true },
            select: { id: true, name: true, code: true },
            orderBy: { code: "asc" },
        }),
        prisma.student.groupBy({
            by: ["departmentId", "shift"],
            where: { status: StudentStatus.ACTIVE },
            _count: { _all: true },
        }),
        prisma.student.groupBy({
            by: ["status"],
            _count: { _all: true },
        }),
        prisma.attendanceSession.findMany({
            where: { date: today },
            select: {
                id: true,
                status: true,
                teacherId: true,
                conductedByTeacherId: true,
            },
        }),
        prisma.attendanceRecord.findMany({
            where: { date: today },
            select: {
                status: true,
                session: {
                    select: { status: true, periodCount: true },
                },
                subjectAssignment: {
                    select: {
                        departmentId: true,
                        semester: { select: { number: true } },
                    },
                },
            },
        }),
        prisma.admission.count({
            where: { status: AdmissionStatus.PENDING },
        }),
        prisma.attendanceAuditLog.groupBy({
            by: ["reason"],
            where: { createdAt: { gte: startOfToday } },
            _count: { _all: true },
        }),
        prisma.systemAuditLog.count({
            where: {
                action: SystemAuditAction.DEVICE_RESET,
                createdAt: { gte: sevenDaysAgo },
            },
        }),
        prisma.systemAuditLog.count({
            where: {
                action: SystemAuditAction.STUDENT_SHIFT_OVERRIDDEN,
                createdAt: { gte: sevenDaysAgo },
            },
        }),
        prisma.systemAuditLog.findMany({
            take: 10,
            orderBy: { createdAt: "desc" },
            include: {
                actor: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                        loginId: true,
                        role: true,
                    },
                },
            },
        }),
    ]);

    // Active students by shift
    let morningStudents = 0;
    let dayStudents = 0;
    for (const row of activeStudentsByShift) {
        if (row.shift === Shift.DAY) dayStudents += row._count._all;
        else morningStudents += row._count._all;
    }

    // Lifecycle counts
    const lifecycleMap = new Map(
        lifecycleGroups.map((g) => [g.status, g._count._all])
    );
    const lifecycle = {
        ACTIVE: lifecycleMap.get(StudentStatus.ACTIVE) ?? 0,
        PENDING_ACTIVATION: lifecycleMap.get(StudentStatus.PENDING_ACTIVATION) ?? 0,
        TRANSFERRED_OUT:
            (lifecycleMap.get(StudentStatus.TRANSFERRED_OUT) ?? 0) +
            (lifecycleMap.get(StudentStatus.TRANSFERRED) ?? 0),
        DROPPED_OUT:
            (lifecycleMap.get(StudentStatus.DROPPED_OUT) ?? 0) +
            (lifecycleMap.get(StudentStatus.DROPPED) ?? 0),
        GRADUATED: lifecycleMap.get(StudentStatus.GRADUATED) ?? 0,
    };

    // Today's sessions summary
    const sessionsSummary = {
        total: todaySessions.length,
        active: todaySessions.filter((s) => s.status === AttendanceSessionStatus.ACTIVE).length,
        ended: todaySessions.filter((s) => s.status === AttendanceSessionStatus.ENDED).length,
        cancelled: todaySessions.filter((s) => s.status === AttendanceSessionStatus.CANCELLED).length,
        proxy: todaySessions.filter(
            (s) => s.conductedByTeacherId !== null && s.conductedByTeacherId !== s.teacherId
        ).length,
    };

    // Weighted today's attendance % (exclude CANCELLED sessions & 8th sem Industrial Attachment)
    let totalWeight = 0;
    let presentWeight = 0;
    const deptAttMap = new Map<string, { total: number; present: number }>();

    for (const rec of todayAttendanceRecords) {
        if (rec.session?.status === AttendanceSessionStatus.CANCELLED) continue;
        if (rec.subjectAssignment.semester.number === 8) continue;
        const weight = rec.session?.periodCount ?? 1;
        const isPresent =
            rec.status === AttendanceStatus.PRESENT ||
            rec.status === AttendanceStatus.LATE;

        totalWeight += weight;
        if (isPresent) presentWeight += weight;

        const deptId = rec.subjectAssignment.departmentId;
        const current = deptAttMap.get(deptId) ?? { total: 0, present: 0 };
        current.total += weight;
        if (isPresent) current.present += weight;
        deptAttMap.set(deptId, current);
    }

    const todayAttendanceRate =
        totalWeight > 0 ? Math.round((presentWeight / totalWeight) * 100) : 0;

    // Department-wise summary
    const departmentSummary = departments.map((dept) => {
        const morningCount =
            activeStudentsByShift.find(
                (r) => r.departmentId === dept.id && r.shift === Shift.MORNING
            )?._count._all ?? 0;
        const dayCount =
            activeStudentsByShift.find(
                (r) => r.departmentId === dept.id && r.shift === Shift.DAY
            )?._count._all ?? 0;
        const att = deptAttMap.get(dept.id);
        const attendanceRate =
            att && att.total > 0 ? Math.round((att.present / att.total) * 100) : 0;

        return {
            id: dept.id,
            name: dept.name,
            code: dept.code,
            activeStudents: morningCount + dayCount,
            morningStudents: morningCount,
            dayStudents: dayCount,
            todayAttendanceRate: attendanceRate,
        };
    });

    const anomalyTotalToday = anomaliesToday.reduce(
        (sum, item) => sum + item._count._all,
        0
    );

    return {
        date: today,
        snapshot: {
            totalActiveStudents: morningStudents + dayStudents,
            morningStudents,
            dayStudents,
            totalTeachers,
            todayAttendanceRate,
            sessions: sessionsSummary,
        },
        departmentSummary,
        riskSignals: {
            pendingAdmissions,
            anomalyTotalToday,
            anomaliesByReason: anomaliesToday.map((a) => ({
                reason: a.reason,
                count: a._count._all,
            })),
            deviceResetsLast7d,
            shiftOverridesLast7d,
        },
        lifecycle,
        recentActivity,
    };
};

export const executiveDashboardService = {
    getExecutiveOverview,
};
