import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { Room } from '@eventos/shared';
import { z } from 'zod';
import type { EventosApiClient } from '../api-client.js';
import { jsonResult } from './util.js';

/**
 * Katalogové nástroje.
 * `search_rooms` je HOTOVÝ ukázkový nástroj – vzor pro všechny další.
 * TODO(WP-A-10): list_buildings, get_room_detail, get_room_schedule
 */
export function registerCatalogTools(server: McpServer, api: EventosApiClient) {
  server.registerTool(
    'search_rooms',
    {
      title: 'Vyhledat místnosti',
      description:
        'Vyhledá místnosti na UHK podle minimální kapacity, budovy, typu nebo vybavení. ' +
        'NEkontroluje obsazenost – pro volné místnosti v čase použij find_available_rooms.',
      inputSchema: {
        minCapacity: z.number().int().min(1).optional().describe('Minimální počet míst'),
        buildingCode: z.string().optional().describe('Kód budovy, např. "J" nebo "A"'),
        feature: z.string().optional().describe('Požadované vybavení, např. "PC" nebo "projektor"'),
        q: z.string().optional().describe('Fulltext v kódu nebo poznámce místnosti'),
      },
    },
    async (args) => {
      const rooms = await api.get<Room[]>('/rooms', args);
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
}
