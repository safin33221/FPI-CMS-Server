import type { Request, Response } from "express";
import type { BacklogFailType, BacklogStatus } from "@prisma/client";
import catchAsync from "../../utils/catchAsync.js";
import sendResponse from "../../utils/sendResponse.js";
import httpCode from "../../utils/httpStatus.js";
import AppError from "../../error/AppError.js";
import { resultService } from "./result.service.js";
import {
    clearBacklogSchema,
    createBatchSchema,
    importCommitSchema,
    manualResultSchema,
    reScrutinySchema,
} from "./result.validation.js";

const getBatches = catchAsync(async (req: Request, res: Response) => {
    const user = (req as any).user;
    const data = await resultService.getBatches(user, {
        ...(typeof req.query.departmentId === "string" ? { departmentId: req.query.departmentId } : {}),
        ...(typeof req.query.semesterId === "string" ? { semesterId: req.query.semesterId } : {}),
        ...(typeof req.query.publishStatus === "string" ? { publishStatus: req.query.publishStatus } : {}),
    });

    sendResponse(res, {
        status: httpCode.OK,
        success: true,
        message: "Result batches retrieved successfully",
        data,
    });
});

const getBatchById = catchAsync(async (req: Request, res: Response) => {
    const user = (req as any).user;
    const batchId = String(req.params.batchId);
    const data = await resultService.getBatchById(user, batchId);

    sendResponse(res, {
        status: httpCode.OK,
        success: true,
        message: "Result batch details retrieved successfully",
        data,
    });
});

const createBatch = catchAsync(async (req: Request, res: Response) => {
    const user = (req as any).user;
    const parsed = createBatchSchema.parse(req.body);
    const data = await resultService.createBatch(user, parsed, req.ip);

    sendResponse(res, {
        status: httpCode.CREATED,
        success: true,
        message: "Draft result batch created successfully",
        data,
    });
});

const importPreview = catchAsync(async (req: Request, res: Response) => {
    if (!req.file) {
        throw new AppError(httpCode.BAD_REQUEST, "Please upload a CSV or Excel file");
    }
    const batchId = String(req.params.batchId);
    const data = await resultService.importPreview(batchId, req.file.path);

    sendResponse(res, {
        status: httpCode.OK,
        success: true,
        message: "Result import preview generated",
        data,
    });
});

const importCommit = catchAsync(async (req: Request, res: Response) => {
    const user = (req as any).user;
    const batchId = String(req.params.batchId);
    const parsed = importCommitSchema.parse(req.body);
    const data = await resultService.importCommit(user, batchId, parsed.rows, req.ip);

    sendResponse(res, {
        status: httpCode.OK,
        success: true,
        message: "Result batch imported successfully",
        data,
    });
});

const upsertManualResult = catchAsync(async (req: Request, res: Response) => {
    const user = (req as any).user;
    const batchId = String(req.params.batchId);
    const parsed = manualResultSchema.parse(req.body);
    const data = await resultService.upsertManualResult(user, batchId, parsed, req.ip);

    sendResponse(res, {
        status: httpCode.OK,
        success: true,
        message: "Student result saved successfully",
        data,
    });
});

const reScrutinyUpdate = catchAsync(async (req: Request, res: Response) => {
    const user = (req as any).user;
    const id = String(req.params.id);
    const parsed = reScrutinySchema.parse(req.body);
    const data = await resultService.reScrutinyUpdate(user, id, parsed, req.ip);

    sendResponse(res, {
        status: httpCode.OK,
        success: true,
        message: "Result updated via re-scrutiny",
        data,
    });
});

const getResultRevisions = catchAsync(async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const data = await resultService.getResultRevisions(id);

    sendResponse(res, {
        status: httpCode.OK,
        success: true,
        message: "Result revision history retrieved",
        data,
    });
});

const clearBacklog = catchAsync(async (req: Request, res: Response) => {
    const user = (req as any).user;
    const id = String(req.params.id);
    const parsed = clearBacklogSchema.parse(req.body ?? {});
    const data = await resultService.clearBacklog(user, id, parsed, req.ip);

    sendResponse(res, {
        status: httpCode.OK,
        success: true,
        message: "Referred backlog marked as cleared",
        data,
    });
});

const publishBatch = catchAsync(async (req: Request, res: Response) => {
    const user = (req as any).user;
    const batchId = String(req.params.batchId);
    const data = await resultService.publishBatch(user, batchId, req.ip);

    sendResponse(res, {
        status: httpCode.OK,
        success: true,
        message: "Result batch published successfully",
        data,
    });
});

const getPromotionPreview = catchAsync(async (req: Request, res: Response) => {
    const user = (req as any).user;
    const batchId = String(req.params.batchId);
    const data = await resultService.getPromotionPreview(user, batchId);

    sendResponse(res, {
        status: httpCode.OK,
        success: true,
        message: "Promotion preview generated",
        data,
    });
});

const executePromotion = catchAsync(async (req: Request, res: Response) => {
    const user = (req as any).user;
    const batchId = String(req.params.batchId);
    const data = await resultService.executePromotion(user, batchId, req.ip);

    sendResponse(res, {
        status: httpCode.OK,
        success: true,
        message: "Semester promotion executed successfully",
        data,
    });
});

const getStudentMyResults = catchAsync(async (req: Request, res: Response) => {
    const user = (req as any).user;
    const data = await resultService.getStudentMyResults(user);

    sendResponse(res, {
        status: httpCode.OK,
        success: true,
        message: "Student published results retrieved",
        data,
    });
});

const getBacklogs = catchAsync(async (req: Request, res: Response) => {
    const user = (req as any).user;
    const data = await resultService.getBacklogs(user, {
        ...(typeof req.query.departmentId === "string" ? { departmentId: req.query.departmentId } : {}),
        ...(typeof req.query.semesterId === "string" ? { semesterId: req.query.semesterId } : {}),
        ...(typeof req.query.subjectCode === "string" ? { subjectCode: req.query.subjectCode } : {}),
        ...(typeof req.query.failType === "string" ? { failType: req.query.failType as BacklogFailType } : {}),
        ...(typeof req.query.status === "string" ? { status: req.query.status as BacklogStatus } : {}),
        ...(typeof req.query.search === "string" ? { search: req.query.search } : {}),
    });

    sendResponse(res, {
        status: httpCode.OK,
        success: true,
        message: "Referred backlogs retrieved",
        data,
    });
});

export const resultController = {
    getBatches,
    getBatchById,
    createBatch,
    importPreview,
    importCommit,
    upsertManualResult,
    reScrutinyUpdate,
    getResultRevisions,
    clearBacklog,
    publishBatch,
    getPromotionPreview,
    executePromotion,
    getStudentMyResults,
    getBacklogs,
};
