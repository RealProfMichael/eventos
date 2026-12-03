import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { CreateEventSchema, CreateReservationSchema } from '@eventos/shared';
import { z } from 'zod';
import type { EventosApiClient } from '../api-client.js';
import { proposalAnnotations, proposalNotice, proposalOnlyNotice, proposeAction } from './proposals.js';

export function registerReservationProposalTools(server: McpServer, api: EventosApiClient) {
  server.registerTool(
    'create_event',
    {
      description:
        'Navrhne vytvoření konceptu akce. ' +
        proposalNotice +
        ' Samostatné potvrzení konceptu je dostupné v EventOS při zapnuté funkci AI návrhů.',
      inputSchema: CreateEventSchema.shape,
      annotations: proposalAnnotations,
    },
    async (args) => proposeAction(api, { kind: 'CREATE_EVENT', input: CreateEventSchema.parse(args) }),
  );
  server.registerTool(
    'create_reservation',
    {
      description:
        'Navrhne rezervaci místnosti pro existující vlastní akci. ' +
        proposalNotice +
        ' Uživatel ji může samostatně potvrdit v EventOS; server znovu ověří oprávnění a dostupnost.',
      inputSchema: CreateReservationSchema.innerType().shape,
      annotations: proposalAnnotations,
    },
    async (args) =>
      proposeAction(api, { kind: 'CREATE_RESERVATION', input: CreateReservationSchema.parse(args) }),
  );
  const cancel = z.object({ reservationId: z.string().min(1) });
  server.registerTool(
    'cancel_reservation',
    {
      description: 'Navrhne zrušení vlastní rezervace. ' + proposalOnlyNotice,
      inputSchema: cancel.shape,
      annotations: proposalAnnotations,
    },
    async (args) => proposeAction(api, { kind: 'CANCEL_RESERVATION', ...cancel.parse(args) }),
  );
}
