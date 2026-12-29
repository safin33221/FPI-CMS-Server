import {
    AdmissionStatus,
    BtebRegulation,
    Gender,
    Role,
    Shift,
    StudentStatus,
} from "@prisma/client";
import bcrypt from "bcrypt";
import { prisma } from "../lib/prisma.js";

interface StudentSeedInput {
    loginId: string;
    roll: string;
    registrationNo: string;
    name: string;
    email: string;
    gender: Gender;
    phone: string;
    address: string;
    city: string;
    district: string;
    session: string;
    batch: string;
    dob: Date;
    departmentCode: string;
    semesterNumber: number;
    shift: Shift;
}

const SESSION_BY_SEMESTER: Record<number, { session: string; batch: string; dobYear: number }> = {
    1: { session: "2025-2026", batch: "2025", dobYear: 2008 },
    2: { session: "2025-2026", batch: "2025", dobYear: 2007 },
    3: { session: "2024-2025", batch: "2024", dobYear: 2007 },
    4: { session: "2024-2025", batch: "2024", dobYear: 2006 },
    5: { session: "2023-2024", batch: "2023", dobYear: 2006 },
    6: { session: "2023-2024", batch: "2023", dobYear: 2005 },
    7: { session: "2022-2023", batch: "2022", dobYear: 2005 },
};

const MALE_NAMES = [
    "Md. Rakibul Islam",
    "Mehedi Hasan",
    "Md. Sakib Al Hasan",
    "Fahim Ahmed",
    "Md. Naimur Rahman",
    "Ashraful Islam",
    "Md. Mahmudul Hasan",
    "Sajidul Islam",
    "Md. Tariqul Alam",
    "Rashedul Islam",
    "Md. Jubaer Hossain",
    "Kamrul Hasan",
    "Md. Sabbir Hossain",
    "Imran Hossain",
    "Md. Redwanul Haque",
    "Nayeem Uddin",
    "Md. Towhidul Islam",
    "Shahriar Kabir",
    "Md. Habibullah",
    "Muntasir Rahman",
    "Md. Omar Faruq",
    "Emon Chowdhury",
    "Md. Shariful Islam",
    "Saifur Rahman",
];

const FEMALE_NAMES = [
    "Tasnim Tabassum",
    "Farhana Akter",
    "Sadia Afrin",
    "Jannatul Ferdous",
    "Nusrat Jahan",
    "Marium Begum",
    "Lamia Islam",
    "Tanjina Akter",
    "Humayra Rahman",
    "Raisa Chowdhury",
    "Maliha Tabassum",
    "Fariha Sultana",
    "Afrin Jahan",
    "Sultana Razia",
    "Samia Akter",
    "Anika Tabassum",
    "Nadia Sultana",
    "Sharmeen Akter",
    "Mahjabin Rahman",
    "Zarin Tasnim",
    "Israt Jahan",
    "Umme Habiba",
    "Fabiha Noor",
    "Tasmia Rahman",
];

const ADDRESSES = [
    { address: "Sadar Hospital Road, Feni Sadar", city: "Feni", district: "Feni" },
    { address: "Master Para, Feni Sadar", city: "Feni", district: "Feni" },
    { address: "Mohipal, Feni Sadar", city: "Feni", district: "Feni" },
    { address: "Academy Road, Feni Sadar", city: "Feni", district: "Feni" },
    { address: "Trunk Road, Feni Sadar", city: "Feni", district: "Feni" },
    { address: "College Road, Feni Sadar", city: "Feni", district: "Feni" },
    { address: "Chhagalnaiya Bazar, Feni", city: "Chhagalnaiya", district: "Feni" },
    { address: "Daganbhuiyan Sadar, Feni", city: "Daganbhuiyan", district: "Feni" },
    { address: "Sonagazi Road, Feni", city: "Sonagazi", district: "Feni" },
    { address: "Parshuram Bazar, Feni", city: "Parshuram", district: "Feni" },
];

