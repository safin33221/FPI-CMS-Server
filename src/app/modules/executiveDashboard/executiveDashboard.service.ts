import {
    AdmissionStatus,
    AttendanceSessionStatus,
    AttendanceStatus,
    BacklogStatus,
    ResultPublishStatus,
    ResultStatus,
    Role,
    Shift,
    StudentStatus,
    SystemAuditAction,
    TeacherShift,
} from "@prisma/client";
import { prisma } from "../../../lib/prisma.js";
import { getDhakaDateString } from "../attendance/attendance.utils.js";

function getLastNDhakaDates(days: number): Array<{ date: string; label: string }> {
    const result: Array<{ date: string; label: string }> = [];
    const now = Date.now();
    const weekdayFmt = new Intl.DateTimeFormat("en-US", {
        timeZone: "Asia/Dhaka",
        weekday: "short",
    });

    for (let i = days - 1; i >= 0; i--) {
        const d = new Date(now - i * 24 * 60 * 60 * 1000);
        const dateStr = getDhakaDateString(d);
        result.push({
            date: dateStr,
            label: weekdayFmt.format(d),
        });
    }
    return result;
}

const getExecutiveOverview = async () => {
    const today = getDhakaDateString();
    const startOfToday = new Date(`${today}T00:00:00.000Z`);
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const last7Dates = getLastNDhakaDates(7);
    const dateStrings7d = last7Dates.map((d) => d.date);

    const [
        currentSession,
        totalStudents,
        totalTeachers,
        teachersByShiftRaw,
        totalStaffUsers,
        activeStaffUsers,
        staffByRoleRaw,
        departments,
        activeStudentsByShift,
        studentsBySemesterShift,
        semestersRaw,
        lifecycleGroups,
        todaySessions,
        sessions7d,
        attendanceRecords7d,
        admissionsByStatusRaw,
        pendingAdmissionsDetail,
        anomaliesToday,
        deviceResetsLast7d,
        shiftOverridesLast7d,
        recentActivity,
        totalSubjects,
        roomsRaw,
        totalRoutines,
        resultBatchesRaw,
        semesterResultsByStatus,
        backlogsByStatus,
        pendingBacklogsByDeptRaw,
    ] = await Promise.all([
        prisma.academicSession.findFirst({
            where: { isCurrent: true },
            select: {
                id: true,
                name: true,
                startDate: true,
                endDate: true,
                isActive: true,
            },
        }),
        prisma.student.count(),
        prisma.teacher.count(),
        prisma.teacher.groupBy({
            by: ["shift"],
            _count: { _all: true },
        }),
        prisma.user.count({ where: { role: { not: Role.STUDENT } } }),
        prisma.user.count({ where: { role: { not: Role.STUDENT }, isActive: true } }),
        prisma.user.groupBy({
            by: ["role"],
            where: { role: { not: Role.STUDENT } },
            _count: { _all: true },
        }),
        prisma.department.findMany({
            where: { isActive: true },
            select: {
                id: true,
                name: true,
                code: true,
                head: {
                    select: {
                        user: { select: { name: true } },
                    },
                },
                morningCi: {
                    select: {
                        user: { select: { name: true } },
                    },
                },
                dayCi: {
                    select: {
                        user: { select: { name: true } },
                    },
                },
                _count: {
                    select: {
                        teachers: true,
                        subjects: true,
                    },
                },
            },
            orderBy: { code: "asc" },
        }),
        prisma.student.groupBy({
            by: ["departmentId", "shift"],
            where: { status: StudentStatus.ACTIVE },
            _count: { _all: true },
        }),
        prisma.student.groupBy({
            by: ["semesterId", "shift"],
            where: { status: StudentStatus.ACTIVE },
            _count: { _all: true },
        }),
        prisma.semester.findMany({
            orderBy: { number: "asc" },
            select: { id: true, name: true, number: true },
        }),
        prisma.student.groupBy({
            by: ["status"],
            _count: { _all: true },
        }),
        prisma.attendanceSession.findMany({
            where: { date: today },
            orderBy: { startedAt: "desc" },
            select: {
                id: true,
                status: true,
                shift: true,
                isExtraClass: true,
                startedAt: true,
                teacherId: true,
                conductedByTeacherId: true,
                teacher: { select: { user: { select: { name: true } } } },
                conductedByTeacher: { select: { user: { select: { name: true } } } },
                overrideRoom: { select: { buildingName: true, roomCode: true } },
                subjectAssignment: {
                    select: {
                        departmentId: true,
                        department: { select: { code: true } },
                        semester: { select: { number: true } },
                        subject: { select: { name: true, code: true } },
                    },
                },
                _count: { select: { attendanceRecords: true } },
            },
        }),
        prisma.attendanceSession.groupBy({
            by: ["date"],
            where: {
                date: { in: dateStrings7d },
                status: { not: AttendanceSessionStatus.CANCELLED },
            },
            _count: { _all: true },
        }),
        prisma.attendanceRecord.findMany({
            where: { date: { in: dateStrings7d } },
            select: {
                date: true,
                shift: true,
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
        prisma.admission.groupBy({
            by: ["status"],
            _count: { _all: true },
        }),
        prisma.admission.findMany({
            where: { status: AdmissionStatus.PENDING },
            select: { isFeeVerified: true, isDocumentVerified: true },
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
            take: 12,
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
        prisma.subject.count({ where: { isActive: true } }),
        prisma.room.findMany({
            select: {
                id: true,
                buildingName: true,
                capacity: true,
                isActive: true,
                _count: { select: { routines: true } },
            },
        }),
        prisma.classRoutine.count({ where: { isActive: true } }),
        prisma.resultBatch.findMany({
            orderBy: { createdAt: "desc" },
            select: {
                id: true,
                examName: true,
                publishStatus: true,
                publishedAt: true,
                department: { select: { code: true } },
                semester: { select: { name: true } },
                _count: { select: { semesterResults: true } },
            },
        }),
        prisma.semesterResult.groupBy({
            by: ["status"],
            where: { batch: { publishStatus: ResultPublishStatus.PUBLISHED } },
            _count: { _all: true },
        }),
        prisma.referredBacklog.groupBy({
            by: ["status"],
            _count: { _all: true },
        }),
        prisma.referredBacklog.findMany({
            where: { status: BacklogStatus.PENDING },
            select: {
                student: { select: { departmentId: true } },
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

    // Teachers by shift
    const teachersByShift = { morning: 0, day: 0, both: 0 };
    for (const row of teachersByShiftRaw) {
        if (row.shift === TeacherShift.MORNING) teachersByShift.morning = row._count._all;
        else if (row.shift === TeacherShift.DAY) teachersByShift.day = row._count._all;
        else teachersByShift.both = row._count._all;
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

    // Today's sessions summary & per-department session counts
    const deptSessionsMap = new Map<string, { total: number; active: number }>();
    for (const s of todaySessions) {
        const dId = s.subjectAssignment.departmentId;
        const curr = deptSessionsMap.get(dId) ?? { total: 0, active: 0 };
        curr.total += 1;
        if (s.status === AttendanceSessionStatus.ACTIVE) curr.active += 1;
        deptSessionsMap.set(dId, curr);
    }

    const sessionsSummary = {
        total: todaySessions.length,
        active: todaySessions.filter((s) => s.status === AttendanceSessionStatus.ACTIVE).length,
        paused: todaySessions.filter((s) => s.status === AttendanceSessionStatus.PAUSED).length,
        ended: todaySessions.filter((s) => s.status === AttendanceSessionStatus.ENDED).length,
        cancelled: todaySessions.filter((s) => s.status === AttendanceSessionStatus.CANCELLED).length,
        proxy: todaySessions.filter(
            (s) => s.conductedByTeacherId !== null && s.conductedByTeacherId !== s.teacherId
        ).length,
        extraClass: todaySessions.filter((s) => s.isExtraClass).length,
    };

    // Live / recent sessions today (ACTIVE first, then most recent)
    const sortedSessions = [...todaySessions].sort((a, b) => {
        const aActive = a.status === AttendanceSessionStatus.ACTIVE ? 0 : 1;
        const bActive = b.status === AttendanceSessionStatus.ACTIVE ? 0 : 1;
        if (aActive !== bActive) return aActive - bActive;
        return b.startedAt.getTime() - a.startedAt.getTime();
    });

    const liveSessions = sortedSessions.slice(0, 8).map((s) => ({
        id: s.id,
        subjectName: s.subjectAssignment.subject.name,
        subjectCode: s.subjectAssignment.subject.code,
        departmentCode: s.subjectAssignment.department.code,
        semesterNumber: s.subjectAssignment.semester.number,
        shift: s.shift,
        teacherName: s.teacher.user.name,
        conductedByName: s.conductedByTeacher?.user.name ?? null,
        isProxy:
            s.conductedByTeacherId !== null && s.conductedByTeacherId !== s.teacherId,
        roomLabel: s.overrideRoom
            ? `${s.overrideRoom.buildingName} · ${s.overrideRoom.roomCode}`
            : null,
        status: s.status,
        markedCount: s._count.attendanceRecords,
        startedAt: s.startedAt.toISOString(),
    }));

    // 7-day weighted attendance & today's shift/department attendance
    const dayAttMap = new Map<string, { total: number; present: number }>();
    const deptAttMap = new Map<string, { total: number; present: number }>();
    let todayMorningTotal = 0;
    let todayMorningPresent = 0;
    let todayDayTotal = 0;
    let todayDayPresent = 0;

    for (const rec of attendanceRecords7d) {
        if (rec.session?.status === AttendanceSessionStatus.CANCELLED) continue;
        if (rec.subjectAssignment.semester.number === 8) continue;

        const weight = rec.session?.periodCount ?? 1;
        const isPresent =
            rec.status === AttendanceStatus.PRESENT ||
            rec.status === AttendanceStatus.LATE;

        const dayBucket = dayAttMap.get(rec.date) ?? { total: 0, present: 0 };
        dayBucket.total += weight;
        if (isPresent) dayBucket.present += weight;
        dayAttMap.set(rec.date, dayBucket);

        if (rec.date === today) {
            if (rec.shift === Shift.DAY) {
                todayDayTotal += weight;
                if (isPresent) todayDayPresent += weight;
            } else {
                todayMorningTotal += weight;
                if (isPresent) todayMorningPresent += weight;
            }

            const deptId = rec.subjectAssignment.departmentId;
            const current = deptAttMap.get(deptId) ?? { total: 0, present: 0 };
            current.total += weight;
            if (isPresent) current.present += weight;
            deptAttMap.set(deptId, current);
        }
    }

    const todayBucket = dayAttMap.get(today) ?? { total: 0, present: 0 };
    const todayAttendanceRate =
        todayBucket.total > 0
            ? Math.round((todayBucket.present / todayBucket.total) * 100)
            : 0;
    const morningAttendanceRate =
        todayMorningTotal > 0
            ? Math.round((todayMorningPresent / todayMorningTotal) * 100)
            : 0;
    const dayAttendanceRate =
        todayDayTotal > 0
            ? Math.round((todayDayPresent / todayDayTotal) * 100)
            : 0;

    const sessions7dMap = new Map(sessions7d.map((s) => [s.date, s._count._all]));
    const attendanceTrend7d = last7Dates.map(({ date, label }) => {
        const bucket = dayAttMap.get(date) ?? { total: 0, present: 0 };
        return {
            date,
            label,
            rate: bucket.total > 0 ? Math.round((bucket.present / bucket.total) * 100) : 0,
            sessionsCount: sessions7dMap.get(date) ?? 0,
            presentCount: bucket.present,
            totalCount: bucket.total,
        };
    });

    // Pending backlogs per department
    const deptBacklogMap = new Map<string, number>();
    for (const b of pendingBacklogsByDeptRaw) {
        const dId = b.student.departmentId;
        deptBacklogMap.set(dId, (deptBacklogMap.get(dId) ?? 0) + 1);
    }

    // Department-wise summary
    let departmentsWithHead = 0;
    const departmentSummary = departments.map((dept) => {
        if (dept.head) departmentsWithHead += 1;

        const morningCount =
            activeStudentsByShift.find(
                (r) => r.departmentId === dept.id && r.shift === Shift.MORNING
            )?._count._all ?? 0;
        const dayCount =
            activeStudentsByShift.find(
                (r) => r.departmentId === dept.id && r.shift === Shift.DAY
            )?._count._all ?? 0;
        const activeStudents = morningCount + dayCount;
        const att = deptAttMap.get(dept.id);
        const attendanceRate =
            att && att.total > 0 ? Math.round((att.present / att.total) * 100) : 0;
        const deptSessions = deptSessionsMap.get(dept.id) ?? { total: 0, active: 0 };
        const teacherCount = dept._count.teachers;

        return {
            id: dept.id,
            name: dept.name,
            code: dept.code,
            headName: dept.head?.user.name ?? null,
            morningCiName: dept.morningCi?.user.name ?? null,
            dayCiName: dept.dayCi?.user.name ?? null,
            activeStudents,
            morningStudents: morningCount,
            dayStudents: dayCount,
            teacherCount,
            subjectCount: dept._count.subjects,
            studentTeacherRatio:
                teacherCount > 0 ? Math.round(activeStudents / teacherCount) : 0,
            todayAttendanceRate: attendanceRate,
            sessionsToday: deptSessions.total,
            activeSessionsNow: deptSessions.active,
            pendingBacklogs: deptBacklogMap.get(dept.id) ?? 0,
        };
    });

    // Semester distribution
    const semesterDistribution = semestersRaw.map((sem) => {
        const morning =
            studentsBySemesterShift.find(
                (r) => r.semesterId === sem.id && r.shift === Shift.MORNING
            )?._count._all ?? 0;
        const day =
            studentsBySemesterShift.find(
                (r) => r.semesterId === sem.id && r.shift === Shift.DAY
            )?._count._all ?? 0;
        return {
            id: sem.id,
            number: sem.number,
            name: sem.name,
            totalStudents: morning + day,
            morningStudents: morning,
            dayStudents: day,
        };
    });

    // Admissions pipeline
    const admissions = {
        total: 0,
        pending: 0,
        confirmed: 0,
        rejected: 0,
        feeVerifiedPending: pendingAdmissionsDetail.filter((a) => a.isFeeVerified).length,
        docVerifiedPending: pendingAdmissionsDetail.filter((a) => a.isDocumentVerified).length,
    };
    for (const row of admissionsByStatusRaw) {
        const count = row._count._all;
        admissions.total += count;
        if (row.status === AdmissionStatus.PENDING) admissions.pending = count;
        if (row.status === AdmissionStatus.CONFIRMED) admissions.confirmed = count;
        if (row.status === AdmissionStatus.REJECTED) admissions.rejected = count;
    }

    // Academics: BTEB Results & Backlogs
    const resultBreakdown = {
        passed: 0,
        referred: 0,
        dropped: 0,
        withheld: 0,
        absent: 0,
        expelled: 0,
    };
    let totalPublishedResults = 0;
    for (const row of semesterResultsByStatus) {
        const c = row._count._all;
        totalPublishedResults += c;
        if (row.status === ResultStatus.PASSED) resultBreakdown.passed = c;
        else if (row.status === ResultStatus.REFERRED) resultBreakdown.referred = c;
        else if (row.status === ResultStatus.DROPPED) resultBreakdown.dropped = c;
        else if (row.status === ResultStatus.WITHHELD) resultBreakdown.withheld = c;
        else if (row.status === ResultStatus.ABSENT) resultBreakdown.absent = c;
        else if (row.status === ResultStatus.EXPELLED) resultBreakdown.expelled = c;
    }

    const pendingBacklogs =
        backlogsByStatus.find((b) => b.status === BacklogStatus.PENDING)?._count._all ?? 0;
    const clearedBacklogs =
        backlogsByStatus.find((b) => b.status === BacklogStatus.CLEARED)?._count._all ?? 0;

    const academics = {
        totalResultBatches: resultBatchesRaw.length,
        publishedBatches: resultBatchesRaw.filter(
            (b) => b.publishStatus === ResultPublishStatus.PUBLISHED
        ).length,
        draftBatches: resultBatchesRaw.filter(
            (b) => b.publishStatus === ResultPublishStatus.DRAFT
        ).length,
        passRate:
            totalPublishedResults > 0
                ? Math.round((resultBreakdown.passed / totalPublishedResults) * 100)
                : 0,
        totalPublishedResults,
        resultBreakdown,
        pendingBacklogs,
        clearedBacklogs,
        recentBatches: resultBatchesRaw.slice(0, 5).map((b) => ({
            id: b.id,
            examName: b.examName,
            departmentCode: b.department.code,
            semesterName: b.semester.name,
            publishStatus: b.publishStatus,
            totalResults: b._count.semesterResults,
            publishedAt: b.publishedAt ? b.publishedAt.toISOString() : null,
        })),
    };

    // Infrastructure: buildings & rooms
    const buildingMap = new Map<
        string,
        {
            buildingName: string;
            roomCount: number;
            activeRooms: number;
            totalCapacity: number;
            scheduledSlots: number;
        }
    >();
    let activeRooms = 0;
    let totalRoomCapacity = 0;

    for (const room of roomsRaw) {
        if (room.isActive) activeRooms += 1;
        totalRoomCapacity += room.capacity ?? 0;
        const key = room.buildingName || "Unassigned";
        const curr = buildingMap.get(key) ?? {
            buildingName: key,
            roomCount: 0,
            activeRooms: 0,
            totalCapacity: 0,
            scheduledSlots: 0,
        };
        curr.roomCount += 1;
        if (room.isActive) curr.activeRooms += 1;
        curr.totalCapacity += room.capacity ?? 0;
        curr.scheduledSlots += room._count.routines;
        buildingMap.set(key, curr);
    }

    const infrastructure = {
        totalRooms: roomsRaw.length,
        activeRooms,
        totalRoomCapacity,
        totalRoutines,
        buildings: Array.from(buildingMap.values()).sort(
            (a, b) => b.roomCount - a.roomCount
        ),
    };

    const staffByRole = staffByRoleRaw
        .map((r) => ({ role: r.role, count: r._count._all }))
        .sort((a, b) => b.count - a.count);

    const anomalyTotalToday = anomaliesToday.reduce(
        (sum, item) => sum + item._count._all,
        0
    );

    return {
        date: today,
        currentSession: currentSession
            ? {
                  id: currentSession.id,
                  name: currentSession.name,
                  startDate: currentSession.startDate.toISOString(),
                  endDate: currentSession.endDate.toISOString(),
                  isActive: currentSession.isActive,
              }
            : null,
        snapshot: {
            totalStudents,
            totalActiveStudents: morningStudents + dayStudents,
            morningStudents,
            dayStudents,
            totalTeachers,
            teachersByShift,
            totalStaff: totalStaffUsers,
            activeStaff: activeStaffUsers,
            totalDepartments: departments.length,
            departmentsWithHead,
            totalSubjects,
            todayAttendanceRate,
            morningAttendanceRate,
            dayAttendanceRate,
            sessions: sessionsSummary,
        },
        attendanceTrend7d,
        liveSessions,
        departmentSummary,
        semesterDistribution,
        academics,
        admissions,
        infrastructure,
        staffByRole,
        riskSignals: {
            pendingAdmissions: admissions.pending,
            anomalyTotalToday,
            anomaliesByReason: anomaliesToday.map((a) => ({
                reason: a.reason,
                count: a._count._all,
            })),
            deviceResetsLast7d,
            shiftOverridesLast7d,
            departmentsWithoutHead: departments.length - departmentsWithHead,
        },
        lifecycle,
        recentActivity,
    };
};

export const executiveDashboardService = {
    getExecutiveOverview,
};
