import { Role } from "@prisma/client";
import { Router } from "express";
import { authenticate } from "../../middleware/Authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { attendanceController } from "./attendance.controller.js";

const router: Router = Router();

router.use(authenticate);

// Teacher QR session lifecycle
router.post(
    "/sessions/start",
    authorize(Role.TEACHER),
    attendanceController.startSession
);
router.get(
    "/sessions/:sessionId/token",
    authorize(Role.TEACHER),
    attendanceController.getQrToken
);
router.get(
    "/sessions/:sessionId/live-code",
    authorize(Role.TEACHER),
    attendanceController.getQrToken
);
router.get(
    "/sessions/:sessionId/live",
    authorize(Role.TEACHER),
    attendanceController.getLiveFeed
);
router.patch(
    "/sessions/:sessionId/status",
    authorize(Role.TEACHER),
    attendanceController.updateSessionStatus
);
router.patch(
    "/sessions/:sessionId/manual",
    authorize(Role.TEACHER),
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
    authorize(Role.ADMIN, Role.PRINCIPAL, Role.TEACHER, Role.STUDENT),
    attendanceController.getConfig
);
router.patch(
    "/config",
    authorize(Role.ADMIN, Role.PRINCIPAL),
    attendanceController.updateConfig
);

export const AttendanceRoutes = router;
