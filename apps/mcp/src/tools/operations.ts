import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  AuditLogSchema,
  AuditQuerySchema,
  ChangeReservationSchema,
  NotifyAttendeesSchema,
  ReservationAlternativeSchema,
  isoDateTime,
} from '@eventos/shared';
import { z } from 'zod';
import type { EventosApiClient } from '../api-client.js';
import { proposalAnnotations, proposalNotice, proposeAction } from './proposals.js';
import { jsonResult } from './util.js';

const changeInput = z.object({
  reservationId: z.string().min(1),
  roomId: z.string().optional(),
  startsAt: isoDateTime.optional(),
  endsAt: isoDateTime.optional(),
  note: z.string().max(1000).optional(),
});

/**
 * Operativní nástroje WP-A-23.
 * Čtení jde na stejné REST endpointy jako ruční UI; zápisy jen jako AiAction návrhy.
 */
export function registerOperationalTools(server: McpServer, api: EventosApiClient) {
  server.registerTool(
    'get_history',
    {
      description:
        'Vrátí auditní historii, kterou smí číst přihlášený uživatel (stejná práva jako GET /audit). ' +
        'Vhodné pro otázky typu „kdo změnil termín“. Nic nemění.',
      inputSchema: AuditQuerySchema.shape,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    },
    async (args) =>
      jsonResult(AuditLogSchema.array().parse(await api.get('/audit', AuditQuerySchema.parse(args ?? {})))),
  );

  const alternatives = z.object({ reservationId: z.string().min(1) });
  server.registerTool(
    'find_alternatives',
    {
      description:
        'Najde ověřené alternativní místnosti/termíny pro existující rezervaci ' +
        '(GET /reservations/:id/alternatives). Pouze čtení; přesun vyžaduje samostatné potvrzení.',
      inputSchema: alternatives.shape,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    },
    async (args) => {
      const { reservationId } = alternatives.parse(args);
      return jsonResult(
        ReservationAlternativeSchema.array().parse(
          await api.get(`/reservations/${encodeURIComponent(reservationId)}/alternatives`),
        ),
      );
    },
  );

  server.registerTool(
    'change_reservation',
    {
      description: 'Navrhne změnu rezervace (místnost/termín). ' + proposalNotice,
      inputSchema: changeInput.shape,
      annotations: proposalAnnotations,
    },
    async (args) => {
      const parsed = changeInput.parse(args);
      const { reservationId, ...input } = parsed;
      return proposeAction(api, {
        kind: 'CHANGE_RESERVATION',
        reservationId,
        input: ChangeReservationSchema.parse(input),
      });
    },
  );

  server.registerTool(
    'notify_attendees',
    {
      description: 'Navrhne odeslání zprávy přihlášeným účastníkům akce. ' + proposalNotice,
      inputSchema: NotifyAttendeesSchema.shape,
      annotations: proposalAnnotations,
    },
    async (args) =>
      proposeAction(api, {
        kind: 'NOTIFY_ATTENDEES',
        input: NotifyAttendeesSchema.parse(args),
      }),
  );
}
