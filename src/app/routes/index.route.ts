import express, { Router } from "express";
import { authRoute } from "../modules/auth/auth.route.js";
import { StudentRoutes } from "../modules/student/student.route.js";
import { UserRoutes } from "../modules/user/user.route.js";
import { DepartmentRoutes } from "../modules/department/department.route.js";
import { SemesterRoutes } from "../modules/semester/semester.route.js";
import { StaffRoutes } from "../modules/staff/staff.route.js";
import { StudentImportRoutes } from "../modules/student-Import/studentImport.route.js";
import { SubjectRoutes } from "../modules/subject/subject.route.js";
import { SubjectAssignmentRoutes } from "../modules/subjectAssignment/subjectAssignment.route.js";
import { AdmissionRoute } from "../modules/admisson/admission.route.js";
import { RoomRoutes } from "../modules/room/room.route.js";
import { RoutineRoutes } from "../modules/routine/routine.route.js";
import { AcademicSessionRoutes } from "../modules/academicSession/academicSession.route.js";
import { AdminDashboardRoutes } from "../modules/adminDashboard/adminDashboard.route.js";
import { DepartmentHeadDashboardRoutes } from "../modules/departmentHeadDashboard/departmentHeadDashboard.route.js";
import { RegistrarDashboardRoutes } from "../modules/registrarDashboard/registrarDashboard.route.js";
import { TeacherDashboardRoutes } from "../modules/teacherDashboard/teacherDashboard.route.js";
import { StudentDashboardRoutes } from "../modules/studentDashboard/studentDashboard.route.js";
import { AttendanceRoutes } from "../modules/attendance/attendance.route.js";
import { AuditLogRoutes } from "../modules/auditLog/auditLog.route.js";
import { ExecutiveDashboardRoutes } from "../modules/executiveDashboard/executiveDashboard.route.js";
import { ResultRoutes } from "../modules/result/result.route.js";

const router: Router = express.Router();

const modulesRoutes = [
    {
        path: "/auth",
        route: authRoute
    },
    {
        path: "/user",
        route: UserRoutes
    },
    {
        path: "/department",
        route: DepartmentRoutes
    },
    {
        path: "/semester",
        route: SemesterRoutes
    },
    {
        path: "/staff",
        route: StaffRoutes
    },
    {
        path: "/student-import",
        route: StudentImportRoutes
    },
    {
        path: "/student",
        route: StudentRoutes
    },
    {
        path: "/subjects",
        route: SubjectRoutes
    },
    {
        path: "/subject-assignment",
        route: SubjectAssignmentRoutes
    },
    {
        path: "/admissions",
        route: AdmissionRoute
    },
    {
        path: "/rooms",
        route: RoomRoutes
    },
    {
        path: "/routines",
        route: RoutineRoutes
    },
    {
        path: "/academic-sessions",
        route: AcademicSessionRoutes
    },
    {
        path: "/admin-dashboard",
        route: AdminDashboardRoutes
    },
    {
        path: "/department-head-dashboard",
        route: DepartmentHeadDashboardRoutes
    },
    {
        path: "/registrar-dashboard",
        route: RegistrarDashboardRoutes
    },
    {
        path: "/teacher-dashboard",
        route: TeacherDashboardRoutes
    },
    {
        path: "/student-dashboard",
        route: StudentDashboardRoutes
    },
    {
        path: "/attendance",
        route: AttendanceRoutes
    },
    {
        path: "/audit-logs",
        route: AuditLogRoutes
    },
    {
        path: "/executive-dashboard",
        route: ExecutiveDashboardRoutes
    },
    {
        path: "/results",
        route: ResultRoutes
    },
]


modulesRoutes.forEach((module) => router.use(module.path, module.route));

export default router;
