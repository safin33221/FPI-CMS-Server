import { Shift, TeacherShift, Weekday } from "@prisma/client";
import { prisma } from "../lib/prisma.js";

const WORKING_DAYS: Weekday[] = [
    Weekday.SUNDAY,
    Weekday.MONDAY,
    Weekday.TUESDAY,
    Weekday.WEDNESDAY,
    Weekday.THURSDAY,
];

// Morning Shift 45-minute periods (08:00 - 13:15, BTEB 1st Shift)
const MORNING_THEORY_SLOTS = [
    { start: "08:00", end: "08:45" },
    { start: "08:45", end: "09:30" },
    { start: "09:30", end: "10:15" },
    { start: "10:15", end: "11:00" },
    { start: "11:00", end: "11:45" },
    { start: "11:45", end: "12:30" },
    { start: "12:30", end: "13:15" },
];

const MORNING_PRACTICAL_SLOTS = [
    { start: "08:00", end: "09:30" },
    { start: "09:30", end: "11:00" },
    { start: "11:15", end: "12:45" },
];

// Day Shift 45-minute periods (13:30 - 17:15)
const DAY_THEORY_SLOTS = [
    { start: "13:30", end: "14:15" },
    { start: "14:15", end: "15:00" },
    { start: "15:00", end: "15:45" },
    { start: "15:45", end: "16:30" },
    { start: "16:30", end: "17:15" },
];

const DAY_PRACTICAL_SLOTS = [
    { start: "13:30", end: "15:00" },
    { start: "15:00", end: "16:30" },
];

const overlaps = (aStart: string, aEnd: string, bStart: string, bEnd: string) =>
    aStart < bEnd && aEnd > bStart;

