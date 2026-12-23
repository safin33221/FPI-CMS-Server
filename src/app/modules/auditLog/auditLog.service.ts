import { Prisma, SystemAuditAction } from "@prisma/client";
import { prisma } from "../../../lib/prisma.js";

export interface AuditLogQuery {
    page?: number | undefined;
    limit?: number | undefined;
    action?: SystemAuditAction | undefined;
    entityType?: string | undefined;
    actorId?: string | undefined;
    fromDate?: string | undefined;
    toDate?: string | undefined;
    search?: string | undefined;
}

const getAuditLogs = async (query: AuditLogQuery) => {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const skip = (page - 1) * limit;

    const where: Prisma.SystemAuditLogWhereInput = {};

    if (query.action && Object.values(SystemAuditAction).includes(query.action)) {
        where.action = query.action;
    }

    if (query.entityType) {
        where.entityType = query.entityType;
    }

    if (query.actorId) {
        where.actorId = query.actorId;
    }

    if (query.fromDate || query.toDate) {
        where.createdAt = {
            ...(query.fromDate ? { gte: new Date(`${query.fromDate}T00:00:00.000Z`) } : {}),
            ...(query.toDate ? { lte: new Date(`${query.toDate}T23:59:59.999Z`) } : {}),
        };
    }

    if (query.search) {
        const term = query.search.trim();
        if (term) {
            where.OR = [
                { summary: { contains: term, mode: "insensitive" } },
                { entityType: { contains: term, mode: "insensitive" } },
                { entityId: { contains: term, mode: "insensitive" } },
                { actor: { name: { contains: term, mode: "insensitive" } } },
                { actor: { loginId: { contains: term, mode: "insensitive" } } },
            ];
        }
    }

    const [logs, total] = await Promise.all([
        prisma.systemAuditLog.findMany({
            where,
            skip,
            take: limit,
            orderBy: { createdAt: "desc" },
            include: {
                actor: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                        loginId: true,
                        role: true,
                    },
                },
            },
        }),
        prisma.systemAuditLog.count({ where }),
    ]);

    return {
        meta: {
            page,
            limit,
            total,
            totalPage: Math.ceil(total / limit),
        },
        data: logs,
    };
};

export const auditLogService = {
    getAuditLogs,
};
