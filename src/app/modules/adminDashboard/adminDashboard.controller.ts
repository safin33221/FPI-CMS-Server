import type { NextFunction, Request, Response } from "express";
import catchAsync from "../../utils/catchAsync.js";
import sendResponse from "../../utils/sendResponse.js";
import httpCode from "../../utils/httpStatus.js";
import { adminDashboardService, type ReportType } from "./adminDashboard.service.js";

const getAdminOverview = catchAsync(
    async (_req: Request, res: Response, _next: NextFunction) => {
        const result = await adminDashboardService.getAdminOverview();
        sendResponse(res, {
            status: httpCode.OK,
            success: true,
            message: "Admin dashboard overview retrieved successfully",
            data: result,
        });
    }
);

const getAdminReport = catchAsync(
    async (req: Request, res: Response, _next: NextFunction) => {
        const type = (req.query.type as ReportType) || "departments";
        const departmentId = req.query.departmentId as string | undefined;
        const status = req.query.status as string | undefined;
        const role = req.query.role as string | undefined;

        const result = await adminDashboardService.getAdminReport({
            type,
            departmentId,
            status,
            role,
        });

        sendResponse(res, {
            status: httpCode.OK,
            success: true,
            message: "Admin report generated successfully",
            data: result,
        });
    }
);

const getSystemHealth = catchAsync(
    async (_req: Request, res: Response, _next: NextFunction) => {
        const result = await adminDashboardService.getSystemHealth();
        sendResponse(res, {
            status: httpCode.OK,
            success: true,
            message: "System health retrieved successfully",
            data: result,
        });
    }
);

export const adminDashboardController = {
    getAdminOverview,
    getAdminReport,
    getSystemHealth,
};
