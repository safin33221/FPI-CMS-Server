import type { Request, Response } from "express";
import catchAsync from "../../utils/catchAsync.js";
import httpCode from "../../utils/httpStatus.js";
import sendResponse from "../../utils/sendResponse.js";
import { executiveDashboardService } from "./executiveDashboard.service.js";

const getExecutiveOverview = catchAsync(async (_req: Request, res: Response) => {
    const result = await executiveDashboardService.getExecutiveOverview();

    sendResponse(res, {
        status: httpCode.OK,
        success: true,
        message: "Executive overview retrieved successfully",
        data: result,
    });
});

export const executiveDashboardController = {
    getExecutiveOverview,
};
