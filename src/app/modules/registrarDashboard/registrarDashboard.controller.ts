import type { NextFunction, Request, Response } from "express";
import catchAsync from "../../utils/catchAsync.js";
import sendResponse from "../../utils/sendResponse.js";
import httpCode from "../../utils/httpStatus.js";
import { registrarDashboardService } from "./registrarDashboard.service.js";

const getOverview = catchAsync(
    async (_req: Request, res: Response, _next: NextFunction) => {
        const result = await registrarDashboardService.getRegistrarOverview();
        sendResponse(res, {
            status: httpCode.OK,
            success: true,
            message: "Registrar overview retrieved successfully",
            data: result,
        });
    }
);

const getRegistrations = catchAsync(
    async (req: Request, res: Response, _next: NextFunction) => {
        const result = await registrarDashboardService.getRegistrations({
            departmentId: req.query.departmentId as string | undefined,
            semesterId: req.query.semesterId as string | undefined,
            status: req.query.status as string | undefined,
            search: req.query.search as string | undefined,
        });
        sendResponse(res, {
            status: httpCode.OK,
            success: true,
            message: "Student registrations retrieved successfully",
            data: result,
        });
    }
);

const promoteStudents = catchAsync(
    async (req: Request, res: Response, _next: NextFunction) => {
        const result = await registrarDashboardService.promoteStudents(req.body);
        sendResponse(res, {
            status: httpCode.OK,
            success: true,
            message: `${result.promotedCount} student(s) promoted to ${result.targetSemester.name}`,
            data: result,
        });
    }
);

const getDocuments = catchAsync(
    async (req: Request, res: Response, _next: NextFunction) => {
        const result = await registrarDashboardService.getDocumentsVerificationList({
            departmentId: req.query.departmentId as string | undefined,
            status: req.query.status as string | undefined,
        });
        sendResponse(res, {
            status: httpCode.OK,
            success: true,
            message: "Document verification records retrieved successfully",
            data: result,
        });
    }
);

const verifyDocument = catchAsync(
    async (req: Request, res: Response, _next: NextFunction) => {
        const admissionId = String(req.params.admissionId);
        const result = await registrarDashboardService.updateDocumentVerification(
            admissionId,
            req.body
        );
        sendResponse(res, {
            status: httpCode.OK,
            success: true,
            message: "Verification status updated successfully",
            data: result,
        });
    }
);

export const registrarDashboardController = {
    getOverview,
    getRegistrations,
    promoteStudents,
    getDocuments,
    verifyDocument,
};
