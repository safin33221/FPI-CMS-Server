import { Role } from "@prisma/client";
import { Router } from "express";
import { authenticate } from "../../middleware/Authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { executiveDashboardController } from "./executiveDashboard.controller.js";

const router: Router = Router();

router.get(
    "/overview",
    authenticate,
    authorize(Role.PRINCIPAL, Role.VICE_PRINCIPAL, Role.ADMIN),
    executiveDashboardController.getExecutiveOverview
);

export const ExecutiveDashboardRoutes = router;
