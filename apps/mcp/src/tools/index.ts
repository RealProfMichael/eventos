import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { EventosApiClient } from '../api-client.js';
import { registerCatalogTools } from './catalog.js';

/**
 * Registrace všech nástrojů. Každá oblast má vlastní soubor → minimum merge konfliktů.
 *
 * Plánované nástroje (viz docs/ROADMAP.md, kap. MCP):
 *   TODO(WP-A-10) tools/availability.ts : find_available_rooms, check_conflicts
 *   TODO(WP-A-10) tools/events.ts       : list_events, get_event, list_my_reservations
 *   TODO(WP-A-10) tools/audit.ts        : get_history
 *   TODO(WP-A-20) tools/reservations.ts : create_event, create_reservation, change_reservation,
 *                                         cancel_reservation, find_alternatives
 *   TODO(WP-A-20) tools/registrations.ts: register_for_event, notify_attendees
 */
export function registerAllTools(server: McpServer, api: EventosApiClient) {
  registerCatalogTools(server, api);
}
