import { Role } from "@prisma/client";
import { Router } from "express";
import { authenticate } from "../../middleware/Authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { studentDashboardController } from "./studentDashboard.controller.js";

const router: Router = Router();

router.use(authenticate, authorize(Role.STUDENT));

router.get("/overview", studentDashboardController.getOverview);
router.get("/subjects", studentDashboardController.getSubjects);
router.get("/attendance", studentDashboardController.getAttendance);
router.get("/results", studentDashboardController.getResults);
router.get("/fees", studentDashboardController.getFees);

export const StudentDashboardRoutes = router;
