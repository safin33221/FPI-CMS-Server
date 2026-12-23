import type {
    Request,
    Response,
    NextFunction,
} from "express";

import { z } from "zod";
import catchAsync from "../../utils/catchAsync.js";

import sendResponse from "../../utils/sendResponse.js";
import httpCode from "../../utils/httpStatus.js";

import { staffService } from "./staff.service.js";

const createStaff = catchAsync(
    async (
        req: Request,
        res: Response,
        _next: NextFunction
    ) => {
        const result =
            await staffService.createStaff(
                req.body
            );

        sendResponse(res, {
            status: httpCode.CREATED,
            success: true,
            message:
                "Staff created successfully",
            data: result,
        });
    }
);

const getAllStaff = catchAsync(
    async (
        req: Request,
        res: Response,
        _next: NextFunction
    ) => {
        const result =
            await staffService.getAllStaff();

        sendResponse(res, {
            status: httpCode.OK,
            success: true,
            message:
                "Staff retrieved successfully",
            data: result,
        });
    }
);
const getDepartmentTeachers = catchAsync(
    async (
        req: Request,
        res: Response,
        _next: NextFunction
    ) => {
        const result =
            await staffService.getDepartmentTeachers(req.user.id);

        sendResponse(res, {
            status: httpCode.OK,
            success: true,
            message:
                "Staff retrieved successfully",
            data: result,
        });
    }
);

const getSingleStaff = catchAsync(
    async (
        req: Request,
        res: Response,
        _next: NextFunction
    ) => {
        const result =
            await staffService.getSingleStaff(
                req.params.id as string
            );

        sendResponse(res, {
            status: httpCode.OK,
            success: true,
            message:
                "Staff retrieved successfully",
            data: result,
        });
    }
);

const updateTeacherShiftSchema = z.object({
    primaryShift: z.enum(["MORNING", "DAY"]).nullable(),
});

const updateTeacherShift = catchAsync(
    async (
        req: Request,
        res: Response,
        _next: NextFunction
    ) => {
        const parsed = updateTeacherShiftSchema.parse(req.body);
        const result = await staffService.updateTeacherShift(
            (req as any).user,
            String(req.params.teacherId),
            parsed.primaryShift
        );

        sendResponse(res, {
            status: httpCode.OK,
            success: true,
            message: parsed.primaryShift
                ? "Teacher shift updated successfully"
                : "Teacher shift removed successfully",
            data: result,
        });
    }
);

export const staffController = {
    createStaff,
    getAllStaff,
    getDepartmentTeachers,
    getSingleStaff,
    updateTeacherShift,
};