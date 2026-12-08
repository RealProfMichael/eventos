import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { EventosApiClient } from '../api-client.js';
import { registerCatalogTools } from './catalog.js';
import { registerAvailabilityTools } from './availability.js';
import { registerReservationProposalTools } from './reservations.js';
import { registerRegistrationProposalTools } from './registrations.js';

/**
 * Registrace všech nástrojů. Každá oblast má vlastní soubor → minimum merge konfliktů.
 *
 * Plánované nástroje (viz docs/ARCHITECTURE.md):
 *   TODO(WP-A-10) tools/events.ts       : list_events, get_event, list_my_reservations
 *   TODO(WP-A-23) tools/operations.ts   : get_history, find_alternatives, návrhy change_reservation, notify_attendees
 */
export function registerAllTools(server: McpServer, api: EventosApiClient) {
  registerCatalogTools(server, api);
  registerAvailabilityTools(server, api);
  registerReservationProposalTools(server, api);
  registerRegistrationProposalTools(server, api);
}
