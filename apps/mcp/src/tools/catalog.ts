import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  BuildingSchema,
  RoomSchema,
  RoomQuerySchema,
  OccupancyQuerySchema,
  OccupancyResponseSchema,
} from '@eventos/shared';
import { z } from 'zod';
import type { EventosApiClient } from '../api-client.js';
import { jsonResult } from './util.js';

/**
 * Katalogové nástroje.
 * `search_rooms` je HOTOVÝ ukázkový nástroj – vzor pro všechny další.
 * Čtecí katalog je funkční základ. Vyhledávání dostupnosti dokončuje WP-A-10.
 */
export function registerCatalogTools(server: McpServer, api: EventosApiClient) {
  server.registerTool(
    'search_rooms',
    {
      title: 'Vyhledat místnosti',
      description:
        'Vyhledá místnosti na UHK podle minimální kapacity, budovy, typu nebo vybavení. ' +
        'NEkontroluje obsazenost – pro volné místnosti v čase použij find_available_rooms.',
      inputSchema: RoomQuerySchema.shape,
    },
    async (args) => {
      const rooms = z.array(RoomSchema).parse(await api.get('/rooms', args));
      return jsonResult({
        count: rooms.length,
        rooms: rooms.slice(0, 30).map((r) => ({
          id: r.id,
          code: r.code,
          building: r.buildingCode,
          capacity: r.capacity,
          type: r.type,
          features: r.features,
          requiresApproval: r.requiresApproval,
        })),
      });
    },
  );
  server.registerTool(
    'list_buildings',
    { title: 'Budovy', description: 'Katalog univerzitních budov.', inputSchema: {} },
    async () => jsonResult(z.array(BuildingSchema).parse(await api.get('/buildings'))),
  );
  server.registerTool(
    'get_room_detail',
    {
      title: 'Detail místnosti',
      description: 'Kapacita a vybavení místnosti; nepotvrzuje dostupnost.',
      inputSchema: { roomId: z.string().min(1) },
    },
    async ({ roomId }) => jsonResult(RoomSchema.parse(await api.get(`/rooms/${encodeURIComponent(roomId)}`))),
  );
  server.registerTool(
    'get_room_schedule',
    {
      title: 'Obsazenost místnosti',
      description:
        'Rozvrh, místní rezervace a výpadky. coverage.verified=false znamená, že volno nelze potvrdit.',
      inputSchema: {
        roomId: z.string().min(1),
        from: z.string().datetime({ offset: true }),
        to: z.string().datetime({ offset: true }),
      },
    },
    async ({ roomId, ...query }) =>
      jsonResult(
        OccupancyResponseSchema.parse(
          await api.get(`/rooms/${encodeURIComponent(roomId)}/occupancy`, OccupancyQuerySchema.parse(query)),
        ),
      ),
  );
}
