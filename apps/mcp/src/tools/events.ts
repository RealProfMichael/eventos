import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  EventDetailSchema,
  EventQuerySchema,
  EventSchema,
  EventStatuses,
  ReservationSchema,
  ReservationStatuses,
  paginated,
} from '@eventos/shared';
import type { EventosApiClient } from '../api-client.js';
import { errorResult, jsonResult } from './util.js';

const eventPage = paginated(EventSchema);
const reservations = z.array(ReservationSchema);
const myReservations = z.object({
  organized: reservations,
  requested: reservations,
});

const listEventsInput = z.object({
  status: z.enum(EventStatuses).optional(),
  mine: z.boolean().optional(),
  q: z.string().optional(),
  page: z.number().int().min(1).optional(),
  pageSize: z.number().int().min(1).max(200).optional(),
});

const listMyReservationsInput = z.object({
  status: z.enum(ReservationStatuses).optional(),
});

function failed(error: unknown, fallback: string) {
  return errorResult(error instanceof Error && error.message ? error.message : fallback);
}

/**
 * Čtecí nástroje akcí a rezervací. Data i oprávnění zůstávají v REST;
 * nástroj jen předá token uživatele a ověří tvar odpovědi.
 */
export function registerEventTools(server: McpServer, api: EventosApiClient) {
  server.registerTool(
    'list_events',
    {
      title: 'Seznam akcí',
      description:
        'Akce, které smí číst přihlášený uživatel. Cizí koncept vrací API stejně jako ruční seznam. ' +
        'mine=true omezí výsledek na akce organizované tímto uživatelem. Nic nezakládá.',
      inputSchema: listEventsInput.shape,
      annotations: { readOnlyHint: true, destructiveHint: false },
    },
    async (args) => {
      try {
        const query = EventQuerySchema.parse(args);
        return jsonResult(eventPage.parse(await api.get('/events', query)));
      } catch (error) {
        return failed(error, 'Seznam akcí se nepodařilo načíst.');
      }
    },
  );

  server.registerTool(
    'get_event',
    {
      title: 'Detail akce',
      description:
        'Detail jedné akce včetně rezervací a vlastní přihlášky. ' +
        'Nečitelná nebo neexistující akce je stejná chyba jako v API. Nic nemění.',
      inputSchema: { eventId: z.string().min(1) },
      annotations: { readOnlyHint: true, destructiveHint: false },
    },
    async ({ eventId }) => {
      try {
        return jsonResult(EventDetailSchema.parse(await api.get(`/events/${encodeURIComponent(eventId)}`)));
      } catch (error) {
        return failed(error, 'Detail akce se nepodařilo načíst.');
      }
    },
  );

  server.registerTool(
    'list_my_reservations',
    {
      title: 'Moje rezervace',
      description:
        'Dva oddělené seznamy rezervací přihlášeného uživatele. ' +
        'organized jsou rezervace akcí, které uživatel pořádá (mine=true), včetně žádostí jiných lidí na tyto akce. ' +
        'requested jsou rezervace, které uživatel sám žádal (requestedByMe=true), včetně žádosti na cizí akci. ' +
        'Stejná rezervace je v obou seznamech, když je žadatel zároveň pořadatel. ' +
        'Administrátor v organized nevidí akce, které nepořádá. Nic nemění.',
      inputSchema: listMyReservationsInput.shape,
      annotations: { readOnlyHint: true, destructiveHint: false },
    },
    async (args) => {
      try {
        const { status } = listMyReservationsInput.parse(args);
        const [organized, requested] = await Promise.all([
          api.get('/reservations', { mine: true, status }),
          api.get('/reservations', { requestedByMe: true, status }),
        ]);
        return jsonResult(myReservations.parse({ organized, requested }));
      } catch (error) {
        return failed(error, 'Rezervace se nepodařilo načíst.');
      }
    },
  );
}
