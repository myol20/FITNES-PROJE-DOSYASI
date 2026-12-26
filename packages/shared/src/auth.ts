import { z } from "zod";
import { idSchema } from "./id.ts";

export const roles = ["ADMIN", "COACH", "MEMBER"] as const;
export type Role = (typeof roles)[number];

export const GENERIC_AUTH_ERROR =
  "İşlem tamamlanamadı. Bilgileri kontrol edip tekrar dene.";
export const GENERIC_LOGIN_ERROR =
  "Giriş yapılamadı. Bilgileri kontrol edip bir süre sonra tekrar dene.";
export const GENERIC_RESET_NOTICE =
  "Bu adres kayıtlıysa sıfırlama bağlantısı gönderildi. Gelen kutunu kontrol et.";
export const GENERIC_REGISTER_NOTICE =
  "Kayıt alındı. Doğrulama bağlantısı e-posta adresine gönderildiyse gelen kutunu kontrol et.";

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email());

export const passwordSchema = z
  .string()
  .min(12, "Parola en az 12 karakter olmalı.")
  .max(128, "Parola en fazla 128 karakter olabilir.")
  .refine((value) => /[A-Za-zÇĞİÖŞÜçğıöşü]/.test(value), {
    message: "Parola en az bir harf içermeli.",
  })
  .refine((value) => /\d/.test(value), {
    message: "Parola en az bir rakam içermeli.",
  });

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  displayName: z.string().trim().min(1).max(80).optional(),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
  deviceLabel: z.string().trim().min(1).max(80).optional(),
});

export const verifyEmailSchema = z.object({
  token: z.string().min(20).max(200),
});

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export const resetPasswordSchema = z.object({
  token: z.string().min(20).max(200),
  password: passwordSchema,
});

export const sessionIdSchema = idSchema;

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export function isRole(value: string): value is Role {
  return (roles as readonly string[]).includes(value);
}
