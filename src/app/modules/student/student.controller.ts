import { unlink } from 'node:fs/promises';
import type { Request, Response } from 'express';
import { Role } from '@prisma/client';
import catchAsync from '../../utils/catchAsync.js';
import { StudentService } from './student.service.js';
import {
  bulkBoardRollSchema,
  createStudentSchema,
  transferOutSchema,
  updateStudentSchema,
} from './student.validation.js';
import sendResponse from '../../utils/sendResponse.js';
import httpCode from '../../utils/httpStatus.js';

const toRequiredString = (value: unknown) => {
  const normalizedValue = Array.isArray(value) ? value[0] : value;

  if (typeof normalizedValue !== 'string' && typeof normalizedValue !== 'number') {
    return undefined;
  }

  const str = String(normalizedValue).trim();
  return str.length > 0 ? str : undefined;
};

const getSingleStudent = catchAsync(
  async (req, res) => {
    const result =
      await StudentService.getSingleStudent(
        req.params.id as string,
        { id: req.user.id, role: req.user.role }
      );

    sendResponse(res, {
      status: httpCode.OK,
      success: true,
      message:
        "Students retrieved successfully",
      data: result
    });
  }
);
const getAllStudent = catchAsync(
  async (req, res) => {

    const result =
      await StudentService.getAllStudent(
        req.query,
        { id: req.user.id, role: req.user.role }
      );

    sendResponse(res, {
      status: httpCode.OK,
      success: true,
      message:
        "Students retrieved successfully",
      data: result.data,
      meta: result.meta,
    });
  }
);


const verifyStudent = catchAsync(async (req: Request, res: Response) => {
  const roll = toRequiredString(req.body.roll ?? req.query.roll);
  const registrationNo = toRequiredString(req.body.registrationNo ?? req.query.registrationNo);
  const dob = toRequiredString(req.body.dob ?? req.query.dob);
  const phone = toRequiredString(req.body.phone ?? req.query.phone);

  if (!roll || !registrationNo || !dob || !phone) {
    return res.status(400).json({
      success: false,
      message: 'Missing required fields: roll, registrationNo, dob, phone',
    });
  }

  const result = await StudentService.verifyStudent({ roll, registrationNo, phone });


  sendResponse(res, {
    status: httpCode.OK,
    success: true,
    message: "Student Data verified",
    data: result

  })
});

const createStudent = catchAsync(async (req: Request, res: Response) => {
  const payload = createStudentSchema.parse(req.body);
  const result = await StudentService.createStudent(payload);

  sendResponse(res, {
    status: httpCode.CREATED,
    success: true,
    message: "Student created successfully",
    data: result,
  });
});

const updateStudent = catchAsync(async (req: Request, res: Response) => {
  const payload = updateStudentSchema.parse(req.body);
  const result = await StudentService.updateStudent(
    req.params.id as string,
    payload,
    req.user.role as Role,
    req.user.id
  );

  sendResponse(res, {
    status: httpCode.OK,
    success: true,
    message: "Student updated successfully",
    data: result,
  });
});

const transferOutStudent = catchAsync(async (req: Request, res: Response) => {
  const payload = transferOutSchema.parse(req.body);
  const result = await StudentService.transferOutStudent(
    req.params.id as string,
    payload,
    { id: req.user.id, role: req.user.role }
  );

  sendResponse(res, {
    status: httpCode.OK,
    success: true,
    message: "Student marked as transferred out successfully",
    data: result,
  });
});

const bulkUpdateBoardRolls = catchAsync(async (req: Request, res: Response) => {
  const payload = bulkBoardRollSchema.parse(req.body);
  const result = await StudentService.bulkUpdateBoardRolls(payload, {
    id: req.user.id,
    role: req.user.role,
  });

  sendResponse(res, {
    status: httpCode.OK,
    success: true,
    message: "Board roll and registration numbers updated successfully",
    data: result,
  });
});

export const StudentController = {
  getAllStudent,
  getSingleStudent,
  verifyStudent,
  createStudent,
  updateStudent,
  transferOutStudent,
  bulkUpdateBoardRolls,
};
