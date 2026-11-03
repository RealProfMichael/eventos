import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  AvailabilitySearchSchema,
  AvailabilityResponseSchema,
  ConflictCheckSchema,
  ConflictCheckResultSchema,
} from '@eventos/shared';
import type { EventosApiClient } from '../api-client.js';
import { jsonResult } from './util.js';

/** REST owns coverage, permissions and conflict policy; MCP never calculates availability. */
export function registerAvailabilityTools(server: McpServer, api: EventosApiClient) {
  server.registerTool(
    'find_available_rooms',
    {
      description:
        'Najde volné místnosti pro kapacitu a čas s explicitním UTC offsetem. ' +
        'Pouze items mají ověřenou dostupnost; summary.unverifiedRooms nejsou volné. ' +
        'coverage.source rozlišuje LIVE/FIXTURE. Nic nerezervuje.',
      inputSchema: AvailabilitySearchSchema.innerType().shape,
      annotations: { readOnlyHint: true, destructiveHint: false },
    },
    async (args) =>
      jsonResult(
        AvailabilityResponseSchema.parse(
          await api.post('/availability/search', AvailabilitySearchSchema.parse(args)),
        ),
      ),
  );
  server.registerTool(
    'check_conflicts',
    {
      description:
        'Ověří konkrétní místnost a termín proti stejným pravidlům jako ruční API. ' +
        'UNVERIFIED_SCHEDULE není volno. Kontrola nevytváří ani nepotvrzuje rezervaci.',
      inputSchema: ConflictCheckSchema.innerType().shape,
      annotations: { readOnlyHint: true, destructiveHint: false },
    },
    async (args) =>
      jsonResult(
        ConflictCheckResultSchema.parse(
          await api.post('/availability/check', ConflictCheckSchema.parse(args)),
        ),
      ),
  );
}
