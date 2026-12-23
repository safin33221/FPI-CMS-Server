import type { NextFunction, Request, Response } from "express";
import catchAsync from "../../utils/catchAsync.js";
import sendResponse from "../../utils/sendResponse.js";
import httpCode from "../../utils/httpStatus.js";
import { studentDashboardService } from "./studentDashboard.service.js";

const getOverview = catchAsync(
    async (req: Request, res: Response, _next: NextFunction) => {
        const result = await studentDashboardService.getStudentOverview(req.user.id);
        sendResponse(res, {
            status: httpCode.OK,
            success: true,
            message: "Student dashboard overview retrieved successfully",
            data: result,
        });
    }
);

const getSubjects = catchAsync(
    async (req: Request, res: Response, _next: NextFunction) => {
        const result = await studentDashboardService.getStudentSubjects(req.user.id);
        sendResponse(res, {
            status: httpCode.OK,
            success: true,
            message: "Student subjects retrieved successfully",
            data: result,
        });
    }
);

const getAttendance = catchAsync(
    async (req: Request, res: Response, _next: NextFunction) => {
        const result = await studentDashboardService.getStudentAttendance(req.user.id);
        sendResponse(res, {
            status: httpCode.OK,
            success: true,
            message: "Student attendance retrieved successfully",
            data: result,
        });
    }
);

const getResults = catchAsync(
    async (req: Request, res: Response, _next: NextFunction) => {
        const result = await studentDashboardService.getStudentResults(req.user.id);
        sendResponse(res, {
            status: httpCode.OK,
            success: true,
            message: "Student results retrieved successfully",
            data: result,
        });
    }
);

const getFees = catchAsync(
    async (req: Request, res: Response, _next: NextFunction) => {
        const result = await studentDashboardService.getStudentFees(req.user.id);
        sendResponse(res, {
            status: httpCode.OK,
            success: true,
            message: "Student fees retrieved successfully",
            data: result,
        });
    }
);

export const studentDashboardController = {
    getOverview,
    getSubjects,
    getAttendance,
    getResults,
    getFees,
};
