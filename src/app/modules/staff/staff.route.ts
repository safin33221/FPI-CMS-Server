import { Router } from "express";

import { staffController } from "./staff.controller.js";

import { authenticate } from "../../middleware/Authenticate.js";
import { Role } from "@prisma/client";
import { authorize } from "../../middleware/authorize.js";

const router: Router = Router();

router.post(
    "/",
    authenticate,
    authorize(Role.ADMIN),
    staffController.createStaff
);

router.get(
    "/department/teachers",
    authenticate,
    authorize(
        Role.ADMIN,
        Role.PRINCIPAL,
        Role.VICE_PRINCIPAL,
        Role.REGISTRAR,
        Role.DEPARTMENT_HEAD,
        Role.TEACHER,
        Role.STUDENT
    ),
    staffController.getDepartmentTeachers
);

router.patch(
    "/teachers/:teacherId/shift",
    authenticate,
    authorize(Role.DEPARTMENT_HEAD, Role.ADMIN),
    staffController.updateTeacherShift
);

router.get(
    "/",
    authenticate,
    authorize(
        Role.ADMIN,
        Role.PRINCIPAL,
        Role.VICE_PRINCIPAL,
        Role.REGISTRAR,
        Role.DEPARTMENT_HEAD,
        Role.TEACHER
    ),
    staffController.getAllStaff
);

router.get(
    "/:id",
    authenticate,
    authorize(
        Role.ADMIN,
        Role.PRINCIPAL,
        Role.VICE_PRINCIPAL,
        Role.REGISTRAR,
        Role.DEPARTMENT_HEAD,
        Role.TEACHER
    ),
    staffController.getSingleStaff
);



export const StaffRoutes = router;