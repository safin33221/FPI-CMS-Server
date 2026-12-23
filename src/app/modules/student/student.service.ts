import { Prisma, Role, Shift, StudentStatus, SystemAuditAction } from "@prisma/client";

import { prisma } from "../../../lib/prisma.js";
import AppError from "../../error/AppError.js";
import { recordAuditLog } from "../../utils/auditLog.js";
import { getLeadershipScope } from "../../utils/departmentScope.js";
import httpCode from "../../utils/httpStatus.js";
import type {
  BulkBoardRollInput,
  CreateStudentInput,
  TransferOutInput,
  UpdateStudentInput,
} from "./student.validation.js";

const getAllStudent = async (
  query: {
    page?: number;
    limit?: number;
    search?: string;
    departmentId?: string;
    semesterId?: string;
    session?: string;
    shift?: Shift;
    status?: StudentStatus;
    gender?: string;
    sortBy?: string;
    sortOrder?: "asc" | "desc";
  },
  actor?: { id: string; role: string }
) => {
  const page = Number(query.page) || 1;
  const limit = Number(query.limit) || 10;
  const skip = (page - 1) * limit;


  const all = await prisma.student.findMany({

    select: {
      name: true,
      departmentId: true,
      department: {
        select: {
          name: true
        }
      }
    },
  });

  console.table(all);

  const where: Prisma.StudentWhereInput = {};

  //---------------------------------------
  // Search
  //---------------------------------------

  if (query.search) {
    where.OR = [
      {
        name: {
          contains: query.search,
          mode: "insensitive",
        },
      },
      {
        roll: {
          contains: query.search,
          mode: "insensitive",
        },
      },
      {
        registrationNo: {
          contains: query.search,
          mode: "insensitive",
        },
      },
      {
        phone: {
          contains: query.search,
          mode: "insensitive",
        },
      },
    ];
  }
  if (query.status) {
    where.status = query.status;
  }

  //---------------------------------------
  // Filters
  //---------------------------------------

  if (query.departmentId) {
    where.departmentId = query.departmentId;
  }

  if (query.semesterId) {
    where.semesterId = query.semesterId;
  }

  if (query.session) {
    where.session = query.session;
  }

  if (query.shift) {
    where.shift = query.shift;
  }

  if (actor) {
    const scope = await getLeadershipScope(actor.id, actor.role);
    if (!scope.unbounded) {
      if (query.departmentId && query.departmentId !== scope.departmentId) {
        throw new AppError(
          httpCode.FORBIDDEN,
          "You do not have access to students from another department"
        );
      }
      if (query.shift && !scope.allowedShifts.includes(query.shift)) {
        throw new AppError(
          httpCode.FORBIDDEN,
          "You do not have access to students from another shift"
        );
      }
      where.departmentId = scope.departmentId;
      where.shift = query.shift ? query.shift : { in: scope.allowedShifts };
    }
  }


  //---------------------------------------
  // Sorting
  //---------------------------------------

  const orderBy: Prisma.StudentOrderByWithRelationInput =
    query.sortBy
      ? {
        [query.sortBy]:
          query.sortOrder === "asc"
            ? "asc"
            : "desc",
      }
      : {
        createdAt: "desc",
      };

  //---------------------------------------

  const [students, total] =
    await Promise.all([
      prisma.student.findMany({
        where,

        // skip,
        // take: limit,

        orderBy,


        include: {
          department: {
            select: {
              id: true,
              name: true,
              code: true,
            },
          },



          semester: {
            select: {
              id: true,
              name: true,
              number: true,
            },
          },

          user: {
            select: {
              id: true,
              email: true,
              phone: true,
              loginId: true,
              isActive: true,
            },
          },
        },
      }),

      prisma.student.count({
        where,
      }),
    ]);

  //---------------------------------------

  return {
    meta: {
      page,
      limit,
      total,
      totalPage: Math.ceil(total / limit),
    },

    data: students,
  };
};

