import { AttendanceStatus, ExamType, Shift, StudentStatus, TeacherShift, Weekday } from "@prisma/client";
import { prisma } from "../../../lib/prisma.js";
import AppError from "../../error/AppError.js";
import httpCode from "../../utils/httpStatus.js";
import { INACTIVE_STUDENT_STATUSES } from "../../utils/studentStatus.js";
import {
    assertTeacherShiftAccess,
    getDhakaWeekday,
    resolveTeacherAllowedShifts,
    resolveTeacherQueryShiftFilter,
} from "../../utils/timeAndShift.js";

const WEEKDAY_ORDER: Weekday[] = [
    Weekday.SATURDAY,
    Weekday.SUNDAY,
    Weekday.MONDAY,
    Weekday.TUESDAY,
    Weekday.WEDNESDAY,
    Weekday.THURSDAY,
    Weekday.FRIDAY,
];

const resolveTeacherProfile = async (userId: string) => {
    const teacher = await prisma.teacher.findUnique({
        where: { userId },
        include: {
            user: {
                select: {
                    id: true,
                    name: true,
                    email: true,
                    loginId: true,
                    phone: true,
                    profileImage: true,
                },
            },
            department: {
                select: {
                    id: true,
                    name: true,
                    code: true,
                },
            },
        },
    });

    if (!teacher) {
        throw new AppError(httpCode.NOT_FOUND, "Teacher profile not found");
    }

    return teacher;
};

const getTeacherSubjectAssignments = async (
    teacherId: string,
    teacherShift: TeacherShift,
    requestedShift?: Shift
) => {
    const shiftFilter = resolveTeacherQueryShiftFilter(teacherShift, requestedShift);
    const shiftWhere = shiftFilter.shift ? { shift: shiftFilter.shift } : {};
    const currentSession = await prisma.academicSession.findFirst({
        where: { isCurrent: true, isActive: true },
        select: { id: true },
    });
    const sessionWhere = currentSession ? { academicSessionId: currentSession.id } : {};

    const [teachingAssignments, routines] = await Promise.all([
        prisma.teachingAssignment.findMany({
            where: { teacherId, isActive: true, ...shiftWhere },
            include: {
                academicSession: {
                    select: { id: true, name: true, isCurrent: true },
                },
                subjectAssignment: {
                    include: {
                        subject: true,
                        department: { select: { id: true, name: true, code: true } },
                        semester: { select: { id: true, name: true, number: true } },
                    },
                },
            },
            orderBy: { createdAt: "desc" },
        }),
        prisma.classRoutine.findMany({
            where: { teacherId, isActive: true, ...shiftWhere, ...sessionWhere },
            include: {
                room: true,
                academicSession: {
                    select: { id: true, name: true, isCurrent: true },
                },
                subjectAssignment: {
                    include: {
                        subject: true,
                        department: { select: { id: true, name: true, code: true } },
                        semester: { select: { id: true, name: true, number: true } },
                    },
                },
            },
            orderBy: [{ day: "asc" }, { startTime: "asc" }],
        }),
    ]);

    const map = new Map<
        string,
        {
            subjectAssignmentId: string;
            shift: Shift;
            subject: (typeof teachingAssignments)[number]["subjectAssignment"]["subject"];
            department: (typeof teachingAssignments)[number]["subjectAssignment"]["department"];
            semester: (typeof teachingAssignments)[number]["subjectAssignment"]["semester"];
            academicSession: { id: string; name: string; isCurrent: boolean } | null;
            routines: Array<{
                id: string;
                day: Weekday;
                shift: Shift;
                startTime: string;
                endTime: string;
                roomCode: string;
                buildingName: string | null;
            }>;
        }
    >();

    for (const ta of teachingAssignments) {
        const sa = ta.subjectAssignment;
        if (!sa.isActive) continue;
        const key = `${sa.id}::${ta.shift}`;
        map.set(key, {
            subjectAssignmentId: sa.id,
            shift: ta.shift,
            subject: sa.subject,
            department: sa.department,
            semester: sa.semester,
            academicSession: ta.academicSession ?? null,
            routines: [],
        });
    }

    for (const r of routines) {
        const sa = r.subjectAssignment;
        if (!sa.isActive) continue;
        const key = `${sa.id}::${r.shift}`;
        const existing = map.get(key);
        const slot = {
            id: r.id,
            day: r.day,
            shift: r.shift,
            startTime: r.startTime,
            endTime: r.endTime,
            roomCode: r.room.roomCode,
            buildingName: r.room.buildingName,
        };
        if (existing) {
            existing.routines.push(slot);
            if (!existing.academicSession && r.academicSession) {
                existing.academicSession = r.academicSession;
            }
        } else {
            map.set(key, {
                subjectAssignmentId: sa.id,
                shift: r.shift,
                subject: sa.subject,
                department: sa.department,
                semester: sa.semester,
                academicSession: r.academicSession ?? null,
                routines: [slot],
            });
        }
    }

    return { items: Array.from(map.values()), routines };
};

