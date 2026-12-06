import {
  StagSyncAcceptedSchema,
  StagSyncRequestSchema,
  StagSyncRunSchema,
  StagSyncRunsQuerySchema,
  type StagSyncRequest,
  type StagSyncRunsQuery,
} from '@eventos/shared';
import { api } from './api';

export const stagApi = {
  sync: async (body: StagSyncRequest) =>
    StagSyncAcceptedSchema.parse(
      await api.post<unknown>('/admin/stag/sync', StagSyncRequestSchema.parse(body)),
    ),
  runs: async (query: StagSyncRunsQuery = { limit: 20 }) =>
    StagSyncRunSchema.array().parse(
      await api.get<unknown>('/admin/stag/runs', StagSyncRunsQuerySchema.parse(query)),
    ),
};
