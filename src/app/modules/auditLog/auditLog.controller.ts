import { SystemAuditAction } from "@prisma/client";
import type { Request, Response } from "express";
import catchAsync from "../../utils/catchAsync.js";
import httpCode from "../../utils/httpStatus.js";
import sendResponse from "../../utils/sendResponse.js";
import { auditLogService } from "./auditLog.service.js";

const getAuditLogs = catchAsync(async (req: Request, res: Response) => {
    const query = {
        page: req.query.page ? Number(req.query.page) : undefined,
        limit: req.query.limit ? Number(req.query.limit) : undefined,
        action:
            typeof req.query.action === "string"
                ? (req.query.action as SystemAuditAction)
                : undefined,
        entityType:
            typeof req.query.entityType === "string"
                ? req.query.entityType
                : undefined,
        actorId:
            typeof req.query.actorId === "string" ? req.query.actorId : undefined,
        fromDate:
            typeof req.query.fromDate === "string" ? req.query.fromDate : undefined,
        toDate:
            typeof req.query.toDate === "string" ? req.query.toDate : undefined,
        search:
            typeof req.query.search === "string" ? req.query.search : undefined,
    };

    const result = await auditLogService.getAuditLogs(query);

    sendResponse(res, {
        status: httpCode.OK,
        success: true,
        message: "Audit logs retrieved successfully",
        meta: result.meta,
        data: result.data,
    });
});

export const auditLogController = {
    getAuditLogs,
};
