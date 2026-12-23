import { Gender, Role } from "@prisma/client";
import bcrypt from "bcrypt";
import { prisma } from "../lib/prisma.js";

export async function seedPrincipal() {
    const email = "principal@fpi.edu.bd";

    const existingPrincipal = await prisma.user.findUnique({
        where: { email },
    });

    if (existingPrincipal) {
        console.log("Principal account already exists");
        return;
    }

    const hashedPassword = await bcrypt.hash("Admin@123", 12);

    await prisma.user.create({
        data: {
            loginId: "10001",
            name: "Md. Jahedul Kabir Khan",
            email,
            password: hashedPassword,
            role: Role.PRINCIPAL,
            gender: Gender.MALE,
            phone: "+8801711000001",
            address: "Principal Quarter, Feni Polytechnic Institute Campus, Sadar",
            city: "Feni",
            district: "Feni",
            isVerified: true,
            isActive: true,
            mustChangePassword: false,
        },
    });

    console.log("Principal account created (Md. Jahedul Kabir Khan)");
}
