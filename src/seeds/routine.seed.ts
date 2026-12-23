import { Weekday } from "@prisma/client";
import { prisma } from "../lib/prisma.js";

const WORKING_DAYS: Weekday[] = [
    Weekday.SUNDAY,
    Weekday.MONDAY,
    Weekday.TUESDAY,
    Weekday.WEDNESDAY,
    Weekday.THURSDAY,
];

// Standard Bangladesh Polytechnic Morning Shift 45-minute periods (with 11:00-11:15 break)
const THEORY_SLOTS = [
    { start: "08:00", end: "08:45" },
    { start: "08:45", end: "09:30" },
    { start: "09:30", end: "10:15" },
    { start: "10:15", end: "11:00" },
    { start: "11:15", end: "12:00" },
    { start: "12:00", end: "12:45" },
    { start: "12:45", end: "13:30" },
];

const PRACTICAL_SLOTS = [
    { start: "08:00", end: "09:30" },
    { start: "09:30", end: "11:00" },
    { start: "11:15", end: "12:45" },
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

    // Clear existing routines for current session so re-seeding is clean
    await prisma.classRoutine.deleteMany({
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

    // Track busy intervals per day: key -> Array<{ start, end }>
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

    // Prioritize CST and CVT (and active odd/even semesters 2, 4, 6) so demo students & heads have rich routines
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
        startTime: string;
        endTime: string;
    }> = [];

    const teachingAssignmentPairs = new Map<string, { teacherId: string; subjectAssignmentId: string }>();

    // Helper to pick best room for a subject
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

    let dayOffset = 0;

    for (const sa of filteredAssignments) {
        // Pick teacher: if subject owner is NT and we have NT teachers, use NT teachers; else department teachers
        const ownerDeptTeachers = sa.subject.departmentId
            ? deptTeachersMap.get(sa.subject.departmentId) ?? []
            : [];
        const deptTeachers = deptTeachersMap.get(sa.departmentId) ?? [];
        const candidateTeachers =
            ownerDeptTeachers.length > 0
                ? ownerDeptTeachers
                : deptTeachers.length > 0
                  ? deptTeachers
                  : nonTechTeachers;

        if (candidateTeachers.length === 0) continue;

        // Deterministic teacher rotation per subject
        const primaryTeacher =
            candidateTeachers[dayOffset % candidateTeachers.length]!;
        teachingAssignmentPairs.set(`${primaryTeacher.id}:${sa.id}`, {
            teacherId: primaryTeacher.id,
            subjectAssignmentId: sa.id,
        });

        const hasTheory = (sa.subject.theoryMarks ?? 0) > 0;
        const hasPractical = (sa.subject.practicalMarks ?? 0) > 0;

        // Schedule 2 theory classes per week (or 1 if 1-2 credit) + 1 practical block if applicable
        const theorySessionsNeeded = hasTheory
            ? Number(sa.subject.credit ?? 2) >= 3
                ? 2
                : 1
            : 0;

        let scheduledTheory = 0;
        for (let d = 0; d < WORKING_DAYS.length && scheduledTheory < theorySessionsNeeded; d++) {
            const day = WORKING_DAYS[(dayOffset + d * 2) % WORKING_DAYS.length]!;
            const classKey = `${sa.departmentId}:${sa.semesterId}:${day}`;
            const tKey = `${primaryTeacher.id}:${day}`;

            for (const slot of THEORY_SLOTS) {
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
                const classKey = `${sa.departmentId}:${sa.semesterId}:${day}`;
                const tKey = `${primaryTeacher.id}:${day}`;

                let placed = false;
                for (const slot of PRACTICAL_SLOTS) {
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

    // Persist TeachingAssignments
    for (const ta of teachingAssignmentPairs.values()) {
        await prisma.teachingAssignment.upsert({
            where: {
                teacherId_subjectAssignmentId_shift: {
                    teacherId: ta.teacherId,
                    subjectAssignmentId: ta.subjectAssignmentId,
                    shift: "MORNING",
                },
            },
            update: {
                isActive: true,
                academicSessionId: currentSession.id,
            },
            create: {
                teacherId: ta.teacherId,
                subjectAssignmentId: ta.subjectAssignmentId,
                shift: "MORNING",
                academicSessionId: currentSession.id,
                isActive: true,
            },
        });
    }

    // Bulk insert conflict-free ClassRoutines
    await prisma.classRoutine.createMany({
        data: routinesToCreate,
    });

    console.log(
        `Class routines seeded successfully (${teachingAssignmentPairs.size} teaching assignments, ${routinesToCreate.length} conflict-free class routine slots)`
    );
};
