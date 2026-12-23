import type { NextFunction, Request, Response } from "express";
import catchAsync from "../../utils/catchAsync.js";
import sendResponse from "../../utils/sendResponse.js";
import httpCode from "../../utils/httpStatus.js";
import { departmentHeadDashboardService } from "./departmentHeadDashboard.service.js";

const getOverview = catchAsync(
    async (req: Request, res: Response, _next: NextFunction) => {
        const userId = req.user.id;
        const result = await departmentHeadDashboardService.getDepartmentHeadOverview(userId);
        sendResponse(res, {
            status: httpCode.OK,
            success: true,
            message: "Department head dashboard overview retrieved successfully",
            data: result,
        });
    }
);

export const departmentHeadDashboardController = {
    getOverview,
};
