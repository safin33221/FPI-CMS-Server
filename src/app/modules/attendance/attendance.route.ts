import { Role } from "@prisma/client";
import { Router } from "express";
import { authenticate } from "../../middleware/Authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { attendanceController } from "./attendance.controller.js";

const router: Router = Router();

const TEACHING_ROLES = [
    Role.TEACHER,
    Role.CHIEF_INSTRUCTOR,
    Role.DEPARTMENT_HEAD,
];

router.use(authenticate);

// Teacher / Leader QR session lifecycle (for classes they personally teach)
router.post(
    "/sessions/start",
    authorize(...TEACHING_ROLES),
    attendanceController.startSession
);
router.get(
    "/sessions/:sessionId/token",
    authorize(...TEACHING_ROLES),
    attendanceController.getQrToken
);
router.get(
    "/sessions/:sessionId/live-code",
    authorize(...TEACHING_ROLES),
    attendanceController.getQrToken
);
router.get(
    "/sessions/:sessionId/live",
    authorize(...TEACHING_ROLES),
    attendanceController.getLiveFeed
);
router.patch(
    "/sessions/:sessionId/status",
    authorize(...TEACHING_ROLES),
    attendanceController.updateSessionStatus
);
router.post(
    "/sessions/:sessionId/status",
    authorize(...TEACHING_ROLES),
    attendanceController.updateSessionStatus
);
router.patch(
    "/sessions/:sessionId/manual",
    authorize(...TEACHING_ROLES),
    attendanceController.manualOverride
);

// Student wireless check-in & QR scan verification
router.get(
    "/student/active-sessions",
    authorize(Role.STUDENT),
    attendanceController.getStudentActiveSessions
);
router.post(
    "/submit",
    authorize(Role.STUDENT),
    attendanceController.submitWirelessAttendance
);
router.post(
    "/scan",
    authorize(Role.STUDENT),
    attendanceController.verifyScan
);

// Device reset (Teacher, Department Head, Chief Instructor, Admin, Principal)
router.post(
    "/students/:studentId/reset-device",
    authorize(
        Role.TEACHER,
        Role.DEPARTMENT_HEAD,
        Role.CHIEF_INSTRUCTOR,
        Role.ADMIN,
        Role.PRINCIPAL
    ),
    attendanceController.resetStudentDevice
);

// Geofence & QR security configuration
router.get(
    "/config",
    authorize(Role.ADMIN, Role.PRINCIPAL, ...TEACHING_ROLES, Role.STUDENT),
    attendanceController.getConfig
);
router.patch(
    "/config",
    authorize(Role.ADMIN, Role.PRINCIPAL),
    attendanceController.updateConfig
);

export const AttendanceRoutes = router;
