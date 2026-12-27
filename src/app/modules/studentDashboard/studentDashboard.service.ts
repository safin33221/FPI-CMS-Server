import {
    AttendanceSessionStatus,
    AttendanceStatus,
    StudentStatus,
    Weekday,
} from "@prisma/client";
import { prisma } from "../../../lib/prisma.js";
import AppError from "../../error/AppError.js";
import httpCode from "../../utils/httpStatus.js";
import { isReadOnlyStudentStatus } from "../../utils/studentStatus.js";
import {
    filterRoutinesByStudentShift,
    getDhakaWeekday,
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

const resolveStudentProfile = async (userId: string) => {
    const student = await prisma.student.findUnique({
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
                select: { id: true, name: true, code: true },
            },
            semester: {
                select: { id: true, name: true, number: true },
            },
            admission: true,
        },
    });

    if (!student) {
        throw new AppError(httpCode.NOT_FOUND, "Student profile not found");
    }

    return student;
};

const filterEligibleAttendanceRecords = <
    T extends {
        date: string;
        session?: { status: AttendanceSessionStatus; periodCount: number } | null;
        subjectAssignment?: { semester?: { number: number } | null } | null;
    }
>(
    records: T[],
    student: {
        joinedSemester: number;
        isTransferredIn: boolean;
        transferDate: Date | null;
        admission?: { confirmedAt: Date | null } | null;
    }
): T[] => {
    const admissionDate = student.transferDate ?? (student.isTransferredIn ? student.admission?.confirmedAt : null);
    const cutoffDate = admissionDate ? admissionDate.toISOString().slice(0, 10) : null;

    return records.filter((r) => {
        if (r.session?.status === AttendanceSessionStatus.CANCELLED) {
            return false;
        }
        const semNumber = r.subjectAssignment?.semester?.number;
        if (semNumber !== undefined && semNumber !== null && semNumber < student.joinedSemester) {
            return false;
        }
        if (cutoffDate && r.date < cutoffDate) {
            return false;
        }
        return true;
    });
};

const getWeightedAttendanceStats = (
    records: Array<{
        status: AttendanceStatus;
        session?: { periodCount: number } | null;
    }>
) => {
    let total = 0;
    let present = 0;
    let late = 0;
    let absent = 0;

    for (const r of records) {
        const weight = r.session?.periodCount ?? 1;
        total += weight;
        if (r.status === AttendanceStatus.PRESENT) present += weight;
        else if (r.status === AttendanceStatus.LATE) late += weight;
        else if (r.status === AttendanceStatus.ABSENT) absent += weight;
    }

    const rate = total > 0 ? Math.round(((present + late) / total) * 100) : 0;
    return { total, present, late, absent, rate };
};