export const seedRoutines = async () => {
    const currentSession = await prisma.academicSession.findFirst({
        where: { isCurrent: true, isActive: true },
    });

    if (!currentSession) {
        throw new Error("Current academic session not found");
    }

    // Clear existing routines & teaching assignments for current session so re-seeding is clean
    await prisma.classRoutine.deleteMany({
        where: { academicSessionId: currentSession.id },
    });
    await prisma.teachingAssignment.deleteMany({
        where: { academicSessionId: currentSession.id },
    });

    const departments = await prisma.department.findMany({
        include: { teachers: true },
    });
    const rooms = await prisma.room.findMany({ where: { isActive: true } });
    const subjectAssignments = await prisma.subjectAssignment.findMany({
        where: { isActive: true },
        include: {
            subject: true,
            department: true,
            semester: true,
        },
        orderBy: [
            { department: { code: "asc" } },
            { semester: { number: "asc" } },
            { subject: { code: "asc" } },
        ],
    });

    const deptTeachersMap = new Map(
        departments.map((d) => [d.id, d.teachers])
    );
    const nonTechDept = departments.find((d) => d.code === "NT");
    const nonTechTeachers = nonTechDept?.teachers ?? [];

    const teacherBusy = new Map<string, Array<{ start: string; end: string }>>();
    const roomBusy = new Map<string, Array<{ start: string; end: string }>>();
    const classBusy = new Map<string, Array<{ start: string; end: string }>>();

    const isFree = (
        map: Map<string, Array<{ start: string; end: string }>>,
        key: string,
        start: string,
        end: string
    ) => {
        const list = map.get(key) ?? [];
        return !list.some((item) => overlaps(start, end, item.start, item.end));
    };

    const markBusy = (
        map: Map<string, Array<{ start: string; end: string }>>,
        key: string,
        start: string,
        end: string
    ) => {
        const list = map.get(key) ?? [];
        list.push({ start, end });
        map.set(key, list);
    };

    const targetSemesters = new Set([1, 2, 3, 4, 5, 6, 7]);
    const filteredAssignments = subjectAssignments.filter((sa) =>
        targetSemesters.has(sa.semester.number)
    );

    const routinesToCreate: Array<{
        subjectAssignmentId: string;
        teacherId: string;
        roomId: string;
        academicSessionId: string;
        day: Weekday;
        shift: Shift;
        startTime: string;
        endTime: string;
    }> = [];

    const teachingAssignmentPairs = new Map<
        string,
        { teacherId: string; subjectAssignmentId: string; shift: Shift }
    >();

    const pickRooms = (deptCode: string, isPractical: boolean) => {
        if (isPractical) {
            const deptLabs = rooms.filter(
                (r) =>
                    r.roomCode.startsWith(deptCode) ||
                    (deptCode === "NT" && r.buildingName === "Science Building")
            );
            if (deptLabs.length > 0) return deptLabs;
        }
        const classrooms = rooms.filter((r) => r.roomCode.startsWith("AB"));
        return classrooms.length > 0 ? classrooms : rooms;
    };

    const isTeacherEligibleForShift = (teacherShift: TeacherShift, shift: Shift) =>
        teacherShift === TeacherShift.BOTH || teacherShift === (shift as string);

    for (const shift of [Shift.MORNING, Shift.DAY]) {
        const theorySlots =
            shift === Shift.MORNING ? MORNING_THEORY_SLOTS : DAY_THEORY_SLOTS;
        const practicalSlots =
            shift === Shift.MORNING ? MORNING_PRACTICAL_SLOTS : DAY_PRACTICAL_SLOTS;

        let dayOffset = shift === Shift.MORNING ? 0 : 1;

        for (const sa of filteredAssignments) {
            const ownerDeptTeachers = (
                sa.subject.departmentId
                    ? deptTeachersMap.get(sa.subject.departmentId) ?? []
                    : []
            ).filter((t) => isTeacherEligibleForShift(t.shift, shift));

            const deptTeachers = (deptTeachersMap.get(sa.departmentId) ?? []).filter(
                (t) => isTeacherEligibleForShift(t.shift, shift)
            );
            const eligibleNonTech = nonTechTeachers.filter((t) =>
                isTeacherEligibleForShift(t.shift, shift)
            );

            const candidateTeachers =
                ownerDeptTeachers.length > 0
                    ? ownerDeptTeachers
                    : deptTeachers.length > 0
                      ? deptTeachers
                      : eligibleNonTech;

            if (candidateTeachers.length === 0) continue;

            const primaryTeacher =
                candidateTeachers[dayOffset % candidateTeachers.length]!;
            teachingAssignmentPairs.set(`${primaryTeacher.id}:${sa.id}:${shift}`, {
                teacherId: primaryTeacher.id,
                subjectAssignmentId: sa.id,
                shift,
            });

            const hasTheory = (sa.subject.theoryMarks ?? 0) > 0;
            const hasPractical = (sa.subject.practicalMarks ?? 0) > 0;

            const theorySessionsNeeded = hasTheory
                ? Number(sa.subject.credit ?? 2) >= 3
                    ? 2
                    : 1
                : 0;

            let scheduledTheory = 0;
            for (
                let d = 0;
                d < WORKING_DAYS.length && scheduledTheory < theorySessionsNeeded;
                d++
            ) {
                const day = WORKING_DAYS[(dayOffset + d * 2) % WORKING_DAYS.length]!;
                const classKey = `${sa.departmentId}:${sa.semesterId}:${shift}:${day}`;
                const tKey = `${primaryTeacher.id}:${day}`;

                for (const slot of theorySlots) {
                    if (!isFree(classBusy, classKey, slot.start, slot.end)) continue;
                    if (!isFree(teacherBusy, tKey, slot.start, slot.end)) continue;

                    const candidateRooms = pickRooms(sa.department.code, false);
                    const freeRoom = candidateRooms.find((r) =>
                        isFree(roomBusy, `${r.id}:${day}`, slot.start, slot.end)
                    );
                    if (!freeRoom) continue;

                    markBusy(classBusy, classKey, slot.start, slot.end);
                    markBusy(teacherBusy, tKey, slot.start, slot.end);
                    markBusy(roomBusy, `${freeRoom.id}:${day}`, slot.start, slot.end);

                    routinesToCreate.push({
                        subjectAssignmentId: sa.id,
                        teacherId: primaryTeacher.id,
                        roomId: freeRoom.id,
                        academicSessionId: currentSession.id,
                        day,
                        shift,
                        startTime: slot.start,
                        endTime: slot.end,
                    });
                    scheduledTheory++;
                    break;
                }
            }

            if (hasPractical) {
                for (let d = 0; d < WORKING_DAYS.length; d++) {
                    const day = WORKING_DAYS[(dayOffset + d + 1) % WORKING_DAYS.length]!;
                    const classKey = `${sa.departmentId}:${sa.semesterId}:${shift}:${day}`;
                    const tKey = `${primaryTeacher.id}:${day}`;

                    let placed = false;
                    for (const slot of practicalSlots) {
                        if (!isFree(classBusy, classKey, slot.start, slot.end)) continue;
                        if (!isFree(teacherBusy, tKey, slot.start, slot.end)) continue;

                        const candidateRooms = pickRooms(sa.department.code, true);
                        const freeRoom = candidateRooms.find((r) =>
                            isFree(roomBusy, `${r.id}:${day}`, slot.start, slot.end)
                        );
                        if (!freeRoom) continue;

                        markBusy(classBusy, classKey, slot.start, slot.end);
                        markBusy(teacherBusy, tKey, slot.start, slot.end);
                        markBusy(roomBusy, `${freeRoom.id}:${day}`, slot.start, slot.end);

                        routinesToCreate.push({
                            subjectAssignmentId: sa.id,
                            teacherId: primaryTeacher.id,
                            roomId: freeRoom.id,
                            academicSessionId: currentSession.id,
                            day,
                            shift,
                            startTime: slot.start,
                            endTime: slot.end,
                        });
                        placed = true;
                        break;
                    }
                    if (placed) break;
                }
            }

            dayOffset++;
        }
    }

    await prisma.teachingAssignment.createMany({
        data: Array.from(teachingAssignmentPairs.values()).map((ta) => ({
            teacherId: ta.teacherId,
            subjectAssignmentId: ta.subjectAssignmentId,
            shift: ta.shift,
            academicSessionId: currentSession.id,
            isActive: true,
        })),
        skipDuplicates: true,
    });

    await prisma.classRoutine.createMany({
        data: routinesToCreate,
    });

    console.log(
        `Class routines seeded successfully (${teachingAssignmentPairs.size} shift-scoped teaching assignments, ${routinesToCreate.length} conflict-free class routine slots across MORNING and DAY)`
    );
};
