import bcrypt from "bcrypt"
import { prisma } from "../../../lib/prisma.js"
import AppError from "../../error/AppError.js"
import httpCode from "../../utils/httpStatus.js"
import { generateTokens } from "../../utils/generateToken.js"

const registerStudent = async (data: {
    studentId: string
    email: string
    password: string
}) => {

    // 1. Verify student exists
    const existingStudent =
        await prisma.student.findUnique({
            where: {
                id: data.studentId,
            },
            select: {
                id: true,
                name: true,
                roll: true,
                registrationNo: true,
            },
        })

    if (!existingStudent) {
        throw new AppError(httpCode.NOT_FOUND, "Student not found")
    }

    // 2. Check already registered
    const existingUser =
        await prisma.user.findFirst({
            where: {
                student: {
                    roll: existingStudent.roll,
                    registrationNo: existingStudent.registrationNo,
                },
            },
        })

    if (existingUser) {
        throw new AppError(httpCode.FORBIDDEN, "Student account already registered")
    }

    // 3. Check duplicate email
    const existingEmail =
        await prisma.user.findUnique({
            where: {
                email: data.email,
            },
        })

    if (existingEmail) {
        throw new AppError(httpCode.FORBIDDEN, "Email already in use")
    }

    // 4. Ensure required student data exists
    const loginId = existingStudent.roll
    if (!loginId) {
        throw new AppError(httpCode.BAD_REQUEST, "Student roll is missing")
    }

    // 5. Hash password
    const hashedPassword = await bcrypt.hash(data.password, 10)

    // 6. Create user account
    const user = await prisma.user.create({
        data: {
            email: data.email,
            password: hashedPassword,
            name: existingStudent.name,
            role: "STUDENT",
            loginId,
            student: {
                connect: {
                    id: data.studentId,
                },
            },
        },
        select: {
            id: true,
            email: true,
            student: {
                select: {
                    id: true,
                    name: true,
                    roll: true,
                    registrationNo: true,
                },
            },
        },
    })

    // `student` is guaranteed to exist because we connected it; use non-null assertion
    const studentData = user.student!

    return {
        success: true,
        message: "Student registered successfully",
        userId: user.id,
        email: user.email,
        studentId: studentData.id,
        name: studentData.name,
        roll: studentData.roll,
        registrationNo: studentData.registrationNo,
    }
}


const login = async (data: {
    identifier: string;
    password: string;
    deviceHash?: string;
}) => {
    const identifier = data.identifier.trim();

    const user = await prisma.user.findFirst({
        where: {
            OR: [
                {
                    email: {
                        equals: identifier,
                        mode: "insensitive",
                    },
                },
                {
                    phone: identifier,
                },
                {
                    loginId: {
                        equals: identifier,
                        mode: "insensitive",
                    },
                },
            ],

            isActive: true,

        },

        select: {
            id: true,
            loginId: true,
            email: true,
            phone: true,
            password: true,
            role: true,

            student: {
                select: {
                    id: true,
                    roll: true,
                    boundDeviceHash: true,
                },
            },
        },
    });

    //----------------------------------------
    // Invalid Credentials
    //----------------------------------------

    if (!user || !user.password) {
        throw new AppError(
            httpCode.UNAUTHORIZED,
            "Invalid credentials"
        );
    }

    //----------------------------------------
    // Verify Password
    //----------------------------------------

    const isPasswordMatched =
        await bcrypt.compare(
            data.password,
            user.password
        );

    if (!isPasswordMatched) {
        throw new AppError(
            httpCode.UNAUTHORIZED,
            "Invalid credentials"
        );
    }

    //----------------------------------------
    // Strict Account-to-Device Lock (Students)
    //----------------------------------------
    if (user.role === "STUDENT" && user.student && data.deviceHash) {
        const config = await prisma.attendanceConfig.findUnique({
            where: { id: "default" },
            select: { strictDeviceBinding: true },
        });
        const strict = config?.strictDeviceBinding ?? true;

        if (
            strict &&
            user.student.boundDeviceHash &&
            user.student.boundDeviceHash !== data.deviceHash
        ) {
            await prisma.attendanceAuditLog
                .create({
                    data: {
                        studentId: user.student.id,
                        userId: user.id,
                        deviceHash: data.deviceHash,
                        reason: "DEVICE_MISMATCH",
                    },
                })
                .catch(() => {});

            throw new AppError(
                httpCode.FORBIDDEN,
                "This student account is locked to another device. Ask your teacher or admin to reset your device."
            );
        }

        if (strict) {
            const deviceOwner = await prisma.student.findFirst({
                where: {
                    boundDeviceHash: data.deviceHash,
                    id: { not: user.student.id },
                },
                select: { id: true },
            });

            if (deviceOwner) {
                await prisma.attendanceAuditLog
                    .create({
                        data: {
                            studentId: user.student.id,
                            userId: user.id,
                            deviceHash: data.deviceHash,
                            reason: "DEVICE_COLLISION",
                            metadata: { boundOwnerStudentId: deviceOwner.id },
                        },
                    })
                    .catch(() => {});

                throw new AppError(
                    httpCode.FORBIDDEN,
                    "This device is already bound to another student account. One device cannot be used for multiple students."
                );
            }
        }

        if (!user.student.boundDeviceHash) {
            await prisma.student.update({
                where: { id: user.student.id },
                data: {
                    boundDeviceHash: data.deviceHash,
                    deviceBoundAt: new Date(),
                },
            });
        }
    }

    //----------------------------------------
    // Generate Tokens
    //----------------------------------------

    const tokens = generateTokens({
        id: user.id,
        role: user.role,
    });

    //----------------------------------------

    const { password, ...safeUser } = user;

    return {
        user: safeUser,
        ...tokens,
    };
};

export const authService = {
    registerStudent,
    login
}