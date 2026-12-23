import { Role } from "@prisma/client";
import { Router } from "express";
import { authenticate } from "../../middleware/Authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { registrarDashboardController } from "./registrarDashboard.controller.js";

const router: Router = Router();

router.get(
    "/overview",
    authenticate,
    authorize(Role.REGISTRAR, Role.ADMIN),
    registrarDashboardController.getOverview
);

router.get(
    "/registrations",
    authenticate,
    authorize(Role.REGISTRAR, Role.ADMIN),
    registrarDashboardController.getRegistrations
);

router.post(
    "/promote",
    authenticate,
    authorize(Role.REGISTRAR, Role.ADMIN),
    registrarDashboardController.promoteStudents
);

router.get(
    "/documents",
    authenticate,
    authorize(Role.REGISTRAR, Role.ADMIN),
    registrarDashboardController.getDocuments
);

router.patch(
    "/documents/:admissionId/verify",
    authenticate,
    authorize(Role.REGISTRAR, Role.ADMIN),
    registrarDashboardController.verifyDocument
);

export const RegistrarDashboardRoutes = router;