export const seedStudents = async () => {
    const departments = await prisma.department.findMany({
        where: { code: { not: "NT" } },
    });
    const semesters = await prisma.semester.findMany();

    const deptMap = new Map(departments.map((d) => [d.code, d.id]));
    const semMap = new Map(semesters.map((s) => [s.number, s.id]));

    if (departments.length === 0 || semesters.length === 0) {
        throw new Error("Departments or semesters must be seeded before students");
    }

    const registrar = await prisma.user.findUnique({
        where: { email: "registrar@fpi.edu.bd" },
    });

    // Core demo student accounts (preserved for consistent testing)
    const students: StudentSeedInput[] = [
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
            departmentCode: "CST",
            semesterNumber: 4,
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
            departmentCode: "CVT",
            semesterNumber: 2,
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
            departmentCode: "CST",
            semesterNumber: 4,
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
            departmentCode: "CVT",
            semesterNumber: 2,
            shift: Shift.DAY,
        },
    ];

    // Generate authentic BTEB Diploma students across all 6 departments, semesters 1, 2, 4, 6, and both shifts
    const deptOrder = ["CST", "CVT", "ET", "MT", "PT", "ARCH"];
    const targetSemesters = [1, 2, 4, 6];

    let rollCounter = 710101;
    let regCounter = 1502410001;
    let phoneCounter = 1820001001;
    let maleIdx = 0;
    let femaleIdx = 0;
    let addrIdx = 0;

    for (const deptCode of deptOrder) {
        for (const semNum of targetSemesters) {
            const meta = SESSION_BY_SEMESTER[semNum]!;
            for (const shift of [Shift.MORNING, Shift.DAY]) {
                const isFemale = (rollCounter % 2) === 0;
                const name = isFemale
                    ? FEMALE_NAMES[femaleIdx++ % FEMALE_NAMES.length]!
                    : MALE_NAMES[maleIdx++ % MALE_NAMES.length]!;
                const addr = ADDRESSES[addrIdx++ % ADDRESSES.length]!;
                const roll = String(rollCounter++);
                const registrationNo = String(regCounter++);
                const phone = `+880${phoneCounter++}`;
                const slug = deptCode.toLowerCase();

                students.push({
                    loginId: roll,
                    roll,
                    registrationNo,
                    name,
                    email: `${slug}.s${semNum}.${shift.toLowerCase()}.${roll}@fpi.edu.bd`,
                    gender: isFemale ? Gender.FEMALE : Gender.MALE,
                    phone,
                    address: addr.address,
                    city: addr.city,
                    district: addr.district,
                    session: meta.session,
                    batch: meta.batch,
                    dob: new Date(`${meta.dobYear}-0${(semNum % 9) + 1}-15`),
                    departmentCode: deptCode,
                    semesterNumber: semNum,
                    shift,
                });
            }
        }
    }

    for (const s of students) {
        const departmentId = deptMap.get(s.departmentCode);
        const semesterId = semMap.get(s.semesterNumber);
        if (!departmentId || !semesterId) continue;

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
                regulation: BtebRegulation.REGULATION_2022,
                departmentId,
                semesterId,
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
                regulation: BtebRegulation.REGULATION_2022,
                departmentId,
                semesterId,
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
                remarks: "Verified and enrolled under BTEB Diploma in Engineering (Probidhan-2022)",
            },
            create: {
                studentId: studentRecord.id,
                status: AdmissionStatus.CONFIRMED,
                isFeeVerified: true,
                isDocumentVerified: true,
                confirmedById: registrar?.id ?? null,
                confirmedAt: new Date(),
                remarks: "Verified and enrolled under BTEB Diploma in Engineering (Probidhan-2022)",
            },
        });
    }

    console.log(
        `Students seeded successfully (${students.length} authentic BTEB Probidhan-2022 students across all 6 departments, MORNING & DAY shifts)`
    );
};
