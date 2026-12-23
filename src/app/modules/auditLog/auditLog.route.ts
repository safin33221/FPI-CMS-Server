import { Role } from "@prisma/client";
import { Router } from "express";
import { authenticate } from "../../middleware/Authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { auditLogController } from "./auditLog.controller.js";

const router: Router = Router();

router.get(
    "/",
    authenticate,
    authorize(Role.ADMIN, Role.PRINCIPAL, Role.VICE_PRINCIPAL),
    auditLogController.getAuditLogs
);

export const AuditLogRoutes = router;