const assertTeacherAssignedToClass = async (
    teacherId: string,
    teacherShift: TeacherShift,
    subjectAssignmentId: string,
    requestedShift?: Shift
) => {
    const teacherAllowedShifts = resolveTeacherAllowedShifts(teacherShift);
    if (requestedShift) {
        assertTeacherShiftAccess(
            teacherShift,
            requestedShift,
            "access class data for another shift"
        );
    }

    const [teachingAssignments, routines, subjectAssignment] = await Promise.all([
        prisma.teachingAssignment.findMany({
            where: {
                teacherId,
                subjectAssignmentId,
                isActive: true,
                shift: { in: teacherAllowedShifts },
            },
            select: { shift: true },
        }),
        prisma.classRoutine.findMany({
            where: {
                teacherId,
                subjectAssignmentId,
                isActive: true,
                shift: { in: teacherAllowedShifts },
            },
            select: { shift: true },
        }),
        prisma.subjectAssignment.findUnique({
            where: { id: subjectAssignmentId },
            include: {
                subject: true,
                department: { select: { id: true, name: true, code: true } },
                semester: { select: { id: true, name: true, number: true } },
            },
        }),
    ]);

    if (!subjectAssignment) {
        throw new AppError(httpCode.NOT_FOUND, "Subject assignment not found");
    }

    const assignedShifts = Array.from(
        new Set<Shift>([
            ...teachingAssignments.map((ta) => ta.shift),
            ...routines.map((r) => r.shift),
        ])
    );

    if (assignedShifts.length === 0) {
        throw new AppError(
            httpCode.FORBIDDEN,
            "You are not assigned to teach this class"
        );
    }

    if (requestedShift && !assignedShifts.includes(requestedShift)) {
        throw new AppError(
            httpCode.FORBIDDEN,
            `Shift isolation violation: You are not assigned to teach this class in ${requestedShift} shift`
        );
    }

    const effectiveShifts = requestedShift ? [requestedShift] : assignedShifts;

    return { subjectAssignment, allowedShifts: effectiveShifts };
};

