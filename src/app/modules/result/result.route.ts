import { Role } from "@prisma/client";
import { Router } from "express";
import { authenticate } from "../../middleware/Authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { createUploader } from "../../middleware/upload.js";
import { resultController } from "./result.controller.js";

const router: Router = Router();

const EXAM_OPERATORS = [Role.EXAM_CONTROLLER, Role.ADMIN];
const RESULT_READERS = [
    Role.EXAM_CONTROLLER,
    Role.ADMIN,
    Role.PRINCIPAL,
    Role.VICE_PRINCIPAL,
    Role.DEPARTMENT_HEAD,
    Role.CHIEF_INSTRUCTOR,
    Role.REGISTRAR,
];

// Student self-service published results
router.get(
    "/student/me",
    authenticate,
    authorize(Role.STUDENT),
    resultController.getStudentMyResults
);

// Referred backlogs list (form fill-up & retake management)
router.get(
    "/backlogs",
    authenticate,
    authorize(...RESULT_READERS),
    resultController.getBacklogs
);

router.post(
    "/backlogs/:id/clear",
    authenticate,
    authorize(...EXAM_OPERATORS),
    resultController.clearBacklog
);

// Result batches
router.get(
    "/batches",
    authenticate,
    authorize(...RESULT_READERS),
    resultController.getBatches
);

router.post(
    "/batches",
    authenticate,
    authorize(...EXAM_OPERATORS),
    resultController.createBatch
);

router.get(
    "/batches/:batchId",
    authenticate,
    authorize(...RESULT_READERS),
    resultController.getBatchById
);

router.post(
    "/batches/:batchId/import-preview",
    authenticate,
    authorize(...EXAM_OPERATORS),
    createUploader("file", "excel"),
    resultController.importPreview
);

router.post(
    "/batches/:batchId/import-commit",
    authenticate,
    authorize(...EXAM_OPERATORS),
    resultController.importCommit
);

router.post(
    "/batches/:batchId/manual",
    authenticate,
    authorize(...EXAM_OPERATORS),
    resultController.upsertManualResult
);

router.patch(
    "/batches/:batchId/publish",
    authenticate,
    authorize(...EXAM_OPERATORS),
    resultController.publishBatch
);

router.get(
    "/batches/:batchId/promotion-preview",
    authenticate,
    authorize(...RESULT_READERS),
    resultController.getPromotionPreview
);

router.post(
    "/batches/:batchId/execute-promotion",
    authenticate,
    authorize(...EXAM_OPERATORS),
    resultController.executePromotion
);

// Re-scrutiny & revision history
router.get(
    "/:id/revisions",
    authenticate,
    authorize(...RESULT_READERS),
    resultController.getResultRevisions
);

router.patch(
    "/:id/re-scrutiny",
    authenticate,
    authorize(...EXAM_OPERATORS),
    resultController.reScrutinyUpdate
);

export const ResultRoutes = router;
