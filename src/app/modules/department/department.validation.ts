// department.validation.ts

import { z } from "zod";

export const createDepartmentSchema = z.object({
  name: z
    .string()
    .min(2, "Department name is required"),

  code: z
    .string()
    .min(2, "Department code is required")
    .max(20),

  headId: z.string().optional(),
});

export const updateDepartmentLeadershipSchema = z.object({
  headId: z.string().nullable().optional(),
  morningCiId: z.string().nullable().optional(),
  dayCiId: z.string().nullable().optional(),
});

export type CreateDepartmentInput =
  z.infer<typeof createDepartmentSchema>;
export type UpdateDepartmentLeadershipInput =
  z.infer<typeof updateDepartmentLeadershipSchema>;