const getTeacherOverview = async (userId: string, requestedShift?: Shift) => {
    const teacher = await resolveTeacherProfile(userId);
    const currentSession = await prisma.academicSession.findFirst({
        where: { isCurrent: true },
        select: { id: true, name: true, startDate: true, endDate: true, isCurrent: true },
    });

    const { items: classes, routines } = await getTeacherSubjectAssignments(
        teacher.id,
        teacher.shift,
        requestedShift
    );

    // Count students per (departmentId, semesterId, shift)
    const cohortKeys = Array.from(
        new Set(classes.map((c) => `${c.department.id}::${c.semester.id}::${c.shift}`))
    );

    const cohortStudentCounts = new Map<string, number>();
    await Promise.all(
        cohortKeys.map(async (key) => {
            const [departmentId, semesterId, shift] = key.split("::");
            if (!departmentId || !semesterId || !shift) return;
            const count = await prisma.student.count({
                where: {
                    departmentId,
                    semesterId,
                    shift: shift as Shift,
                    status: { notIn: INACTIVE_STUDENT_STATUSES },
                },
            });
            cohortStudentCounts.set(key, count);
        })
    );

    let totalStudents = 0;
    for (const count of cohortStudentCounts.values()) {
        totalStudents += count;
    }

    const todayWeekday = getDhakaWeekday();
    const todaysClasses = routines
        .filter((r) => r.day === todayWeekday)
        .sort((a, b) => a.startTime.localeCompare(b.startTime))
        .map((r) => ({
            id: r.id,
            subjectAssignmentId: r.subjectAssignmentId,
            subjectCode: r.subjectAssignment.subject.code,
            subjectName: r.subjectAssignment.subject.name,
            departmentName: r.subjectAssignment.department.name,
            semesterName: r.subjectAssignment.semester.name,
            semesterNumber: r.subjectAssignment.semester.number,
            roomCode: r.room.roomCode,
            buildingName: r.room.buildingName,
            startTime: r.startTime,
            endTime: r.endTime,
            day: r.day,
            shift: r.shift,
        }));

    const weeklyCoverage = WEEKDAY_ORDER.map((day) => ({
        day,
        slots: routines.filter((r) => r.day === day).length,
    }));

    const [attendanceCount, marksCount, recentAttendanceRaw] = await Promise.all([
        prisma.attendanceRecord.count({ where: { teacherId: teacher.id } }),
        prisma.studentMark.count({ where: { teacherId: teacher.id } }),
        prisma.attendanceRecord.groupBy({
            by: ["subjectAssignmentId", "date"],
            where: { teacherId: teacher.id },
            _count: { _all: true },
            orderBy: { date: "desc" },
            take: 5,
        }),
    ]);

    const classMap = new Map(classes.map((c) => [c.subjectAssignmentId, c]));
    const recentAttendance = await Promise.all(
        recentAttendanceRaw.map(async (item) => {
            const cls = classMap.get(item.subjectAssignmentId);
            const [present, absent, late] = await Promise.all([
                prisma.attendanceRecord.count({
                    where: {
                        teacherId: teacher.id,
                        subjectAssignmentId: item.subjectAssignmentId,
                        date: item.date,
                        status: AttendanceStatus.PRESENT,
                    },
                }),
                prisma.attendanceRecord.count({
                    where: {
                        teacherId: teacher.id,
                        subjectAssignmentId: item.subjectAssignmentId,
                        date: item.date,
                        status: AttendanceStatus.ABSENT,
                    },
                }),
                prisma.attendanceRecord.count({
                    where: {
                        teacherId: teacher.id,
                        subjectAssignmentId: item.subjectAssignmentId,
                        date: item.date,
                        status: AttendanceStatus.LATE,
                    },
                }),
            ]);
            return {
                subjectAssignmentId: item.subjectAssignmentId,
                subjectCode: cls?.subject.code ?? "",
                subjectName: cls?.subject.name ?? "Class",
                semesterName: cls?.semester.name ?? "",
                date: item.date,
                total: item._count._all,
                present,
                absent,
                late,
            };
        })
    );

    const assignedClasses = classes.map((c) => ({
        subjectAssignmentId: c.subjectAssignmentId,
        shift: c.shift,
        subjectCode: c.subject.code,
        subjectName: c.subject.name,
        credit: c.subject.credit ? Number(c.subject.credit) : null,
        departmentName: c.department.name,
        departmentCode: c.department.code,
        semesterName: c.semester.name,
        semesterNumber: c.semester.number,
        studentCount:
            cohortStudentCounts.get(`${c.department.id}::${c.semester.id}::${c.shift}`) ?? 0,
        weeklySlotsCount: c.routines.length,
    }));

    return {
        teacher: {
            id: teacher.id,
            teacherId: teacher.teacherId,
            name: teacher.user.name,
            email: teacher.user.email,
            designation: teacher.designation,
            qualification: teacher.qualification,
            shift: teacher.shift,
            profileImage: teacher.user.profileImage,
            department: teacher.department,
        },
        currentSession,
        todayWeekday,
        kpis: {
            assignedSubjects: classes.length,
            totalStudents,
            weeklyClasses: routines.length,
            todaysClasses: todaysClasses.length,
            attendanceRecordsCount: attendanceCount,
            marksEntriesCount: marksCount,
        },
        todaysClasses,
        assignedClasses,
        weeklyCoverage,
        recentAttendance,
    };
};

