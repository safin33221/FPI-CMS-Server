import express, { Router } from 'express';
import multer from 'multer';
import { tmpdir } from 'node:os';
import { StudentController } from './student.controller.js';
import { authenticate } from '../../middleware/Authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { Role } from '@prisma/client';


const router: Router = express.Router();

router.patch(
    "/bulk-board-roll",
    authenticate,
    authorize(Role.ADMIN, Role.REGISTRAR),
    StudentController.bulkUpdateBoardRolls
);

router.post(
    "/",
    authenticate,
    authorize(Role.ADMIN, Role.REGISTRAR),
    StudentController.createStudent
);

router.patch(
    "/:id/transfer-out",
    authenticate,
    authorize(Role.ADMIN, Role.REGISTRAR),
    StudentController.transferOutStudent
);

router.patch(
    "/:id",
    authenticate,
    authorize(Role.ADMIN, Role.REGISTRAR),
    StudentController.updateStudent
);

router.get("/:id",
    authenticate,
    authorize(Role.ADMIN, Role.REGISTRAR, Role.DEPARTMENT_HEAD, Role.CHIEF_INSTRUCTOR),
    StudentController.getSingleStudent)
router.get("/",
    authenticate,
    authorize(Role.ADMIN, Role.REGISTRAR, Role.DEPARTMENT_HEAD, Role.CHIEF_INSTRUCTOR),
    StudentController.getAllStudent)


router.post('/verify-student', StudentController.verifyStudent);


export const StudentRoutes: Router = router;
