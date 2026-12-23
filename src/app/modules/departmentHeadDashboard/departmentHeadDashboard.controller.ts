import type { NextFunction, Request, Response } from "express";
import { Shift } from "@prisma/client";
import catchAsync from "../../utils/catchAsync.js";
import sendResponse from "../../utils/sendResponse.js";
import httpCode from "../../utils/httpStatus.js";
import { departmentHeadDashboardService } from "./departmentHeadDashboard.service.js";

const getOverview = catchAsync(
    async (req: Request, res: Response, _next: NextFunction) => {
        const userId = req.user.id;
        const role = req.user.role;
        const rawShift = typeof req.query.shift === "string" ? req.query.shift.toUpperCase() : undefined;
        const requestedShift =
            rawShift === Shift.MORNING || rawShift === Shift.DAY ? (rawShift as Shift) : undefined;
        const result = await departmentHeadDashboardService.getDepartmentHeadOverview(
            userId,
            role,
            requestedShift
        );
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