const getTeacherClasses = async (userId: string, requestedShift?: Shift) => {
    const teacher = await resolveTeacherProfile(userId);
    const { items } = await getTeacherSubjectAssignments(
        teacher.id,
        teacher.shift,
        requestedShift
    );

    const enriched = await Promise.all(
        items.map(async (cls) => {
            const [studentCount, attendanceDates, marksCount] = await Promise.all([
                prisma.student.count({
                    where: {
                        departmentId: cls.department.id,
                        semesterId: cls.semester.id,
                        shift: cls.shift,
                        status: { notIn: INACTIVE_STUDENT_STATUSES },
                    },
                }),
                prisma.attendanceRecord.groupBy({
                    by: ["date"],
                    where: {
                        teacherId: teacher.id,
                        subjectAssignmentId: cls.subjectAssignmentId,
                        shift: cls.shift,
                    },
                }),
                prisma.studentMark.count({
                    where: {
                        teacherId: teacher.id,
                        subjectAssignmentId: cls.subjectAssignmentId,
                    },
                }),
            ]);

            return {
                subjectAssignmentId: cls.subjectAssignmentId,
                shift: cls.shift,
                subject: {
                    ...cls.subject,
                    credit: cls.subject.credit ? Number(cls.subject.credit) : null,
                },
                department: cls.department,
                semester: cls.semester,
                academicSession: cls.academicSession,
                routines: cls.routines,
                studentCount,
                attendanceSessionsCount: attendanceDates.length,
                marksEntriesCount: marksCount,
            };
        })
    );

    return enriched;
};

const getClassStudents = async (
    userId: string,
    subjectAssignmentId: string,
    requestedShift?: Shift
) => {
    const teacher = await resolveTeacherProfile(userId);
    const { subjectAssignment, allowedShifts } = await assertTeacherAssignedToClass(
        teacher.id,
        teacher.shift,
        subjectAssignmentId,
        requestedShift
    );

    const students = await prisma.student.findMany({
        where: {
            departmentId: subjectAssignment.departmentId,
            semesterId: subjectAssignment.semesterId,
            shift: { in: allowedShifts },
            status: { notIn: INACTIVE_STUDENT_STATUSES },
        },
        select: {
            id: true,
            name: true,
            roll: true,
            registrationNo: true,
            session: true,
            batch: true,
            phone: true,
            shift: true,
            status: true,
            user: {
                select: {
                    email: true,
                    profileImage: true,
                },
            },
        },
        orderBy: [{ roll: "asc" }, { name: "asc" }],
    });

    return {
        subjectAssignment: {
            id: subjectAssignment.id,
            subject: {
                ...subjectAssignment.subject,
                credit: subjectAssignment.subject.credit
                    ? Number(subjectAssignment.subject.credit)
                    : null,
            },
            department: subjectAssignment.department,
            semester: subjectAssignment.semester,
        },
        students,
    };
};

const getAttendanceSheet = async (
    userId: string,
    subjectAssignmentId: string,
    date: string,
    requestedShift?: Shift
) => {
    const teacher = await resolveTeacherProfile(userId);
    const { subjectAssignment, allowedShifts } = await assertTeacherAssignedToClass(
        teacher.id,
        teacher.shift,
        subjectAssignmentId,
        requestedShift
    );

    const [students, existingRecords, historyRaw] = await Promise.all([
        prisma.student.findMany({
            where: {
                departmentId: subjectAssignment.departmentId,
                semesterId: subjectAssignment.semesterId,
                shift: { in: allowedShifts },
                status: { notIn: INACTIVE_STUDENT_STATUSES },
            },
            select: {
                id: true,
                name: true,
                roll: true,
                registrationNo: true,
                session: true,
                shift: true,
                status: true,
            },
            orderBy: [{ roll: "asc" }, { name: "asc" }],
        }),
        prisma.attendanceRecord.findMany({
            where: {
                subjectAssignmentId,
                shift: { in: allowedShifts },
                date,
            },
        }),
        prisma.attendanceRecord.groupBy({
            by: ["date"],
            where: {
                teacherId: teacher.id,
                subjectAssignmentId,
                shift: { in: allowedShifts },
            },
            _count: { _all: true },
            orderBy: { date: "desc" },
            take: 10,
        }),
    ]);

    const recordMap = new Map(existingRecords.map((r) => [r.studentId, r]));

    return {
        subjectAssignmentId,
        date,
        isSaved: existingRecords.length > 0,
        students: students.map((s) => {
            const rec = recordMap.get(s.id);
            return {
                ...s,
                status: rec?.status ?? AttendanceStatus.PRESENT,
                remarks: rec?.remarks ?? "",
            };
        }),
        recentDates: historyRaw.map((h) => ({
            date: h.date,
            count: h._count._all,
        })),
    };
};

