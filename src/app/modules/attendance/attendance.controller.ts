import { Role } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import catchAsync from "../../utils/catchAsync.js";
import sendResponse from "../../utils/sendResponse.js";
import httpCode from "../../utils/httpStatus.js";
import { attendanceService } from "./attendance.service.js";
import {
    manualOverrideSchema,
    startSessionSchema,
    submitWirelessSchema,
    updateConfigSchema,
    updateSessionStatusSchema,
    verifyScanSchema,
} from "./attendance.validation.js";

const startSession = catchAsync(
    async (req: Request, res: Response, _next: NextFunction) => {
        const parsed = startSessionSchema.parse(req.body);
        const result = await attendanceService.startOrResumeSession(
            req.user.id,
            parsed
        );
        sendResponse(res, {
            status: httpCode.OK,
            success: true,
            message: "QR attendance session started",
            data: result,
        });
    }
);

const getQrToken = catchAsync(
    async (req: Request, res: Response, _next: NextFunction) => {
        const result = await attendanceService.getQrToken(
            req.user.id,
            req.params.sessionId as string
        );
        sendResponse(res, {
            status: httpCode.OK,
            success: true,
            message: "QR token generated",
            data: result,
        });
    }
);

const getLiveFeed = catchAsync(
    async (req: Request, res: Response, _next: NextFunction) => {
        const result = await attendanceService.getSessionLiveFeed(
            req.user.id,
            req.params.sessionId as string
        );
        sendResponse(res, {
            status: httpCode.OK,
            success: true,
            message: "Live attendance feed retrieved",
            data: result,
        });
    }
);

const updateSessionStatus = catchAsync(
    async (req: Request, res: Response, _next: NextFunction) => {
        const parsed = updateSessionStatusSchema.parse(req.body);
        const result = await attendanceService.updateSessionStatus(
            req.user.id,
            req.params.sessionId as string,
            parsed.status
        );
        sendResponse(res, {
            status: httpCode.OK,
            success: true,
            message: `Session ${parsed.status.toLowerCase()}`,
            data: result,
        });
    }
);

const manualOverride = catchAsync(
    async (req: Request, res: Response, _next: NextFunction) => {
        const parsed = manualOverrideSchema.parse(req.body);
        const result = await attendanceService.manualOverride(
            req.user.id,
            req.params.sessionId as string,
            parsed
        );
        sendResponse(res, {
            status: httpCode.OK,
            success: true,
            message: "Attendance updated",
            data: result,
        });
    }
);

const verifyScan = catchAsync(
    async (req: Request, res: Response, _next: NextFunction) => {
        const parsed = verifyScanSchema.parse(req.body);
        const ip =
            (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() ||
            req.ip;
        const result = await attendanceService.verifyScan(req.user.id, parsed, ip);
        sendResponse(res, {
            status: httpCode.OK,
            success: true,
            message: result.message,
            data: result,
        });
    }
);

const getStudentActiveSessions = catchAsync(
    async (req: Request, res: Response, _next: NextFunction) => {
        const result = await attendanceService.getStudentActiveSessions(
            req.user.id
        );
        sendResponse(res, {
            status: httpCode.OK,
            success: true,
            message: "Active attendance sessions retrieved",
            data: result,
        });
    }
);

const submitWirelessAttendance = catchAsync(
    async (req: Request, res: Response, _next: NextFunction) => {
        const parsed = submitWirelessSchema.parse(req.body);
        const ip =
            (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() ||
            req.ip;
        const result = await attendanceService.submitWirelessAttendance(
            req.user.id,
            parsed,
            ip
        );
        sendResponse(res, {
            status: httpCode.OK,
            success: true,
            message: result.message,
            data: result,
        });
    }
);

const resetStudentDevice = catchAsync(
    async (req: Request, res: Response, _next: NextFunction) => {
        const result = await attendanceService.resetStudentDevice(
            req.params.studentId as string,
            req.user.id,
            req.user.role as Role
        );
        sendResponse(res, {
            status: httpCode.OK,
            success: true,
            message: "Student bound device reset successfully",
            data: result,
        });
    }
);

const getConfig = catchAsync(
    async (_req: Request, res: Response, _next: NextFunction) => {
        const result = await attendanceService.getConfig();
        sendResponse(res, {
            status: httpCode.OK,
            success: true,
            message: "Attendance configuration retrieved",
            data: result,
        });
    }
);

const updateConfig = catchAsync(
    async (req: Request, res: Response, _next: NextFunction) => {
        const parsed = updateConfigSchema.parse(req.body);
        const result = await attendanceService.updateConfig(parsed, {
            id: req.user.id,
            role: req.user.role,
        });
        sendResponse(res, {
            status: httpCode.OK,
            success: true,
            message: "Attendance configuration updated",
            data: result,
        });
    }
);

export const attendanceController = {
    startSession,
    getQrToken,
    getLiveFeed,
    updateSessionStatus,
    manualOverride,
    verifyScan,
    getStudentActiveSessions,
    submitWirelessAttendance,
    resetStudentDevice,
    getConfig,
    updateConfig,
};
