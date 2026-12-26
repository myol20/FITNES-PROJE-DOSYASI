import { z } from "zod";
import { emailSchema, passwordSchema, roles } from "./auth.ts";
import { idSchema } from "./id.ts";

export const userIdSchema = idSchema;
export const assignmentIdSchema = idSchema;

export const adminUserStatus = ["active", "closed", "all"] as const;
export const adminUserSort = ["createdAt", "email", "displayName"] as const;
export const sortOrder = ["asc", "desc"] as const;

export const adminUserListQuerySchema = z.object({
  q: z.string().trim().max(80).optional(),
  role: z.enum(roles).optional(),
  status: z.enum(adminUserStatus).default("active"),
  sort: z.enum(adminUserSort).default("createdAt"),
  order: z.enum(sortOrder).default("desc"),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().trim().min(1).max(200).optional(),
});

export const adminAuditListQuerySchema = z.object({
  action: z.string().trim().min(1).max(40).optional(),
  entity: z.string().trim().min(1).max(40).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().trim().min(1).max(200).optional(),
});

export const adminCreateUserSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  displayName: z.string().trim().min(1).max(80).optional(),
  role: z.enum(roles).default("MEMBER"),
});

export const adminUpdateUserSchema = z
  .object({
    displayName: z.string().trim().min(1).max(80).nullable().optional(),
    role: z.enum(roles).optional(),
  })
  .refine(
    (value) => value.displayName !== undefined || value.role !== undefined,
    {
      message: "Güncellenecek alan yok.",
    },
  );

export const adminAssignmentSchema = z.object({
  coachId: userIdSchema,
  memberId: userIdSchema,
});

export const adminSettingsSchema = z
  .object({
    studioName: z.string().trim().min(1).max(80).optional(),
    allowPublicRegister: z.boolean().optional(),
  })
  .refine(
    (value) =>
      value.studioName !== undefined || value.allowPublicRegister !== undefined,
    { message: "Güncellenecek ayar yok." },
  );

export type AdminUserListQuery = z.infer<typeof adminUserListQuerySchema>;
export type AdminAuditListQuery = z.infer<typeof adminAuditListQuerySchema>;
export type AdminCreateUserInput = z.infer<typeof adminCreateUserSchema>;
export type AdminUpdateUserInput = z.infer<typeof adminUpdateUserSchema>;
export type AdminSettingsInput = z.infer<typeof adminSettingsSchema>;