const saveAttendance = async (
    userId: string,
    payload: {
        subjectAssignmentId: string;
        date: string;
        records: Array<{
            studentId: string;
            status: AttendanceStatus;
            remarks?: string;
        }>;
    }
) => {
    if (!payload.subjectAssignmentId || !payload.date || !Array.isArray(payload.records)) {
        throw new AppError(
            httpCode.BAD_REQUEST,
            "subjectAssignmentId, date and records are required"
        );
    }

    const teacher = await resolveTeacherProfile(userId);
    const { allowedShifts } = await assertTeacherAssignedToClass(
        teacher.id,
        teacher.shift,
        payload.subjectAssignmentId
    );

    const studentIds = payload.records.map((r) => r.studentId);
    const students = await prisma.student.findMany({
        where: { id: { in: studentIds } },
        select: { id: true, shift: true },
    });
    const studentShiftMap = new Map(students.map((s) => [s.id, s.shift]));

    for (const s of students) {
        assertTeacherShiftAccess(
            teacher.shift,
            s.shift,
            "mark attendance for students in another shift"
        );
        if (!allowedShifts.includes(s.shift)) {
            throw new AppError(
                httpCode.FORBIDDEN,
                `Shift isolation violation: You are not assigned to teach this subject in ${s.shift} shift`
            );
        }
    }

    const currentSession = await prisma.academicSession.findFirst({
        where: { isCurrent: true },
        select: { id: true },
    });

    await prisma.$transaction(
        payload.records.map((rec) => {
            const studentShift = studentShiftMap.get(rec.studentId) ?? Shift.MORNING;
            return prisma.attendanceRecord.upsert({
                where: {
                    studentId_subjectAssignmentId_date: {
                        studentId: rec.studentId,
                        subjectAssignmentId: payload.subjectAssignmentId,
                        date: payload.date,
                    },
                },
                update: {
                    status: rec.status,
                    shift: studentShift,
                    remarks: rec.remarks ?? null,
                    teacherId: teacher.id,
                    academicSessionId: currentSession?.id ?? null,
                },
                create: {
                    studentId: rec.studentId,
                    subjectAssignmentId: payload.subjectAssignmentId,
                    teacherId: teacher.id,
                    academicSessionId: currentSession?.id ?? null,
                    date: payload.date,
                    shift: studentShift,
                    status: rec.status,
                    remarks: rec.remarks ?? null,
                },
            });
        })
    );

    return {
        savedCount: payload.records.length,
        date: payload.date,
        subjectAssignmentId: payload.subjectAssignmentId,
    };
};

