import { Role } from '@prisma/client';
import express, { Router } from 'express';
import { AdmissionControllers } from './admission.controller.js';
import { authenticate } from '../../middleware/Authenticate.js';
import { authorize } from '../../middleware/authorize.js';

const router: Router = express.Router();

router.post(
    "/:studentId/confirm",
    authenticate,
    authorize(Role.REGISTRAR, Role.ADMIN),
    AdmissionControllers.confirmAdmission
);

export const AdmissionRoute = router