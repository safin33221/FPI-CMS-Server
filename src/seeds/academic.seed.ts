import { prisma } from "../lib/prisma.js";

export const seedAcademicInfrastructure = async () => {
    // 1. Academic Sessions (4-Year Diploma in Engineering running sessions)
    const sessions = [
        {
            name: "2022-2023",
            startDate: new Date("2022-07-01T00:00:00.000Z"),
            endDate: new Date("2026-06-30T23:59:59.999Z"),
            isCurrent: false,
            isActive: true,
        },
        {
            name: "2023-2024",
            startDate: new Date("2023-07-01T00:00:00.000Z"),
            endDate: new Date("2027-06-30T23:59:59.999Z"),
            isCurrent: false,
            isActive: true,
        },
        {
            name: "2024-2025",
            startDate: new Date("2024-07-01T00:00:00.000Z"),
            endDate: new Date("2028-06-30T23:59:59.999Z"),
            isCurrent: false,
            isActive: true,
        },
        {
            name: "2025-2026",
            startDate: new Date("2025-07-01T00:00:00.000Z"),
            endDate: new Date("2029-06-30T23:59:59.999Z"),
            isCurrent: true,
            isActive: true,
        },
    ];

    for (const s of sessions) {
        await prisma.academicSession.upsert({
            where: { name: s.name },
            update: {
                startDate: s.startDate,
                endDate: s.endDate,
                isCurrent: s.isCurrent,
                isActive: s.isActive,
            },
            create: s,
        });
    }

    // 2. Classrooms, Labs, and Workshops at Feni Polytechnic Institute
    const rooms = [
        { buildingName: "Academic Building 1", roomCode: "AB1-101", capacity: 60 },
        { buildingName: "Academic Building 1", roomCode: "AB1-102", capacity: 60 },
        { buildingName: "Academic Building 1", roomCode: "AB1-201", capacity: 60 },
        { buildingName: "Academic Building 1", roomCode: "AB1-202", capacity: 60 },
        { buildingName: "Academic Building 2", roomCode: "AB2-101", capacity: 60 },
        { buildingName: "Academic Building 2", roomCode: "AB2-102", capacity: 60 },
        { buildingName: "Academic Building 2", roomCode: "AB2-201", capacity: 60 },
        { buildingName: "CST Building", roomCode: "CST-LAB-1", capacity: 45 },
        { buildingName: "CST Building", roomCode: "CST-LAB-2", capacity: 45 },
        { buildingName: "CST Building", roomCode: "CST-NET-LAB", capacity: 40 },
        { buildingName: "Civil Workshop Building", roomCode: "CVT-LAB-1", capacity: 45 },
        { buildingName: "Civil Workshop Building", roomCode: "CVT-SURVEY", capacity: 45 },
        { buildingName: "Electrical Lab Building", roomCode: "ET-MACHINE-LAB", capacity: 45 },
        { buildingName: "Electrical Lab Building", roomCode: "ET-CIRCUIT-LAB", capacity: 45 },
        { buildingName: "Mechanical Workshop", roomCode: "MT-SHOP-1", capacity: 45 },
        { buildingName: "Mechanical Workshop", roomCode: "MT-WELDING", capacity: 40 },
        { buildingName: "Power Lab Building", roomCode: "PT-ENGINE-LAB", capacity: 45 },
        { buildingName: "Architecture Studio", roomCode: "ARCH-STUDIO-1", capacity: 45 },
        { buildingName: "Science Building", roomCode: "PHY-LAB-1", capacity: 45 },
        { buildingName: "Science Building", roomCode: "CHEM-LAB-1", capacity: 45 },
    ];

    for (const r of rooms) {
        await prisma.room.upsert({
            where: { roomCode: r.roomCode },
            update: {
                buildingName: r.buildingName,
                capacity: r.capacity,
                isActive: true,
            },
            create: r,
        });
    }

    // 3. Sections (Shift A / Shift B for engineering departments in current session)
    const currentSession = await prisma.academicSession.findFirst({
        where: { isCurrent: true },
    });

    if (currentSession) {
        const departments = await prisma.department.findMany({
            where: { code: { not: "NT" } },
        });
        const semesters = await prisma.semester.findMany();

        for (const dept of departments) {
            for (const sem of semesters) {
                for (const sectionName of ["A", "B"]) {
                    const existing = await prisma.section.findFirst({
                        where: {
                            name: sectionName,
                            departmentId: dept.id,
                            semesterId: sem.id,
                            sessionId: currentSession.id,
                        },
                    });

                    if (!existing) {
                        await prisma.section.create({
                            data: {
                                name: sectionName,
                                capacity: 50,
                                departmentId: dept.id,
                                semesterId: sem.id,
                                sessionId: currentSession.id,
                                isActive: true,
                            },
                        });
                    }
                }
            }
        }
    }

    console.log("Academic sessions, rooms, and sections seeded successfully");
};
