import { z } from 'zod';
import { Roles } from '../enums';

export const LoginRequestSchema = z.object({
  email: z.string().email(),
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

export const LoginResponseSchema = z.object({
  accessToken: z.string(),
  user: UserSchema,
});
export type LoginResponse = z.infer<typeof LoginResponseSchema>;

const PasswordSchema = z.string().min(8).max(72);

export const RegisterRequestSchema = z.object({
  email: z.string().email(),
  name: z.string().trim().min(1),
  password: PasswordSchema,
});
export type RegisterRequest = z.infer<typeof RegisterRequestSchema>;

export const ChangePasswordSchema = z
  .object({
    currentPassword: PasswordSchema,
    newPassword: PasswordSchema,
  })
  .refine((value) => value.newPassword !== value.currentPassword, {
    message: 'Nové heslo se musí lišit od současného',
    path: ['newPassword'],
  });
export type ChangePassword = z.infer<typeof ChangePasswordSchema>;
