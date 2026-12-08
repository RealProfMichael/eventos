import {
  AdminUserSchema,
  AdminUserSearchResultSchema,
  EventGroupSchema,
  type AdminCreateUser,
  type AdminUserSearch,
  type UpdateUserRole,
  type UpdateEventGroupMembership,
} from '@eventos/shared';
import { api } from './api';

const userPath = (id: string) => `/users/${encodeURIComponent(id)}`;

export const usersApi = {
  list: async () => AdminUserSchema.array().parse(await api.get('/users')),
  search: async (query: Partial<AdminUserSearch>) =>
    AdminUserSearchResultSchema.parse(await api.get('/users/search', query)),
  eventGroups: async () => EventGroupSchema.array().parse(await api.get('/event-groups')),
  renameGroup: (id: string, name: string) => api.patch(`/event-groups/${encodeURIComponent(id)}`, { name }),
  removeGroup: (id: string) => api.delete(`/event-groups/${encodeURIComponent(id)}`),
  updateGroup: async (id: string, input: UpdateEventGroupMembership) =>
    AdminUserSchema.parse(await api.patch(`${userPath(id)}/groups`, input)),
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
