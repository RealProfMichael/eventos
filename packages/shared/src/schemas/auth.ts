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

// TODO(WP-B-01): RegisterRequestSchema, ChangePasswordSchema
