import { UpdateUserRoleSchema, UserSchema, type Role } from '@eventos/shared';
import { api } from './api';

export const usersApi = {
  list: async () => UserSchema.array().parse(await api.get<unknown>('/users')),
  updateRole: async (id: string, body: { role: Role }) =>
    UserSchema.parse(
      await api.patch<unknown>(`/users/${encodeURIComponent(id)}`, UpdateUserRoleSchema.parse(body)),
    ),
};
