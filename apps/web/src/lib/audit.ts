import { AuditLogSchema, AuditQuerySchema, type AuditQuery } from '@eventos/shared';
import { api } from './api';

export const auditApi = {
  list: async (query: AuditQuery = {}) =>
    AuditLogSchema.array().parse(await api.get<unknown>('/audit', AuditQuerySchema.parse(query))),
};
