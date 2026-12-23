import { Role } from "@prisma/client";
import { Router } from "express";
import { authenticate } from "../../middleware/Authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { departmentHeadDashboardController } from "./departmentHeadDashboard.controller.js";

const router: Router = Router();

router.get(
    "/overview",
    authenticate,
    authorize(Role.DEPARTMENT_HEAD, Role.CHIEF_INSTRUCTOR),
    departmentHeadDashboardController.getOverview
);

export const DepartmentHeadDashboardRoutes = router;