const getSingleStudent = async (
  id: string,
  actor?: { id: string; role: string }
) => {
  const student = await prisma.student.findUnique({
    where: {
      id,
    },

    include: {
      department: {
        select: {
          id: true,
          name: true,
          code: true,
        },
      },

      semester: {
        select: {
          id: true,
          name: true,
          number: true,
        },
      },

      user: {
        select: {
          id: true,
          email: true,
          phone: true,
          loginId: true,
          isActive: true,
          isVerified: true,
        },
      },

      admission: {
        include: {
          confirmedBy: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      },
    },
  });

  if (!student) {
    throw new AppError(httpCode.NOT_FOUND, "Student not found");
  }

  if (actor) {
    const scope = await getLeadershipScope(actor.id, actor.role);
    if (!scope.unbounded) {
      if (
        student.departmentId !== scope.departmentId ||
        !scope.allowedShifts.includes(student.shift)
      ) {
        throw new AppError(
          httpCode.FORBIDDEN,
          "You do not have access to this student"
        );
      }
    }
  }

  return student;
};

const verifyStudent = async (data: {
  roll: string;
  registrationNo: string;
  phone: string;
}) => {


  const student = await prisma.student.findFirst({
    where: {
      roll: data.roll,
      registrationNo: data.registrationNo,
      phone: data.phone,
    },
    select: {
      id: true,
      name: true,
      roll: true,
      registrationNo: true,
      dob: true,
      phone: true,

      department: {
        select: { name: true },
      },

      semester: {
        select: { name: true },
      },
    },
  })

  if (!student) {
    throw new AppError(httpCode.NOT_FOUND, "No matching student found. Please check your credentials.");
  }
  return {
    success: true,
    studentId: student.id,
    name: student.name,
    roll: student.roll,
    registrationNo: student.registrationNo,
    dob: student.dob,
    phone: student.phone,

    department: student.department?.name,
    semester: student.semester?.name,

  }
};

const createStudent = async (payload: CreateStudentInput) => {
  const [department, semester] = await Promise.all([
    prisma.department.findUnique({ where: { id: payload.departmentId }, select: { id: true } }),
    prisma.semester.findUnique({ where: { id: payload.semesterId }, select: { id: true } }),
  ]);

  if (!department) {
    throw new AppError(httpCode.NOT_FOUND, "Department not found");
  }
  if (!semester) {
    throw new AppError(httpCode.NOT_FOUND, "Semester not found");
  }

  if (payload.roll) {
    const existingRoll = await prisma.student.findUnique({ where: { roll: payload.roll }, select: { id: true } });
    if (existingRoll) {
      throw new AppError(httpCode.CONFLICT, "A student with this roll already exists");
    }
  }
  if (payload.registrationNo) {
    const existingReg = await prisma.student.findUnique({
      where: { registrationNo: payload.registrationNo },
      select: { id: true },
    });
    if (existingReg) {
      throw new AppError(httpCode.CONFLICT, "A student with this registration number already exists");
    }
  }

  return prisma.student.create({
    data: {
      name: payload.name,
      departmentId: payload.departmentId,
      semesterId: payload.semesterId,
      shift: payload.shift,
      roll: payload.roll ?? null,
      registrationNo: payload.registrationNo ?? null,
      session: payload.session ?? null,
      batch: payload.batch ?? null,
      phone: payload.phone ?? null,
      dob: payload.dob ? new Date(payload.dob) : null,
      isTransferredIn: payload.isTransferredIn ?? false,
      joinedSemester: payload.joinedSemester ?? 1,
      transferDate: payload.transferDate ? new Date(payload.transferDate) : null,
      tcNumber: payload.tcNumber ?? null,
    },
    include: {
      department: { select: { id: true, name: true, code: true } },
      semester: { select: { id: true, name: true, number: true } },
    },
  });
};

const updateStudent = async (
  id: string,
  payload: UpdateStudentInput,
  requesterRole: Role,
  actorId?: string
) => {
  const existing = await prisma.student.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError(httpCode.NOT_FOUND, "Student not found");
  }

  if (payload.shift !== undefined && payload.shift !== existing.shift) {
    if (requesterRole !== Role.ADMIN || payload.overrideShift !== true) {
      throw new AppError(
        httpCode.FORBIDDEN,
        "Shift is immutable after admission. Only ADMIN with explicit overrideShift flag can modify it."
      );
    }
  }

  const { overrideShift: _overrideShift, dob, transferDate, ...rest } = payload;

  const updateData: Prisma.StudentUpdateInput = {};
  if (rest.name !== undefined) updateData.name = rest.name;
  if (rest.roll !== undefined) updateData.roll = rest.roll;
  if (rest.registrationNo !== undefined) updateData.registrationNo = rest.registrationNo;
  if (rest.session !== undefined) updateData.session = rest.session;
  if (rest.batch !== undefined) updateData.batch = rest.batch;
  if (rest.phone !== undefined) updateData.phone = rest.phone;
  if (rest.status !== undefined) updateData.status = rest.status;
  if (rest.shift !== undefined) updateData.shift = rest.shift;
  if (rest.isTransferredIn !== undefined) updateData.isTransferredIn = rest.isTransferredIn;
  if (rest.joinedSemester !== undefined) updateData.joinedSemester = rest.joinedSemester;
  if (rest.tcNumber !== undefined) updateData.tcNumber = rest.tcNumber;
  if (rest.departmentId !== undefined) updateData.department = { connect: { id: rest.departmentId } };
  if (rest.semesterId !== undefined) updateData.semester = { connect: { id: rest.semesterId } };
  if (dob !== undefined) updateData.dob = dob ? new Date(dob) : null;
  if (transferDate !== undefined) updateData.transferDate = transferDate ? new Date(transferDate) : null;

  const updated = await prisma.student.update({
    where: { id },
    data: updateData,
    include: {
      department: { select: { id: true, name: true, code: true } },
      semester: { select: { id: true, name: true, number: true } },
    },
  });

  if (payload.shift !== undefined && payload.shift !== existing.shift) {
    await recordAuditLog({
      actorId: actorId ?? null,
      actorRole: requesterRole,
      action: SystemAuditAction.STUDENT_SHIFT_OVERRIDDEN,
      entityType: "Student",
      entityId: id,
      summary: `Admin overrode shift for ${existing.name} from ${existing.shift} to ${payload.shift}`,
      metadata: {
        before: { shift: existing.shift },
        after: { shift: payload.shift },
      },
    });
  }

  if (
    payload.status === StudentStatus.DROPPED_OUT &&
    existing.status !== StudentStatus.DROPPED_OUT
  ) {
    await recordAuditLog({
      actorId: actorId ?? null,
      actorRole: requesterRole,
      action: SystemAuditAction.STUDENT_DROPPED_OUT,
      entityType: "Student",
      entityId: id,
      summary: `Marked student ${existing.name} as DROPPED_OUT`,
      metadata: {
        before: { status: existing.status },
        after: { status: StudentStatus.DROPPED_OUT },
      },
    });
  }

  return updated;
};

