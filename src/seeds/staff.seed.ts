import { Gender, Role, Shift, TeacherShift } from "@prisma/client";
import bcrypt from "bcrypt";
import { prisma } from "../lib/prisma.js";

interface AdminStaffSeed {
    loginId: string;
    name: string;
    email: string;
    role: Role;
    gender: Gender;
    phone: string;
    address: string;
    city: string;
    district: string;
}

interface TeacherSeed {
    loginId: string;
    name: string;
    email: string;
    role: Role;
    gender: Gender;
    phone: string;
    address: string;
    city: string;
    district: string;
    departmentCode: string;
    designation: string;
    qualification: string;
    joiningDate: string;
    experienceYears: number;
    shift?: TeacherShift;
    isDepartmentHead?: boolean;
    ciShift?: Shift;
}

export const seedStaffAndTeachers = async () => {
    const administrativeStaff: AdminStaffSeed[] = [
        {
            loginId: "10003",
            name: "Md. Anwarul Haque",
            email: "registrar@fpi.edu.bd",
            role: Role.REGISTRAR,
            gender: Gender.MALE,
            phone: "+8801711000003",
            address: "Academic Para, Trunk Road, Feni Sadar",
            city: "Feni",
            district: "Feni",
        },
        {
            loginId: "10004",
            name: "Md. Shafiqul Islam",
            email: "accounts@fpi.edu.bd",
            role: Role.ACCOUNTANT,
            gender: Gender.MALE,
            phone: "+8801711000004",
            address: "Doctor Para, Feni Sadar",
            city: "Feni",
            district: "Feni",
        },
        {
            loginId: "10005",
            name: "Engr. Kamrul Hasan",
            email: "exam.controller@fpi.edu.bd",
            role: Role.EXAM_CONTROLLER,
            gender: Gender.MALE,
            phone: "+8801711000005",
            address: "Mizan Road, Feni Sadar",
            city: "Feni",
            district: "Feni",
        },
    ];

    for (const staff of administrativeStaff) {
        const existing = await prisma.user.findUnique({
            where: { email: staff.email },
        });
        if (!existing) {
            const hashedPassword = await bcrypt.hash(`FPI@${staff.loginId}`, 10);
            await prisma.user.create({
                data: {
                    loginId: staff.loginId,
                    name: staff.name,
                    email: staff.email,
                    password: hashedPassword,
                    role: staff.role,
                    gender: staff.gender,
                    phone: staff.phone,
                    address: staff.address,
                    city: staff.city,
                    district: staff.district,
                    isVerified: true,
                    isActive: true,
                    mustChangePassword: false,
                },
            });
        }
    }

    const teachers: TeacherSeed[] = [
        // Civil Technology (CVT)
        {
            loginId: "20101",
            name: "Engr. Md. Nurul Alam",
            email: "nurul.alam.cvt@fpi.edu.bd",
            role: Role.DEPARTMENT_HEAD,
            gender: Gender.MALE,
            phone: "+8801712000101",
            address: "Shahid Shahidullah Kaiser Road, Feni Sadar",
            city: "Feni",
            district: "Feni",
            departmentCode: "CVT",
            designation: "Chief Instructor & Head of Department (Civil)",
            qualification: "B.Sc. in Civil Engineering (CUET)",
            joiningDate: "2008-03-15",
            experienceYears: 18,
            isDepartmentHead: true,
        },
        {
            loginId: "20102",
            name: "Engr. Farhana Yasmin",
            email: "farhana.yasmin.cvt@fpi.edu.bd",
            role: Role.TEACHER,
            gender: Gender.FEMALE,
            phone: "+8801712000102",
            address: "Mohipal, Feni Sadar",
            city: "Feni",
            district: "Feni",
            departmentCode: "CVT",
            designation: "Instructor (Civil)",
            qualification: "B.Sc. in Civil Engineering (DUET)",
            joiningDate: "2015-07-01",
            experienceYears: 11,
        },
        {
            loginId: "20103",
            name: "Md. Tariqul Islam",
            email: "tariqul.islam.cvt@fpi.edu.bd",
            role: Role.TEACHER,
            gender: Gender.MALE,
            phone: "+8801712000103",
            address: "Daganbhuiyan Road, Feni",
            city: "Daganbhuiyan",
            district: "Feni",
            departmentCode: "CVT",
            designation: "Junior Instructor (Civil)",
            qualification: "Diploma in Civil Engineering (FPI), B.Sc. (DUET)",
            joiningDate: "2019-01-10",
            experienceYears: 7,
        },

        // Computer Science and Technology (CST)
        {
            loginId: "20201",
            name: "Engr. Md. Mahbubur Rahman",
            email: "mahbubur.rahman.cst@fpi.edu.bd",
            role: Role.DEPARTMENT_HEAD,
            gender: Gender.MALE,
            phone: "+8801712000201",
            address: "Police Line Road, Feni Sadar",
            city: "Feni",
            district: "Feni",
            departmentCode: "CST",
            designation: "Chief Instructor & Head of Department (CST)",
            qualification: "M.Sc. in CSE (BUET)",
            joiningDate: "2010-05-02",
            experienceYears: 16,
            isDepartmentHead: true,
        },
        {
            loginId: "20202",
            name: "Engr. Nusrat Jahan",
            email: "nusrat.jahan.cst@fpi.edu.bd",
            role: Role.TEACHER,
            gender: Gender.FEMALE,
            phone: "+8801712000202",
            address: "Santi Company Road, Feni Sadar",
            city: "Feni",
            district: "Feni",
            departmentCode: "CST",
            designation: "Instructor (Computer Science & Technology)",
            qualification: "B.Sc. in CSE (CUET)",
            joiningDate: "2016-09-12",
            experienceYears: 10,
        },
        {
            loginId: "20203",
            name: "Md. Tanjim Ahmed",
            email: "tanjim.ahmed.cst@fpi.edu.bd",
            role: Role.TEACHER,
            gender: Gender.MALE,
            phone: "+8801712000203",
            address: "Master Para, Feni Sadar",
            city: "Feni",
            district: "Feni",
            departmentCode: "CST",
            designation: "Junior Instructor (CST)",
            qualification: "B.Sc. in CSE (DUET)",
            joiningDate: "2021-02-14",
            experienceYears: 5,
        },

        // Electrical Technology (ET)
        {
            loginId: "20301",
            name: "Engr. Md. Ashraful Alam",
            email: "ashraful.alam.et@fpi.edu.bd",
            role: Role.DEPARTMENT_HEAD,
            gender: Gender.MALE,
            phone: "+8801712000301",
            address: "Pathanbari Road, Feni Sadar",
            city: "Feni",
            district: "Feni",
            departmentCode: "ET",
            designation: "Chief Instructor & Head of Department (Electrical)",
            qualification: "B.Sc. in EEE (RUET)",
            joiningDate: "2009-04-20",
            experienceYears: 17,
            isDepartmentHead: true,
        },
        {
            loginId: "20302",
            name: "Engr. Md. Rezaul Karim",
            email: "rezaul.karim.et@fpi.edu.bd",
            role: Role.TEACHER,
            gender: Gender.MALE,
            phone: "+8801712000302",
            address: "Chhagalnaiya Road, Feni",
            city: "Chhagalnaiya",
            district: "Feni",
            departmentCode: "ET",
            designation: "Instructor (Electrical)",
            qualification: "B.Sc. in EEE (DUET)",
            joiningDate: "2014-11-05",
            experienceYears: 12,
        },
        {
            loginId: "20303",
            name: "Tahmina Akter",
            email: "tahmina.akter.et@fpi.edu.bd",
            role: Role.TEACHER,
            gender: Gender.FEMALE,
            phone: "+8801712000303",
            address: "Sadar Hospital Road, Feni",
            city: "Feni",
            district: "Feni",
            departmentCode: "ET",
            designation: "Junior Instructor (Electrical)",
            qualification: "Diploma in Electrical Engineering, B.Sc. in EEE",
            joiningDate: "2020-08-18",
            experienceYears: 6,
        },

        // Mechanical Technology (MT)
        {
            loginId: "20401",
            name: "Engr. Md. Delwar Hossain",
            email: "delwar.hossain.mt@fpi.edu.bd",
            role: Role.DEPARTMENT_HEAD,
            gender: Gender.MALE,
            phone: "+8801712000401",
            address: "Feni Polytechnic Staff Quarter, Feni Sadar",
            city: "Feni",
            district: "Feni",
            departmentCode: "MT",
            designation: "Chief Instructor & Head of Department (Mechanical)",
            qualification: "B.Sc. in Mechanical Engineering (KUET)",
            joiningDate: "2007-06-10",
            experienceYears: 19,
            isDepartmentHead: true,
        },
        {
            loginId: "20402",
            name: "Engr. Md. Saiful Islam",
            email: "saiful.islam.mt@fpi.edu.bd",
            role: Role.TEACHER,
            gender: Gender.MALE,
            phone: "+8801712000402",
            address: "Kandirpar, Cumilla",
            city: "Cumilla",
            district: "Cumilla",
            departmentCode: "MT",
            designation: "Instructor (Mechanical)",
            qualification: "B.Sc. in Mechanical Engineering (DUET)",
            joiningDate: "2016-01-25",
            experienceYears: 10,
        },

        // Power Technology (PT)
        {
            loginId: "20501",
            name: "Engr. Md. Zahurul Islam",
            email: "zahurul.islam.pt@fpi.edu.bd",
            role: Role.DEPARTMENT_HEAD,
            gender: Gender.MALE,
            phone: "+8801712000501",
            address: "Feni Polytechnic Staff Quarter, Feni Sadar",
            city: "Feni",
            district: "Feni",
            departmentCode: "PT",
            designation: "Chief Instructor & Head of Department (Power)",
            qualification: "B.Sc. in Mechanical Engineering (CUET)",
            joiningDate: "2011-02-12",
            experienceYears: 15,
            isDepartmentHead: true,
        },
        {
            loginId: "20502",
            name: "Md. Moniruzzaman",
            email: "moniruzzaman.pt@fpi.edu.bd",
            role: Role.TEACHER,
            gender: Gender.MALE,
            phone: "+8801712000502",
            address: "Maijdee Court, Noakhali",
            city: "Noakhali",
            district: "Noakhali",
            departmentCode: "PT",
            designation: "Instructor (Power)",
            qualification: "B.Sc. in Mechanical Engineering (DUET)",
            joiningDate: "2017-06-04",
            experienceYears: 9,
        },

        // Architecture Technology (ARCH)
        {
            loginId: "20601",
            name: "Ar. Md. Imran Hossain",
            email: "imran.hossain.arch@fpi.edu.bd",
            role: Role.DEPARTMENT_HEAD,
            gender: Gender.MALE,
            phone: "+8801712000601",
            address: "Nasirabad Housing Society, Chattogram",
            city: "Chattogram",
            district: "Chattogram",
            departmentCode: "ARCH",
            designation: "Chief Instructor & Head of Department (Architecture)",
            qualification: "B.Arch (BUET)",
            joiningDate: "2012-09-01",
            experienceYears: 14,
            isDepartmentHead: true,
        },
        {
            loginId: "20602",
            name: "Ar. Sadia Afrin",
            email: "sadia.afrin.arch@fpi.edu.bd",
            role: Role.TEACHER,
            gender: Gender.FEMALE,
            phone: "+8801712000602",
            address: "Rampur, Feni Sadar",
            city: "Feni",
            district: "Feni",
            departmentCode: "ARCH",
            designation: "Instructor (Architecture)",
            qualification: "B.Arch (CUET)",
            joiningDate: "2018-04-15",
            experienceYears: 8,
        },

        // Non-Tech Department (NT)
        {
            loginId: "20701",
            name: "Dr. Md. Abdus Salam",
            email: "abdus.salam.nt@fpi.edu.bd",
            role: Role.DEPARTMENT_HEAD,
            gender: Gender.MALE,
            phone: "+8801712000701",
            address: "College Road, Feni Sadar",
            city: "Feni",
            district: "Feni",
            departmentCode: "NT",
            designation: "Chief Instructor & Head of Department (Non-Tech)",
            qualification: "M.Sc., Ph.D. in Mathematics (University of Chittagong)",
            joiningDate: "2006-08-01",
            experienceYears: 20,
            isDepartmentHead: true,
        },
        {
            loginId: "20702",
            name: "Taslima Begum",
            email: "taslima.begum.nt@fpi.edu.bd",
            role: Role.TEACHER,
            gender: Gender.FEMALE,
            phone: "+8801712000702",
            address: "Ukil Para, Feni Sadar",
            city: "Feni",
            district: "Feni",
            departmentCode: "NT",
            designation: "Instructor (English)",
            qualification: "M.A. in English Literature (University of Dhaka)",
            joiningDate: "2013-03-11",
            experienceYears: 13,
        },
        {
            loginId: "20703",
            name: "Md. Jahangir Alam",
            email: "jahangir.alam.nt@fpi.edu.bd",
            role: Role.TEACHER,
            gender: Gender.MALE,
            phone: "+8801712000703",
            address: "Sonagazi Road, Feni",
            city: "Feni",
            district: "Feni",
            departmentCode: "NT",
            designation: "Instructor (Physics)",
            qualification: "M.Sc. in Physics (University of Chittagong)",
            joiningDate: "2015-01-19",
            experienceYears: 11,
        },
        {
            loginId: "20704",
            name: "Shirin Akter",
            email: "shirin.akter.nt@fpi.edu.bd",
            role: Role.TEACHER,
            gender: Gender.FEMALE,
            phone: "+8801712000704",
            address: "Academy Road, Feni Sadar",
            city: "Feni",
            district: "Feni",
            departmentCode: "NT",
            designation: "Instructor (Chemistry & Bangla)",
            qualification: "M.Sc. in Chemistry (Jagannath University)",
            joiningDate: "2017-10-08",
            experienceYears: 9,
        },
        // Shift-locked Chief Instructors (MORNING & DAY) for CST & CVT
        {
            loginId: "20801",
            name: "Engr. Md.Kamruzzaman (Morning CI - CST)",
            email: "ci.morning.cst@fpi.edu.bd",
            role: Role.CHIEF_INSTRUCTOR,
            gender: Gender.MALE,
            phone: "+8801712000801",
            address: "Trunk Road, Feni Sadar",
            city: "Feni",
            district: "Feni",
            departmentCode: "CST",
            designation: "Chief Instructor (Morning Shift - CST)",
            qualification: "B.Sc. in CSE (DUET)",
            joiningDate: "2011-02-01",
            experienceYears: 15,
            shift: TeacherShift.MORNING,
            ciShift: Shift.MORNING,
        },
        {
            loginId: "20802",
            name: "Engr. Nusrat Jahan (Day CI - CST)",
            email: "ci.day.cst@fpi.edu.bd",
            role: Role.CHIEF_INSTRUCTOR,
            gender: Gender.FEMALE,
            phone: "+8801712000802",
            address: "Sadar Hospital Road, Feni Sadar",
            city: "Feni",
            district: "Feni",
            departmentCode: "CST",
            designation: "Chief Instructor (Day Shift - CST)",
            qualification: "B.Sc. in CSE (CUET)",
            joiningDate: "2012-04-15",
            experienceYears: 14,
            shift: TeacherShift.DAY,
            ciShift: Shift.DAY,
        },
        {
            loginId: "20803",
            name: "Engr. Md. Rafiqul Islam (Morning CI - CVT)",
            email: "ci.morning.cvt@fpi.edu.bd",
            role: Role.CHIEF_INSTRUCTOR,
            gender: Gender.MALE,
            phone: "+8801712000803",
            address: "Mohipal, Feni Sadar",
            city: "Feni",
            district: "Feni",
            departmentCode: "CVT",
            designation: "Chief Instructor (Morning Shift - CVT)",
            qualification: "B.Sc. in Civil Engineering (DUET)",
            joiningDate: "2010-08-01",
            experienceYears: 16,
            shift: TeacherShift.MORNING,
            ciShift: Shift.MORNING,
        },
        {
            loginId: "20804",
            name: "Engr. Tahmina Akter (Day CI - CVT)",
            email: "ci.day.cvt@fpi.edu.bd",
            role: Role.CHIEF_INSTRUCTOR,
            gender: Gender.FEMALE,
            phone: "+8801712000804",
            address: "Academy Road, Feni Sadar",
            city: "Feni",
            district: "Feni",
            departmentCode: "CVT",
            designation: "Chief Instructor (Day Shift - CVT)",
            qualification: "B.Sc. in Civil Engineering (CUET)",
            joiningDate: "2013-03-10",
            experienceYears: 13,
            shift: TeacherShift.DAY,
            ciShift: Shift.DAY,
        },
    ];

    let teacherIndex = 0;
    for (const t of teachers) {
        const dept = await prisma.department.findUnique({
            where: { code: t.departmentCode },
        });
        if (!dept) {
            throw new Error(`Department not found for code: ${t.departmentCode}`);
        }

        const resolvedTeacherShift: TeacherShift = t.isDepartmentHead
            ? TeacherShift.BOTH
            : t.shift ??
              (teacherIndex % 3 === 0
                  ? TeacherShift.MORNING
                  : teacherIndex % 3 === 1
                    ? TeacherShift.DAY
                    : TeacherShift.BOTH);
        teacherIndex++;

        const resolvedPrimaryShift: Shift | null =
            resolvedTeacherShift === TeacherShift.BOTH
                ? null
                : (resolvedTeacherShift as Shift);

        let user = await prisma.user.findUnique({
            where: { email: t.email },
        });

        if (!user) {
            const hashedPassword = await bcrypt.hash(`FPI@${t.loginId}`, 10);
            user = await prisma.user.create({
                data: {
                    loginId: t.loginId,
                    name: t.name,
                    email: t.email,
                    password: hashedPassword,
                    role: t.role,
                    gender: t.gender,
                    phone: t.phone,
                    address: t.address,
                    city: t.city,
                    district: t.district,
                    isVerified: true,
                    isActive: true,
                    mustChangePassword: false,
                },
            });
        }

        const teacherRecord = await prisma.teacher.upsert({
            where: { userId: user.id },
            update: {
                designation: t.designation,
                qualification: t.qualification,
                shift: resolvedTeacherShift,
                primaryShift: resolvedPrimaryShift,
                joiningDate: new Date(t.joiningDate),
                experienceYears: t.experienceYears,
                departmentId: dept.id,
            },
            create: {
                userId: user.id,
                teacherId: t.loginId,
                designation: t.designation,
                qualification: t.qualification,
                shift: resolvedTeacherShift,
                primaryShift: resolvedPrimaryShift,
                joiningDate: new Date(t.joiningDate),
                experienceYears: t.experienceYears,
                departmentId: dept.id,
            },
        });

        if (t.isDepartmentHead) {
            await prisma.department.update({
                where: { id: dept.id },
                data: { headId: teacherRecord.id },
            });
        }
        if (t.ciShift === Shift.MORNING) {
            await prisma.department.update({
                where: { id: dept.id },
                data: { morningCiId: teacherRecord.id },
            });
        }
        if (t.ciShift === Shift.DAY) {
            await prisma.department.update({
                where: { id: dept.id },
                data: { dayCiId: teacherRecord.id },
            });
        }
    }

    console.log("Administrative staff, department heads, and teachers seeded successfully");
};