const getMarksSheet = async (
    userId: string,
    subjectAssignmentId: string,
    examType: ExamType,
    requestedShift?: Shift
) => {
    const teacher = await resolveTeacherProfile(userId);
    const { subjectAssignment, allowedShifts } = await assertTeacherAssignedToClass(
        teacher.id,
        teacher.shift,
        subjectAssignmentId,
        requestedShift
    );

    const [students, existingMarks] = await Promise.all([
        prisma.student.findMany({
            where: {
                departmentId: subjectAssignment.departmentId,
                semesterId: subjectAssignment.semesterId,
                shift: { in: allowedShifts },
                status: { notIn: INACTIVE_STUDENT_STATUSES },
            },
            select: {
                id: true,
                name: true,
                roll: true,
                registrationNo: true,
                session: true,
                shift: true,
            },
            orderBy: [{ roll: "asc" }, { name: "asc" }],
        }),
        prisma.studentMark.findMany({
            where: {
                subjectAssignmentId,
                examType,
                student: {
                    shift: { in: allowedShifts },
                },
            },
        }),
    ]);

    const marksMap = new Map(existingMarks.map((m) => [m.studentId, m]));

    return {
        subjectAssignment: {
            id: subjectAssignment.id,
            subject: {
                ...subjectAssignment.subject,
                credit: subjectAssignment.subject.credit
                    ? Number(subjectAssignment.subject.credit)
                    : null,
            },
            department: subjectAssignment.department,
            semester: subjectAssignment.semester,
        },
        examType,
        isSaved: existingMarks.length > 0,
        students: students.map((s) => {
            const mark = marksMap.get(s.id);
            return {
                ...s,
                theoryMarks: mark?.theoryMarks ?? 0,
                practicalMarks: mark?.practicalMarks ?? 0,
                totalMarks: mark?.totalMarks ?? 0,
                remarks: mark?.remarks ?? "",
            };
        }),
    };
};

const saveMarks = async (
    userId: string,
    payload: {
        subjectAssignmentId: string;
        examType: ExamType;
        entries: Array<{
            studentId: string;
            theoryMarks: number;
            practicalMarks: number;
            remarks?: string;
        }>;
    }
) => {
    if (
        !payload.subjectAssignmentId ||
        !payload.examType ||
        !Array.isArray(payload.entries)
    ) {
        throw new AppError(
            httpCode.BAD_REQUEST,
            "subjectAssignmentId, examType and entries are required"
        );
    }

    const teacher = await resolveTeacherProfile(userId);
    const { allowedShifts } = await assertTeacherAssignedToClass(
        teacher.id,
        teacher.shift,
        payload.subjectAssignmentId
    );

    const studentIds = payload.entries.map((e) => e.studentId);
    const targetStudents = await prisma.student.findMany({
        where: { id: { in: studentIds } },
        select: { id: true, shift: true },
    });

    for (const s of targetStudents) {
        assertTeacherShiftAccess(
            teacher.shift,
            s.shift,
            "enter marks for students in another shift"
        );
        if (!allowedShifts.includes(s.shift)) {
            throw new AppError(
                httpCode.FORBIDDEN,
                `Shift isolation violation: You are not assigned to enter marks for ${s.shift} shift in this subject`
            );
        }
    }

    const currentSession = await prisma.academicSession.findFirst({
        where: { isCurrent: true },
        select: { id: true },
    });

    await prisma.$transaction(
        payload.entries.map((entry) => {
            const theory = Math.max(0, Number(entry.theoryMarks) || 0);
            const practical = Math.max(0, Number(entry.practicalMarks) || 0);
            const total = theory + practical;

            return prisma.studentMark.upsert({
                where: {
                    studentId_subjectAssignmentId_examType: {
                        studentId: entry.studentId,
                        subjectAssignmentId: payload.subjectAssignmentId,
                        examType: payload.examType,
                    },
                },
                update: {
                    theoryMarks: theory,
                    practicalMarks: practical,
                    totalMarks: total,
                    remarks: entry.remarks ?? null,
                    teacherId: teacher.id,
                    academicSessionId: currentSession?.id ?? null,
                },
                create: {
                    studentId: entry.studentId,
                    subjectAssignmentId: payload.subjectAssignmentId,
                    teacherId: teacher.id,
                    academicSessionId: currentSession?.id ?? null,
                    examType: payload.examType,
                    theoryMarks: theory,
                    practicalMarks: practical,
                    totalMarks: total,
                    remarks: entry.remarks ?? null,
                },
            });
        })
    );

    return {
        savedCount: payload.entries.length,
        examType: payload.examType,
        subjectAssignmentId: payload.subjectAssignmentId,
    };
};

export const teacherDashboardService = {
    getTeacherOverview,
    getTeacherClasses,
    getClassStudents,
    getAttendanceSheet,
    saveAttendance,
    getMarksSheet,
    saveMarks,
};
