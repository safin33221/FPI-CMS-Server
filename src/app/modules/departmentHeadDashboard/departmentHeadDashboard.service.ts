import { StudentStatus, Weekday } from "@prisma/client";
import { prisma } from "../../../lib/prisma.js";
import AppError from "../../error/AppError.js";
import httpCode from "../../utils/httpStatus.js";

const WEEKDAY_ORDER: Weekday[] = [
    Weekday.SATURDAY,
    Weekday.SUNDAY,
    Weekday.MONDAY,
    Weekday.TUESDAY,
    Weekday.WEDNESDAY,
    Weekday.THURSDAY,
    Weekday.FRIDAY,
];

const getDepartmentHeadOverview = async (userId: string) => {
    // Resolve teacher & department (prefer headedDepartment, fallback to teacher.department)
    const teacher = await prisma.teacher.findUnique({
        where: { userId },
        include: {
            headedDepartment: true,
            department: true,
        },
    });

    const department = teacher?.headedDepartment ?? teacher?.department ?? null;

    if (!department) {
        throw new AppError(
            httpCode.NOT_FOUND,
            "No department associated with this Department Head account"
        );
    }

    const departmentId = department.id;

    const [
        currentSession,
        totalStudents,
        activeStudents,
        pendingStudents,
        teachersRaw,
        totalSubjects,
        subjectAssignmentsRaw,
        semestersRaw,
        routinesRaw,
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
        prisma.student.count({ where: { departmentId } }),
        prisma.student.count({
            where: { departmentId, status: StudentStatus.ACTIVE },
        }),
        prisma.student.count({
            where: { departmentId, status: StudentStatus.PENDING_ACTIVATION },
        }),
        prisma.teacher.findMany({
            where: { departmentId },
            include: {
                user: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                        isActive: true,
                    },
                },
                _count: {
                    select: {
                        teachingAssignments: { where: { isActive: true } },
                        routines: { where: { isActive: true } },
                    },
                },
            },
            orderBy: { user: { name: "asc" } },
        }),
        prisma.subject.count({ where: { departmentId, isActive: true } }),
        prisma.subjectAssignment.findMany({
            where: { departmentId, isActive: true },
            include: {
                _count: {
                    select: {
                        teachingAssignments: { where: { isActive: true } },
                        routines: { where: { isActive: true } },
                    },
                },
            },
        }),
        prisma.semester.findMany({
            orderBy: { number: "asc" },
            include: {
                students: {
                    where: { departmentId },
                    select: { id: true, status: true },
                },
                subjectAssignments: {
                    where: { departmentId, isActive: true },
                    select: { id: true },
                },
            },
        }),
        prisma.classRoutine.findMany({
            where: {
                isActive: true,
                subjectAssignment: { departmentId },
            },
            include: {
                subjectAssignment: {
                    include: {
                        subject: { select: { code: true, name: true } },
                        semester: { select: { name: true, number: true } },
                    },
                },
                teacher: {
                    include: { user: { select: { name: true } } },
                },
                room: {
                    select: { roomCode: true, buildingName: true },
                },
            },
            orderBy: { createdAt: "desc" },
        }),
        prisma.student.findMany({
            where: { departmentId },
            take: 6,
            orderBy: { createdAt: "desc" },
            include: {
                semester: { select: { name: true, number: true } },
            },
        }),
    ]);

    const unassignedSubjectsCount = subjectAssignmentsRaw.filter(
        (sa) => sa._count.teachingAssignments === 0
    ).length;

    const weekdayCountMap = new Map<Weekday, number>();
    for (const day of WEEKDAY_ORDER) {
        weekdayCountMap.set(day, 0);
    }
    for (const r of routinesRaw) {
        weekdayCountMap.set(r.day, (weekdayCountMap.get(r.day) ?? 0) + 1);
    }

    return {
        department: {
            id: department.id,
            name: department.name,
            code: department.code,
            description: department.description,
            isActive: department.isActive,
        },
        currentSession,
        kpis: {
            totalStudents,
            activeStudents,
            pendingStudents,
            totalTeachers: teachersRaw.length,
            totalSubjects,
            totalCurriculumAssignments: subjectAssignmentsRaw.length,
            unassignedSubjectsCount,
            totalRoutineSlots: routinesRaw.length,
        },
        semesterBreakdown: semestersRaw.map((sem) => ({
            id: sem.id,
            name: sem.name,
            number: sem.number,
            studentCount: sem.students.length,
            activeStudentCount: sem.students.filter(
                (s) => s.status === StudentStatus.ACTIVE
            ).length,
            subjectCount: sem.subjectAssignments.length,
        })),
        teacherWorkload: teachersRaw.map((t) => ({
            id: t.id,
            teacherId: t.teacherId,
            name: t.user.name,
            email: t.user.email,
            designation: t.designation,
            isActive: t.user.isActive,
            assignedSubjectsCount: t._count.teachingAssignments,
            weeklyRoutineSlots: t._count.routines,
        })),
        weeklyRoutineCoverage: WEEKDAY_ORDER.map((day) => ({
            day,
            slots: weekdayCountMap.get(day) ?? 0,
        })),
        recentStudents: recentStudentsRaw.map((s) => ({
            id: s.id,
            name: s.name,
            roll: s.roll,
            registrationNo: s.registrationNo,
            status: s.status,
            semesterName: s.semester.name,
            createdAt: s.createdAt,
        })),
        recentRoutines: routinesRaw.slice(0, 6).map((r) => ({
            id: r.id,
            day: r.day,
            startTime: r.startTime,
            endTime: r.endTime,
            subjectCode: r.subjectAssignment.subject.code,
            subjectName: r.subjectAssignment.subject.name,
            semesterName: r.subjectAssignment.semester.name,
            teacherName: r.teacher.user.name,
            roomCode: r.room.roomCode,
            buildingName: r.room.buildingName,
        })),
    };
};

export const departmentHeadDashboardService = {
    getDepartmentHeadOverview,
};
