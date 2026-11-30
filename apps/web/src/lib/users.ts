import { AdminUserSchema, type AdminCreateUser, type UpdateUserRole } from '@eventos/shared';
import { api } from './api';

const userPath = (id: string) => `/users/${encodeURIComponent(id)}`;

export const usersApi = {
  list: async () => AdminUserSchema.array().parse(await api.get('/users')),
  updateRole: async (id: string, body: UpdateUserRole) =>
    AdminUserSchema.parse(await api.patch(userPath(id), body)),
  create: async (body: AdminCreateUser) => AdminUserSchema.parse(await api.post('/users', body)),
  resetPassword: async (id: string, newPassword: string) =>
    AdminUserSchema.parse(await api.patch(`${userPath(id)}/password`, { newPassword })),
  updateEmail: async (id: string, email: string) =>
    AdminUserSchema.parse(await api.patch(`${userPath(id)}/email`, { email })),
  remove: (id: string) => api.delete<{ removed: true }>(userPath(id)),
  setActive: async (id: string, active: boolean) =>
    AdminUserSchema.parse(await api.patch(`${userPath(id)}/status`, { active })),
};
