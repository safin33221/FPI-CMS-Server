import { Role } from "@prisma/client";
import { Router } from "express";

import { studentImportController } from "./studentImport.controller.js";
import { authenticate } from "../../middleware/Authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { createUploader } from "../../middleware/upload.js";

const router: Router = Router();

router.post(
    "/preview",
    authenticate,
    authorize(Role.REGISTRAR, Role.ADMIN),
    createUploader("file", "excel"),
    studentImportController.previewImport
);

router.get(
    "/preview/:fileId",
    authenticate,
    authorize(Role.REGISTRAR, Role.ADMIN),
    studentImportController.getPreview
);

router.post(
    "/commit/:fileId",
    authenticate,
    authorize(Role.REGISTRAR, Role.ADMIN),
    createUploader("file", "excel"),
    studentImportController.commitImport
);

export const StudentImportRoutes = router;