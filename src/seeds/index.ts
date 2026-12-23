import { prisma } from "../lib/prisma.js";
import { seedPrincipal } from "./principal.seed.js";
import { seedAdmin } from "./admin.seed.js";
import { seedDepartments } from "./department.seed.js";
import { seedSemesters } from "./semester.seed.js";
import { seedStaffAndTeachers } from "./staff.seed.js";
import { seedSubjectsAndAssignments } from "./subject.seed.js";
import { seedAcademicInfrastructure } from "./academic.seed.js";
import { seedStudents } from "./student.seed.js";
import { seedRoutines } from "./routine.seed.js";

async function main() {
    console.log("Starting BTEB authentic data seeding for Feni Polytechnic Institute...");
    await seedPrincipal();
    await seedAdmin();
    await seedDepartments();
    await seedSemesters();
    await seedStaffAndTeachers();
    await seedSubjectsAndAssignments();
    await seedAcademicInfrastructure();
    await seedStudents();
    await seedRoutines();
    console.log("All authentic BTEB and FPI data seeded successfully!");
}

main()
    .catch((error) => {
        console.error("Seed failed:", error);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
