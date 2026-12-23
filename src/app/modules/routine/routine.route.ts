import { Role } from "@prisma/client";
import { Router } from "express";
import { authenticate } from "../../middleware/Authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { routineController } from "./routine.controller.js";

const router = Router();

router.get(
    "/",
    authenticate,
    authorize(
        Role.ADMIN,
        Role.PRINCIPAL,
        Role.VICE_PRINCIPAL,
        Role.DEPARTMENT_HEAD,
        Role.CHIEF_INSTRUCTOR,
        Role.TEACHER,
        Role.STUDENT
    ),
    routineController.getRoutines
);

router.post(
    "/",
    authenticate,
    authorize(Role.ADMIN, Role.DEPARTMENT_HEAD, Role.CHIEF_INSTRUCTOR),
    routineController.createRoutine
);

router.delete(
    "/:id",
    authenticate,
    authorize(Role.ADMIN, Role.DEPARTMENT_HEAD, Role.CHIEF_INSTRUCTOR),
    routineController.deleteRoutine
);

export const RoutineRoutes: Router = router;
