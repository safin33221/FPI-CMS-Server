import { Role, Shift } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import AppError from "../error/AppError.js";
import httpCode from "./httpStatus.js";

export type LeadershipScope =
    | {
          unbounded: true;
          departmentIds: null;
          allowedShifts: null;
      }
    | {
          unbounded: false;
          departmentId: string;
          allowedShifts: Shift[];
          isDepartmentHead: boolean;
          isMorningCi: boolean;
          isDayCi: boolean;
      };

const UNBOUNDED_ROLES = new Set<string>([
    Role.ADMIN,
    Role.PRINCIPAL,
    Role.VICE_PRINCIPAL,
    Role.REGISTRAR,
    Role.EXAM_CONTROLLER,
]);

/**
 * Resolves department and shift leadership scope for the authenticated user.
 * - ADMIN / PRINCIPAL / VICE_PRINCIPAL (and institute-wide operators): unbounded
 * - DEPARTMENT_HEAD: department from headId (fallback teacher.departmentId), all shifts
 * - CHIEF_INSTRUCTOR: strictly derived from Department.morningCiId / dayCiId
 */
export async function getLeadershipScope(
    userId: string,
    role: string
): Promise<LeadershipScope> {
    if (UNBOUNDED_ROLES.has(role)) {
        return {
            unbounded: true,
            departmentIds: null,
            allowedShifts: null,
        };
    }

    const teacher = await prisma.teacher.findUnique({
        where: { userId },
        include: {
            headedDepartment: {
                select: { id: true, morningCiId: true, dayCiId: true },
            },
            morningCiDepartments: {
                select: { id: true },
            },
            dayCiDepartments: {
                select: { id: true },
            },
            department: {
                select: { id: true, morningCiId: true, dayCiId: true },
            },
        },
    });

    if (!teacher) {
        throw new AppError(
            httpCode.NOT_FOUND,
            "Teacher profile not found for this account"
        );
    }

    if (role === Role.DEPARTMENT_HEAD) {
        const dept = teacher.headedDepartment ?? teacher.department;
        if (!dept) {
            throw new AppError(
                httpCode.NOT_FOUND,
                "No department associated with this Department Head account"
            );
        }

        const isMorningCi =
            dept.morningCiId === teacher.id ||
            teacher.morningCiDepartments.some((d) => d.id === dept.id);
        const isDayCi =
            dept.dayCiId === teacher.id ||
            teacher.dayCiDepartments.some((d) => d.id === dept.id);

        return {
            unbounded: false,
            departmentId: dept.id,
            allowedShifts: [Shift.MORNING, Shift.DAY],
            isDepartmentHead: true,
            isMorningCi,
            isDayCi,
        };
    }

    if (role === Role.CHIEF_INSTRUCTOR) {
        const morningDept = teacher.morningCiDepartments[0];
        const dayDept = teacher.dayCiDepartments[0];
        const targetDept = morningDept ?? dayDept;

        if (!targetDept) {
            throw new AppError(
                httpCode.FORBIDDEN,
                "No shift-scoped Chief Instructor assignment found for this account"
            );
        }

        const departmentId = targetDept.id;
        const isMorningCi = teacher.morningCiDepartments.some(
            (d) => d.id === departmentId
        );
        const isDayCi = teacher.dayCiDepartments.some(
            (d) => d.id === departmentId
        );

        const allowedShifts: Shift[] = [];
        if (isMorningCi) allowedShifts.push(Shift.MORNING);
        if (isDayCi) allowedShifts.push(Shift.DAY);

        return {
            unbounded: false,
            departmentId,
            allowedShifts,
            isDepartmentHead: false,
            isMorningCi,
            isDayCi,
        };
    }

    throw new AppError(
        httpCode.FORBIDDEN,
        "Role does not have department leadership scope"
    );
}
