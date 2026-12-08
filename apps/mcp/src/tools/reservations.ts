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
        ' Při zapnutých AI návrzích jej vlastník výslovně potvrdí autentizovaným REST voláním ' +
        'POST /api/ai/actions/{id}/confirm se svým Bearer tokenem. Externí návrh se sám ve webovém chatu neobjeví.',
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
        ' Vlastník ji výslovně potvrdí autentizovaným REST voláním POST /api/ai/actions/{id}/confirm ' +
        'se svým Bearer tokenem; server znovu ověří oprávnění a dostupnost. ' +
        'Externí návrh se sám ve webovém chatu neobjeví. MCP nástroj potvrzení neprovádí.',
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