const getStudentOverview = async (userId: string) => {
    const student = await resolveStudentProfile(userId);
    const isIndustrialAttachment = student.semester.number === 8;
    const currentSession = await prisma.academicSession.findFirst({
        where: { isCurrent: true },
        select: { id: true, name: true, startDate: true, endDate: true, isCurrent: true },
    });

    const [subjectAssignments, rawRoutines, attendanceRecords, studentMarks] = await Promise.all([
        prisma.subjectAssignment.findMany({
            where: {
                departmentId: student.departmentId,
                semesterId: student.semesterId,
                isActive: true,
            },
            include: {
                subject: true,
                teachingAssignments: {
                    where: { isActive: true, shift: student.shift },
                    include: {
                        teacher: {
                            include: {
                                user: { select: { name: true } },
                            },
                        },
                    },
                },
            },
            orderBy: { subject: { code: "asc" } },
        }),
        isIndustrialAttachment
            ? Promise.resolve([])
            : prisma.classRoutine.findMany({
                  where: {
                      isActive: true,
                      shift: student.shift,
                      ...(currentSession ? { academicSessionId: currentSession.id } : {}),
                      subjectAssignment: {
                          departmentId: student.departmentId,
                          semesterId: student.semesterId,
                      },
                  },
                  include: {
                      room: true,
                      teacher: {
                          include: {
                              user: { select: { name: true } },
                          },
                      },
                      subjectAssignment: {
                          include: {
                              subject: { select: { code: true, name: true } },
                          },
                      },
                  },
                  orderBy: [{ day: "asc" }, { startTime: "asc" }],
              }),
        prisma.attendanceRecord.findMany({
            where: { studentId: student.id },
            include: {
                session: { select: { status: true, periodCount: true } },
                subjectAssignment: {
                    include: {
                        subject: { select: { code: true, name: true } },
                        semester: { select: { number: true } },
                    },
                },
            },
            orderBy: { date: "desc" },
        }),
        prisma.studentMark.findMany({
            where: { studentId: student.id },
            include: {
                subjectAssignment: {
                    include: {
                        subject: { select: { code: true, name: true, totalMarks: true } },
                    },
                },
            },
            orderBy: { updatedAt: "desc" },
        }),
    ]);

    const routines = filterRoutinesByStudentShift(rawRoutines, student.shift);
    const todayWeekday = getDhakaWeekday();
    const todaysClasses = routines
        .filter((r) => r.day === todayWeekday)
        .map((r) => ({
            id: r.id,
            subjectCode: r.subjectAssignment.subject.code,
            subjectName: r.subjectAssignment.subject.name,
            teacherName: r.teacher.user.name,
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

    const eligibleAttendanceRecords = filterEligibleAttendanceRecords(
        attendanceRecords,
        student
    );
    const {
        total: totalAtt,
        present: presentAtt,
        late: lateAtt,
        absent: absentAtt,
        rate: attendanceRate,
    } = getWeightedAttendanceStats(eligibleAttendanceRecords);

    const avgPercentage =
        studentMarks.length > 0
            ? Math.round(
                  studentMarks.reduce((acc, m) => {
                      const max = m.subjectAssignment.subject.totalMarks || 100;
                      return acc + (m.totalMarks / max) * 100;
                  }, 0) / studentMarks.length
              )
            : 0;

    const totalCredits = subjectAssignments.reduce(
        (acc, sa) => acc + (sa.subject.credit ? Number(sa.subject.credit) : 0),
        0
    );

    return {
        student: {
            id: student.id,
            name: student.name,
            roll: student.roll,
            registrationNo: student.registrationNo,
            session: student.session,
            batch: student.batch,
            status: student.status,
            shift: student.shift,
            isTransferredIn: student.isTransferredIn,
            joinedSemester: student.joinedSemester,
            transferDate: student.transferDate,
            tcNumber: student.tcNumber,
            isReadOnly: isReadOnlyStudentStatus(student.status),
            isIndustrialAttachment,
            email: student.user?.email ?? null,
            profileImage: student.user?.profileImage ?? null,
            department: student.department,
            semester: student.semester,
        },
        currentSession,
        todayWeekday,
        kpis: {
            enrolledSubjects: subjectAssignments.length,
            totalCredits,
            weeklyClasses: routines.length,
            todaysClasses: todaysClasses.length,
            attendanceRate,
            mandatoryAttendanceEnforced: !isIndustrialAttachment,
            totalAttendanceSessions: totalAtt,
            assessmentsRecorded: studentMarks.length,
            averagePercentage: avgPercentage,
        },
        todaysClasses,
        weeklyCoverage,
        subjectsSummary: subjectAssignments.map((sa) => ({
            subjectAssignmentId: sa.id,
            code: sa.subject.code,
            name: sa.subject.name,
            credit: sa.subject.credit ? Number(sa.subject.credit) : null,
            teacherName:
                sa.teachingAssignments[0]?.teacher.user.name ?? "Not Assigned",
        })),
        recentAttendance: attendanceRecords.slice(0, 5).map((r) => ({
            id: r.id,
            date: r.date,
            status: r.status,
            subjectCode: r.subjectAssignment.subject.code,
            subjectName: r.subjectAssignment.subject.name,
        })),
        recentMarks: studentMarks.slice(0, 5).map((m) => ({
            id: m.id,
            examType: m.examType,
            totalMarks: m.totalMarks,
            maxMarks: m.subjectAssignment.subject.totalMarks ?? 100,
            subjectCode: m.subjectAssignment.subject.code,
            subjectName: m.subjectAssignment.subject.name,
        })),
        attendanceBreakdown: {
            total: totalAtt,
            present: presentAtt,
            late: lateAtt,
            absent: absentAtt,
        },
    };
};

const getStudentSubjects = async (userId: string) => {
    const student = await resolveStudentProfile(userId);
    const currentSession = await prisma.academicSession.findFirst({
        where: { isCurrent: true, isActive: true },
        select: { id: true },
    });

    const [subjectAssignments, attendanceRecords, marks] = await Promise.all([
        prisma.subjectAssignment.findMany({
            where: {
                departmentId: student.departmentId,
                semesterId: student.semesterId,
                isActive: true,
            },
            include: {
                subject: true,
                department: { select: { id: true, name: true, code: true } },
                semester: { select: { id: true, name: true, number: true } },
                teachingAssignments: {
                    where: { isActive: true, shift: student.shift },
                    include: {
                        teacher: {
                            include: {
                                user: {
                                    select: { name: true, email: true, phone: true },
                                },
                            },
                        },
                    },
                },
                routines: {
                    where: {
                        isActive: true,
                        shift: student.shift,
                        ...(currentSession ? { academicSessionId: currentSession.id } : {}),
                    },
                    include: { room: true },
                    orderBy: [{ day: "asc" }, { startTime: "asc" }],
                },
            },
            orderBy: { subject: { code: "asc" } },
        }),
        prisma.attendanceRecord.findMany({
            where: { studentId: student.id },
            include: {
                session: { select: { status: true, periodCount: true } },
                subjectAssignment: {
                    include: {
                        semester: { select: { number: true } },
                    },
                },
            },
        }),
        prisma.studentMark.findMany({
            where: { studentId: student.id },
            orderBy: { updatedAt: "desc" },
        }),
    ]);

    const eligibleAttendanceRecords = filterEligibleAttendanceRecords(
        attendanceRecords,
        student
    );

    return subjectAssignments.map((sa) => {
        const subAtt = eligibleAttendanceRecords.filter(
            (r) => r.subjectAssignmentId === sa.id
        );
        const stats = getWeightedAttendanceStats(subAtt);
        const attendanceRate = stats.total > 0 ? stats.rate : null;

        const latestMark = marks.find((m) => m.subjectAssignmentId === sa.id);

        return {
            subjectAssignmentId: sa.id,
            subject: {
                ...sa.subject,
                credit: sa.subject.credit ? Number(sa.subject.credit) : null,
            },
            department: sa.department,
            semester: sa.semester,
            teachers: sa.teachingAssignments.map((ta) => ({
                id: ta.teacher.id,
                name: ta.teacher.user.name,
                designation: ta.teacher.designation,
                email: ta.teacher.user.email,
                phone: ta.teacher.user.phone,
            })),
            routines:
                student.semester.number === 8
                    ? []
                    : filterRoutinesByStudentShift(sa.routines, student.shift).map((r) => ({
                          id: r.id,
                          day: r.day,
                          shift: r.shift,
                          startTime: r.startTime,
                          endTime: r.endTime,
                          roomCode: r.room.roomCode,
                          buildingName: r.room.buildingName,
                      })),
            attendanceSummary: {
                totalSessions: stats.total,
                presentCount: stats.present + stats.late,
                rate: attendanceRate,
            },
            latestMark: latestMark
                ? {
                      examType: latestMark.examType,
                      totalMarks: latestMark.totalMarks,
                  }
                : null,
        };
    });
};

const getStudentAttendance = async (userId: string) => {
    const student = await resolveStudentProfile(userId);

    const [records, subjectAssignments] = await Promise.all([
        prisma.attendanceRecord.findMany({
            where: { studentId: student.id },
            include: {
                session: { select: { status: true, periodCount: true } },
                subjectAssignment: {
                    include: {
                        subject: { select: { id: true, code: true, name: true } },
                        semester: { select: { number: true } },
                    },
                },
                teacher: {
                    include: {
                        user: { select: { name: true } },
                    },
                },
            },
            orderBy: [{ date: "desc" }, { createdAt: "desc" }],
        }),
        prisma.subjectAssignment.findMany({
            where: {
                departmentId: student.departmentId,
                semesterId: student.semesterId,
                isActive: true,
            },
            include: {
                subject: { select: { id: true, code: true, name: true } },
            },
            orderBy: { subject: { code: "asc" } },
        }),
    ]);

    const eligibleRecords = filterEligibleAttendanceRecords(records, student);

    const subjectBreakdown = subjectAssignments.map((sa) => {
        const subRecords = eligibleRecords.filter((r) => r.subjectAssignmentId === sa.id);
        const { total, present, late, absent, rate } = getWeightedAttendanceStats(subRecords);

        return {
            subjectAssignmentId: sa.id,
            subjectCode: sa.subject.code,
            subjectName: sa.subject.name,
            total,
            present,
            late,
            absent,
            rate,
        };
    });

    const {
        total,
        present,
        late,
        absent,
        rate: overallRate,
    } = getWeightedAttendanceStats(eligibleRecords);

    return {
        summary: {
            total,
            present,
            late,
            absent,
            overallRate,
        },
        subjectBreakdown,
        records: records.map((r) => ({
            id: r.id,
            subjectAssignmentId: r.subjectAssignmentId,
            subjectCode: r.subjectAssignment.subject.code,
            subjectName: r.subjectAssignment.subject.name,
            teacherName: r.teacher.user.name,
            date: r.date,
            status: r.status,
            remarks: r.remarks ?? "",
        })),
    };
};

const getStudentResults = async (userId: string) => {
    const student = await resolveStudentProfile(userId);

    const marks = await prisma.studentMark.findMany({
        where: { studentId: student.id },
        include: {
            subjectAssignment: {
                include: {
                    subject: true,
                    semester: { select: { id: true, name: true, number: true } },
                },
            },
            academicSession: { select: { id: true, name: true } },
            teacher: {
                include: {
                    user: { select: { name: true } },
                },
            },
        },
        orderBy: [{ updatedAt: "desc" }],
    });

    const items = marks.map((m) => ({
        id: m.id,
        subjectAssignmentId: m.subjectAssignmentId,
        subjectCode: m.subjectAssignment.subject.code,
        subjectName: m.subjectAssignment.subject.name,
        credit: m.subjectAssignment.subject.credit
            ? Number(m.subjectAssignment.subject.credit)
            : null,
        maxTheoryMarks: m.subjectAssignment.subject.theoryMarks,
        maxPracticalMarks: m.subjectAssignment.subject.practicalMarks,
        maxTotalMarks: m.subjectAssignment.subject.totalMarks ?? 100,
        semesterName: m.subjectAssignment.semester.name,
        sessionName: m.academicSession?.name ?? null,
        teacherName: m.teacher.user.name,
        examType: m.examType,
        theoryMarks: m.theoryMarks,
        practicalMarks: m.practicalMarks,
        totalMarks: m.totalMarks,
        remarks: m.remarks ?? "",
        updatedAt: m.updatedAt,
    }));

    const totalAssessments = items.length;
    const avgPercentage =
        totalAssessments > 0
            ? Math.round(
                  items.reduce(
                      (acc, item) => acc + (item.totalMarks / item.maxTotalMarks) * 100,
                      0
                  ) / totalAssessments
              )
            : 0;
    const highestPercentage =
        totalAssessments > 0
            ? Math.round(
                  Math.max(
                      ...items.map((item) => (item.totalMarks / item.maxTotalMarks) * 100)
                  )
              )
            : 0;
    const passedCount = items.filter(
        (item) => item.totalMarks >= item.maxTotalMarks * 0.4
    ).length;

    return {
        student: {
            name: student.name,
            roll: student.roll,
            registrationNo: student.registrationNo,
            departmentName: student.department.name,
            semesterName: student.semester.name,
        },
        summary: {
            totalAssessments,
            avgPercentage,
            highestPercentage,
            passRate:
                totalAssessments > 0
                    ? Math.round((passedCount / totalAssessments) * 100)
                    : 0,
        },
        results: items,
    };
};

const getStudentFees = async (userId: string) => {
    const student = await resolveStudentProfile(userId);
    const currentSession = await prisma.academicSession.findFirst({
        where: { isCurrent: true },
        select: { id: true, name: true },
    });

    const isAdmissionConfirmed = student.status === StudentStatus.ACTIVE;
    const isFeeVerified = student.admission?.isFeeVerified ?? isAdmissionConfirmed;
    const isDocumentVerified =
        student.admission?.isDocumentVerified ?? isAdmissionConfirmed;

    const feeItems = [
        {
            id: "admission-fee",
            title: "Admission & Registration Fee",
            category: "Admission",
            semesterName: "1st Semester / Entry",
            amount: 2500,
            paidAmount: isFeeVerified ? 2500 : 0,
            status: isFeeVerified ? "PAID" : "PENDING",
            verifiedAt: student.admission?.confirmedAt ?? null,
        },
        {
            id: "tuition-fee",
            title: `Semester Tuition & Lab Fee (${student.semester.name})`,
            category: "Academic",
            semesterName: student.semester.name,
            amount: 3200,
            paidAmount: isFeeVerified ? 3200 : 0,
            status: isFeeVerified ? "PAID" : "PENDING",
            verifiedAt: student.admission?.confirmedAt ?? null,
        },
        {
            id: "exam-fee",
            title: `Board / Semester Examination Fee (${student.semester.name})`,
            category: "Examination",
            semesterName: student.semester.name,
            amount: 1200,
            paidAmount: 0,
            status: "DUE",
            verifiedAt: null,
        },
    ];

    const totalBilled = feeItems.reduce((acc, f) => acc + f.amount, 0);
    const totalPaid = feeItems.reduce((acc, f) => acc + f.paidAmount, 0);
    const totalDue = totalBilled - totalPaid;

    return {
        student: {
            name: student.name,
            roll: student.roll,
            registrationNo: student.registrationNo,
            departmentName: student.department.name,
            semesterName: student.semester.name,
            sessionName: currentSession?.name ?? student.session ?? "Current",
        },
        admissionStatus: {
            status: student.admission?.status ?? (isAdmissionConfirmed ? "CONFIRMED" : "PENDING"),
            isFeeVerified,
            isDocumentVerified,
            confirmedAt: student.admission?.confirmedAt ?? null,
            remarks: student.admission?.remarks ?? null,
        },
        summary: {
            totalBilled,
            totalPaid,
            totalDue,
        },
        feeItems,
    };
};

export const studentDashboardService = {
    getStudentOverview,
    getStudentSubjects,
    getStudentAttendance,
    getStudentResults,
    getStudentFees,
};
