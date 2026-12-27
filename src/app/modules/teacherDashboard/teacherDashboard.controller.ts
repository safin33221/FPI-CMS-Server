import type { NextFunction, Request, Response } from "express";
import { ExamType, Shift } from "@prisma/client";
import catchAsync from "../../utils/catchAsync.js";
import sendResponse from "../../utils/sendResponse.js";
import httpCode from "../../utils/httpStatus.js";
import AppError from "../../error/AppError.js";
import { getDhakaDateString } from "../attendance/attendance.utils.js";
import { teacherDashboardService } from "./teacherDashboard.service.js";

const parseShiftQuery = (raw: unknown): Shift | undefined => {
    if (typeof raw !== "string") return undefined;
    const upper = raw.toUpperCase();
    return upper === Shift.MORNING || upper === Shift.DAY ? (upper as Shift) : undefined;
};

const getOverview = catchAsync(
    async (req: Request, res: Response, _next: NextFunction) => {
        const shift = parseShiftQuery(req.query.shift);
        const result = await teacherDashboardService.getTeacherOverview(req.user.id, shift);
        sendResponse(res, {
            status: httpCode.OK,
            success: true,
            message: "Teacher dashboard overview retrieved successfully",
            data: result,
        });
    }
);

const getClasses = catchAsync(
    async (req: Request, res: Response, _next: NextFunction) => {
        const shift = parseShiftQuery(req.query.shift);
        const result = await teacherDashboardService.getTeacherClasses(req.user.id, shift);
        sendResponse(res, {
            status: httpCode.OK,
            success: true,
            message: "Teacher assigned classes retrieved successfully",
            data: result,
        });
    }
);

const getClassStudents = catchAsync(
    async (req: Request, res: Response, _next: NextFunction) => {
        const subjectAssignmentId = req.params.subjectAssignmentId as string;
        const shift = parseShiftQuery(req.query.shift);
        const result = await teacherDashboardService.getClassStudents(
            req.user.id,
            subjectAssignmentId,
            shift
        );
        sendResponse(res, {
            status: httpCode.OK,
            success: true,
            message: "Class students retrieved successfully",
            data: result,
        });
    }
);

const getAttendanceSheet = catchAsync(
    async (req: Request, res: Response, _next: NextFunction) => {
        const subjectAssignmentId =
            typeof req.query.subjectAssignmentId === "string"
                ? req.query.subjectAssignmentId
                : "";
        const date =
            typeof req.query.date === "string" && req.query.date
                ? req.query.date
                : getDhakaDateString();
        const shift = parseShiftQuery(req.query.shift);

        if (!subjectAssignmentId) {
            throw new AppError(
                httpCode.BAD_REQUEST,
                "subjectAssignmentId query parameter is required"
            );
        }

        const result = await teacherDashboardService.getAttendanceSheet(
            req.user.id,
            subjectAssignmentId,
            date,
            shift
        );
        sendResponse(res, {
            status: httpCode.OK,
            success: true,
            message: "Attendance sheet retrieved successfully",
            data: result,
        });
    }
);

const saveAttendance = catchAsync(
    async (req: Request, res: Response, _next: NextFunction) => {
        const result = await teacherDashboardService.saveAttendance(
            req.user.id,
            req.body
        );
        sendResponse(res, {
            status: httpCode.OK,
            success: true,
            message: "Attendance saved successfully",
            data: result,
        });
    }
);

const getMarksSheet = catchAsync(
    async (req: Request, res: Response, _next: NextFunction) => {
        const subjectAssignmentId = req.query.subjectAssignmentId as string;
        const examType =
            (req.query.examType as ExamType) || ExamType.MID_TERM;
        const shift = parseShiftQuery(req.query.shift);

        if (!subjectAssignmentId) {
            throw new AppError(
                httpCode.BAD_REQUEST,
                "subjectAssignmentId query parameter is required"
            );
        }

        const result = await teacherDashboardService.getMarksSheet(
            req.user.id,
            subjectAssignmentId,
            examType,
            shift
        );
        sendResponse(res, {
            status: httpCode.OK,
            success: true,
            message: "Marks sheet retrieved successfully",
            data: result,
        });
    }
);

const saveMarks = catchAsync(
    async (req: Request, res: Response, _next: NextFunction) => {
        const result = await teacherDashboardService.saveMarks(
            req.user.id,
            req.body
        );
        sendResponse(res, {
            status: httpCode.OK,
            success: true,
            message: "Marks saved successfully",
            data: result,
        });
    }
);

export const teacherDashboardController = {
    getOverview,
    getClasses,
    getClassStudents,
    getAttendanceSheet,
    saveAttendance,
    getMarksSheet,
    saveMarks,
};
