import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { EventosApiClient } from '../api-client.js';
import { proposalAnnotations, proposalOnlyNotice, proposeAction } from './proposals.js';

export function registerRegistrationProposalTools(server: McpServer, api: EventosApiClient) {
  const schema = z.object({ eventId: z.string().min(1) });
  server.registerTool(
    'register_for_event',
    {
      description: 'Navrhne přihlášení aktuálního uživatele na dostupnou akci. ' + proposalOnlyNotice,
      inputSchema: schema.shape,
      annotations: proposalAnnotations,
    },
    async (args) => proposeAction(api, { kind: 'REGISTER_FOR_EVENT', ...schema.parse(args) }),
  );
}
