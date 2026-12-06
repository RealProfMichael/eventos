import { UpdateUserRoleSchema, UserSchema, type UpdateUserRole } from '@eventos/shared';
import { api } from './api';

export const usersApi = {
  list: async () => UserSchema.array().parse(await api.get<unknown>('/users')),
  updateRole: async (id: string, body: UpdateUserRole) =>
    UserSchema.parse(
      await api.patch<unknown>(`/users/${encodeURIComponent(id)}`, UpdateUserRoleSchema.parse(body)),
    ),
};
