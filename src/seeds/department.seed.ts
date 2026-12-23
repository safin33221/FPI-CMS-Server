import { prisma } from "../lib/prisma.js";

export const seedDepartments = async () => {
    const departments = [
        {
            name: "Civil Technology",
            code: "CVT",
            description: "BTEB 4-Year Diploma in Engineering in Civil Technology (Technology Code: 64)",
        },
        {
            name: "Computer Science and Technology",
            code: "CST",
            description: "BTEB 4-Year Diploma in Engineering in Computer Science and Technology (Technology Code: 85)",
        },
        {
            name: "Electrical Technology",
            code: "ET",
            description: "BTEB 4-Year Diploma in Engineering in Electrical Technology (Technology Code: 67)",
        },
        {
            name: "Mechanical Technology",
            code: "MT",
            description: "BTEB 4-Year Diploma in Engineering in Mechanical Technology (Technology Code: 70)",
        },
        {
            name: "Power Technology",
            code: "PT",
            description: "BTEB 4-Year Diploma in Engineering in Power Technology (Technology Code: 71)",
        },
        {
            name: "Architecture Technology",
            code: "ARCH",
            description: "BTEB 4-Year Diploma in Engineering in Architecture Technology (Technology Code: 61)",
        },
        {
            name: "Non-Tech Department",
            code: "NT",
            description: "Related Subjects Department (Mathematics, Physics, Chemistry, Bangla, English, and Management)",
        },
    ];

    for (const department of departments) {
        await prisma.department.upsert({
            where: {
                code: department.code,
            },
            update: {
                name: department.name,
                description: department.description,
                isActive: true,
            },
            create: {
                name: department.name,
                code: department.code,
                description: department.description,
                isActive: true,
            },
        });
    }

    console.log("Departments seeded successfully (7 authentic FPI departments)");
};
