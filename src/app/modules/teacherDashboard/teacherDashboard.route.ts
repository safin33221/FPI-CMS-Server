import { Role } from "@prisma/client";
import { Router } from "express";
import { authenticate } from "../../middleware/Authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { teacherDashboardController } from "./teacherDashboard.controller.js";

const router: Router = Router();

router.use(
    authenticate,
    authorize(Role.TEACHER, Role.CHIEF_INSTRUCTOR, Role.DEPARTMENT_HEAD)
);

router.get("/overview", teacherDashboardController.getOverview);
router.get("/classes", teacherDashboardController.getClasses);
router.get(
    "/classes/:subjectAssignmentId/students",
    teacherDashboardController.getClassStudents
);
router.get("/attendance", teacherDashboardController.getAttendanceSheet);
router.post("/attendance", teacherDashboardController.saveAttendance);
router.get("/marks", teacherDashboardController.getMarksSheet);
router.post("/marks", teacherDashboardController.saveMarks);

export const TeacherDashboardRoutes = router;
