import { z } from 'zod';
import { Roles } from '../enums';

export const LoginRequestSchema = z.object({
  email: z
    .union([z.string().email(), z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/)])
    .transform((value) => value.toLowerCase()),
  password: z.string().min(1),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const UserSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  name: z.string(),
  role: z.enum(Roles),
});
export type User = z.infer<typeof UserSchema>;
export const UpdateUserRoleSchema = z.object({ role: z.enum(Roles) });
export type UpdateUserRole = z.infer<typeof UpdateUserRoleSchema>;

export const LoginResponseSchema = z.object({
  accessToken: z.string(),
  user: UserSchema,
});
export type LoginResponse = z.infer<typeof LoginResponseSchema>;

export const AdminBootstrapStatusSchema = z.object({ required: z.boolean() });
export type AdminBootstrapStatus = z.infer<typeof AdminBootstrapStatusSchema>;

/** bcryptjs hashes only the first 72 UTF-8 bytes and must not treat a longer suffix as a different password. */
export const NewPasswordSchema = z
  .string()
  .min(8, 'Zadejte alespoň 8 znaků.')
  .refine((value) => new TextEncoder().encode(value).length <= 72, {
    message: 'Heslo může mít nejvýše 72 bajtů v UTF-8',
  });

export const RegisterRequestSchema = z.object({
  email: z.string().email('Zadejte platný e-mail.'),
  name: z.string().trim().min(1, 'Zadejte jméno.').max(120, 'Jméno může mít nejvýše 120 znaků.'),
  password: NewPasswordSchema,
});
export type RegisterRequest = z.infer<typeof RegisterRequestSchema>;

export const ChangePasswordSchema = z
  .object({
    currentPassword: z.string().min(1),
    newPassword: NewPasswordSchema,
  })
  .refine((value) => value.newPassword !== value.currentPassword, {
    message: 'Nové heslo se musí lišit od současného',
    path: ['newPassword'],
  });
export type ChangePassword = z.infer<typeof ChangePasswordSchema>;

export const PasswordResetRequestSchema = z.object({
  email: z.string().email('Zadejte platný e-mail.'),
});
export const PasswordResetSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/, 'Odkaz k obnovení hesla není platný.'),
  newPassword: NewPasswordSchema,
});
export const AdminUserSchema = UserSchema.extend({ disabledAt: z.string().datetime().nullable().optional() });
export const AdminCreateUserSchema = RegisterRequestSchema.extend({ role: z.enum(Roles) });
export const AdminUpdateUserStatusSchema = z.object({ active: z.boolean() });
export const AdminUpdateUserEmailSchema = z.object({
  email: z
    .string()
    .trim()
    .email('Zadejte platný e-mail.')
    .max(254)
    .transform((email) => email.toLowerCase()),
});
export const AdminResetPasswordSchema = z.object({ newPassword: NewPasswordSchema });
export type PasswordReset = z.infer<typeof PasswordResetSchema>;
export type AdminUser = z.infer<typeof AdminUserSchema>;
export type AdminCreateUser = z.infer<typeof AdminCreateUserSchema>;
export type AdminUpdateUserStatus = z.infer<typeof AdminUpdateUserStatusSchema>;
export type AdminUpdateUserEmail = z.infer<typeof AdminUpdateUserEmailSchema>;
export type AdminResetPassword = z.infer<typeof AdminResetPasswordSchema>;
