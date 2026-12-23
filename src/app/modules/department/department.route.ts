import { Role } from "@prisma/client";
import { Router } from "express";

import { authenticate } from "../../middleware/Authenticate.js";
import { authorize } from "../../middleware/authorize.js";

import { departmentController } from "./department.controller.js";

const router: Router = Router();

router.post(
    "/",
    authenticate,
    authorize(Role.ADMIN),
    departmentController.createDepartment
);

router.get(
    "/",
    authenticate,
    departmentController.getAllDepartment
);

router.get(
    "/:id",
    authenticate,
    departmentController.getSingleDepartment
);

router.patch(
    "/:id/leadership",
    authenticate,
    authorize(Role.ADMIN, Role.PRINCIPAL),
    departmentController.updateDepartmentLeadership
);

router.patch(
    "/:id",
    authenticate,
    authorize(Role.ADMIN),
    departmentController.updateDepartment
);

router.delete(
    "/:id",
    authenticate,
    authorize(Role.ADMIN),
    departmentController.deleteDepartment
);

export const DepartmentRoutes: Router = router;