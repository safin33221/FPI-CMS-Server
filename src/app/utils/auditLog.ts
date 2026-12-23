import { Prisma, SystemAuditAction } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";

const SENSITIVE_KEYS = new Set([
    "password",
    "token",
    "sessionsecret",
    "accesstoken",
    "refreshtoken",
    "secret",
]);

function sanitizeValue(value: unknown): unknown {
    if (value === null || value === undefined) return value;
    if (value instanceof Date) return value.toISOString();
    if (Array.isArray(value)) return value.map(sanitizeValue);
    if (typeof value === "object") {
        const result: Record<string, unknown> = {};
        for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
            if (SENSITIVE_KEYS.has(key.toLowerCase())) {
                continue;
            }
            result[key] = sanitizeValue(val);
        }
        return result;
    }
    return value;
}

export interface RecordAuditLogParams {
    actorId?: string | null;
    actorRole: string;
    action: SystemAuditAction;
    entityType: string;
    entityId?: string | null;
    summary: string;
    metadata?: Record<string, unknown> | null;
    ipAddress?: string | null;
}

/**
 * Non-blocking, fail-safe audit logger for sensitive system mutations.
 * Never throws so primary transactions cannot fail due to audit logging.
 */
export async function recordAuditLog(
    params: RecordAuditLogParams,
    tx?: Prisma.TransactionClient
): Promise<void> {
    try {
        const client = tx ?? prisma;
        const sanitized = params.metadata
            ? (sanitizeValue(params.metadata) as Prisma.InputJsonValue)
            : undefined;

        await client.systemAuditLog.create({
            data: {
                actorId: params.actorId ?? null,
                actorRole: params.actorRole,
                action: params.action,
                entityType: params.entityType,
                entityId: params.entityId ?? null,
                summary: params.summary,
                ...(sanitized !== undefined ? { metadata: sanitized } : {}),
                ipAddress: params.ipAddress ?? null,
            },
        });
    } catch (error) {
        console.error("[SystemAuditLog] Failed to record audit log:", error);
    }
}
