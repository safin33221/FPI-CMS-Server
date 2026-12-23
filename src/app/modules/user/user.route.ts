import { Role } from "@prisma/client";
import { Router } from "express";
import { authenticate } from "../../middleware/Authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { userController } from "./user.controller.js";

const router: Router = Router();

// Self-service profile endpoints (authenticated user only)
router.get("/my-profile", authenticate, userController.getMyProfile);
router.patch("/update-profile", authenticate, userController.updateProfile);
router.patch("/upload-avatar", authenticate, userController.uploadAvatar);

// Admin / Principal user management endpoints
router.get(
    "/",
    authenticate,
    authorize(Role.ADMIN, Role.PRINCIPAL),
    userController.getAllUser
);

router.get(
    "/:id",
    authenticate,
    authorize(Role.ADMIN, Role.PRINCIPAL),
    userController.getSingleUser
);

router.patch(
    "/:id",
    authenticate,
    authorize(Role.ADMIN, Role.PRINCIPAL),
    userController.updateUser
);

router.patch(
    "/:id/status",
    authenticate,
    authorize(Role.ADMIN, Role.PRINCIPAL),
    userController.updateUserStatus
);

router.patch(
    "/:id/role",
    authenticate,
    authorize(Role.ADMIN),
    userController.updateUserRole
);

router.delete(
    "/:id",
    authenticate,
    authorize(Role.ADMIN),
    userController.deleteUser
);

export const UserRoutes: Router = router;
