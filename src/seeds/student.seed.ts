import { AdmissionStatus, Gender, Role, Shift, StudentStatus } from "@prisma/client";
import bcrypt from "bcrypt";
import { prisma } from "../lib/prisma.js";

export const seedStudents = async () => {
    const cstDept = await prisma.department.findUnique({ where: { code: "CST" } });
    const cvtDept = await prisma.department.findUnique({ where: { code: "CVT" } });
    const sem4 = await prisma.semester.findUnique({ where: { number: 4 } });
    const sem2 = await prisma.semester.findUnique({ where: { number: 2 } });

    if (!cstDept || !cvtDept || !sem4 || !sem2) {
        throw new Error("Departments or semesters must be seeded before students");
    }

    const registrar = await prisma.user.findUnique({
        where: { email: "registrar@fpi.edu.bd" },
    });

    const students = [
        {
            loginId: "654321",
            roll: "654321",
            registrationNo: "1502345678",
            name: "Md. Tanvir Hasan",
            email: "tanvir.hasan.student@fpi.edu.bd",
            gender: Gender.MALE,
            phone: "+8801812345601",
            address: "Sadar Hospital Road, Feni Sadar",
            city: "Feni",
            district: "Feni",
            session: "2024-2025",
            batch: "2024",
            dob: new Date("2006-05-14"),
            departmentId: cstDept.id,
            semesterId: sem4.id,
            shift: Shift.MORNING,
        },
        {
            loginId: "654322",
            roll: "654322",
            registrationNo: "1502345679",
            name: "Sumaiya Akter",
            email: "sumaiya.akter.student@fpi.edu.bd",
            gender: Gender.FEMALE,
            phone: "+8801812345602",
            address: "Master Para, Feni Sadar",
            city: "Feni",
            district: "Feni",
            session: "2025-2026",
            batch: "2025",
            dob: new Date("2007-08-22"),
            departmentId: cvtDept.id,
            semesterId: sem2.id,
            shift: Shift.MORNING,
        },
        {
            loginId: "654323",
            roll: "654323",
            registrationNo: "1502345680",
            name: "Md. Arifur Rahman",
            email: "arifur.rahman.student@fpi.edu.bd",
            gender: Gender.MALE,
            phone: "+8801812345603",
            address: "Mohipal, Feni Sadar",
            city: "Feni",
            district: "Feni",
            session: "2024-2025",
            batch: "2024",
            dob: new Date("2006-09-10"),
            departmentId: cstDept.id,
            semesterId: sem4.id,
            shift: Shift.DAY,
        },
        {
            loginId: "654324",
            roll: "654324",
            registrationNo: "1502345681",
            name: "Nusrat Jahan Mim",
            email: "nusrat.mim.student@fpi.edu.bd",
            gender: Gender.FEMALE,
            phone: "+8801812345604",
            address: "Academy Road, Feni Sadar",
            city: "Feni",
            district: "Feni",
            session: "2025-2026",
            batch: "2025",
            dob: new Date("2007-11-05"),
            departmentId: cvtDept.id,
            semesterId: sem2.id,
            shift: Shift.DAY,
        },
    ];

    for (const s of students) {
        let user = await prisma.user.findUnique({ where: { email: s.email } });
        if (!user) {
            const hashedPassword = await bcrypt.hash(`FPI@${s.loginId}`, 10);
            user = await prisma.user.create({
                data: {
                    loginId: s.loginId,
                    name: s.name,
                    email: s.email,
                    password: hashedPassword,
                    role: Role.STUDENT,
                    gender: s.gender,
                    phone: s.phone,
                    address: s.address,
                    city: s.city,
                    district: s.district,
                    isVerified: true,
                    isActive: true,
                    mustChangePassword: false,
                },
            });
        }

        const studentRecord = await prisma.student.upsert({
            where: { roll: s.roll },
            update: {
                userId: user.id,
                name: s.name,
                registrationNo: s.registrationNo,
                session: s.session,
                batch: s.batch,
                phone: s.phone,
                dob: s.dob,
                status: StudentStatus.ACTIVE,
                shift: s.shift,
                departmentId: s.departmentId,
                semesterId: s.semesterId,
            },
            create: {
                userId: user.id,
                name: s.name,
                roll: s.roll,
                registrationNo: s.registrationNo,
                session: s.session,
                batch: s.batch,
                phone: s.phone,
                dob: s.dob,
                status: StudentStatus.ACTIVE,
                shift: s.shift,
                departmentId: s.departmentId,
                semesterId: s.semesterId,
            },
        });

        await prisma.admission.upsert({
            where: { studentId: studentRecord.id },
            update: {
                status: AdmissionStatus.CONFIRMED,
                isFeeVerified: true,
                isDocumentVerified: true,
                confirmedById: registrar?.id ?? null,
                confirmedAt: new Date(),
                remarks: "Verified and enrolled under BTEB Diploma in Engineering",
            },
            create: {
                studentId: studentRecord.id,
                status: AdmissionStatus.CONFIRMED,
                isFeeVerified: true,
                isDocumentVerified: true,
                confirmedById: registrar?.id ?? null,
                confirmedAt: new Date(),
                remarks: "Verified and enrolled under BTEB Diploma in Engineering",
            },
        });
    }

    console.log("Students seeded successfully (4 authentic Bangladeshi BTEB students across MORNING and DAY shifts)");
};
