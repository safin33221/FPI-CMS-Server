import { Role } from "@prisma/client";
import { Router } from "express";
import { authenticate } from "../../middleware/Authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { adminDashboardController } from "./adminDashboard.controller.js";

const router: Router = Router();

router.get(
    "/overview",
    authenticate,
    authorize(Role.ADMIN, Role.PRINCIPAL),
    adminDashboardController.getAdminOverview
);

router.get(
    "/reports",
    authenticate,
    authorize(Role.ADMIN, Role.PRINCIPAL),
    adminDashboardController.getAdminReport
);

router.get(
    "/system-health",
    authenticate,
    authorize(Role.ADMIN, Role.PRINCIPAL),
    adminDashboardController.getSystemHealth
);

export const AdminDashboardRoutes = router;
