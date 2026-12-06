import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { EventosApiClient } from '../api-client.js';
import { registerCatalogTools } from './catalog.js';
import { registerAvailabilityTools } from './availability.js';
import { registerOperationalTools } from './operations.js';

/**
 * Registrace všech nástrojů. Každá oblast má vlastní soubor → minimum merge konfliktů.
 *
 * Plánované nástroje (viz docs/ARCHITECTURE.md):
 *   TODO(WP-A-10) tools/events.ts       : list_events, get_event, list_my_reservations
 *   TODO(WP-A-20) tools/reservations.ts : návrhy create_event, create_reservation, cancel_reservation
 *   TODO(WP-A-20) tools/registrations.ts: návrh register_for_event
 */
export function registerAllTools(server: McpServer, api: EventosApiClient) {
  registerCatalogTools(server, api);
  registerAvailabilityTools(server, api);
  registerOperationalTools(server, api);
}