const transferOutStudent = async (
  id: string,
  payload: TransferOutInput,
  actor?: { id: string; role: string }
) => {
  const existing = await prisma.student.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError(httpCode.NOT_FOUND, "Student not found");
  }

  const updated = await prisma.student.update({
    where: { id },
    data: {
      status: StudentStatus.TRANSFERRED_OUT,
      tcNumber: payload.tcNumber,
      transferDate: payload.transferDate ? new Date(payload.transferDate) : new Date(),
    },
    include: {
      department: { select: { id: true, name: true, code: true } },
      semester: { select: { id: true, name: true, number: true } },
    },
  });

  await recordAuditLog({
    actorId: actor?.id ?? null,
    actorRole: actor?.role ?? "REGISTRAR",
    action: SystemAuditAction.STUDENT_TRANSFERRED_OUT,
    entityType: "Student",
    entityId: id,
    summary: `Transferred out ${existing.name} (TC: ${payload.tcNumber})`,
    metadata: {
      before: { status: existing.status },
      after: {
        status: StudentStatus.TRANSFERRED_OUT,
        tcNumber: payload.tcNumber,
        transferDate: updated.transferDate,
      },
    },
  });

  return updated;
};

const bulkUpdateBoardRolls = async (
  payload: BulkBoardRollInput,
  actor?: { id: string; role: string }
) => {
  const updated = await prisma.$transaction(async (tx) => {
    const results = [];
    for (const item of payload.updates) {
      let targetStudentId = item.studentId;
      if (!targetStudentId && item.admissionId) {
        const admission = await tx.admission.findUnique({
          where: { id: item.admissionId },
          select: { studentId: true },
        });
        if (!admission) {
          throw new AppError(
            httpCode.NOT_FOUND,
            `Admission record not found: ${item.admissionId}`
          );
        }
        targetStudentId = admission.studentId;
      }

      if (!targetStudentId) {
        throw new AppError(httpCode.BAD_REQUEST, "Either studentId or admissionId is required");
      }

      const student = await tx.student.update({
        where: { id: targetStudentId },
        data: {
          roll: item.roll,
          registrationNo: item.registrationNo,
        },
        select: {
          id: true,
          name: true,
          roll: true,
          registrationNo: true,
          shift: true,
        },
      });
      results.push(student);
    }
    return results;
  });

  await recordAuditLog({
    actorId: actor?.id ?? null,
    actorRole: actor?.role ?? "REGISTRAR",
    action: SystemAuditAction.BOARD_ROLL_UPDATED,
    entityType: "Student",
    summary: `Bulk updated BTEB roll & registration numbers for ${updated.length} student(s)`,
    metadata: { updatedCount: updated.length },
  });

  return {
    updatedCount: updated.length,
    students: updated,
  };
};

export const StudentService = {
  getAllStudent,
  getSingleStudent,
  verifyStudent,
  createStudent,
  updateStudent,
  transferOutStudent,
  bulkUpdateBoardRolls,
};