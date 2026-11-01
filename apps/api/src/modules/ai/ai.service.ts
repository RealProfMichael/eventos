import { Injectable } from '@nestjs/common';

/**
 * AI asistent v aplikaci.
 * Architektura: FE chat → POST /api/ai/chat (stream) → agent (Vercel AI SDK, provider dle AI_PROVIDER)
 *   → nástroje z našeho MCP serveru (apps/mcp, MCP_URL) → MCP volá REST API s tokenem uživatele.
 * HTTP MCP bere Bearer token daného požadavku a nemá demo přihlášení. A-11 musí předat token
 * aktuálního uživatele, ne sdílený účet.
 * Zápisové nástroje AI jen NAVRHNE, uživatel potvrdí v UI (POST /api/ai/actions/:id/confirm).
 *
 * TODO(WP-A-01): výběr provideru, PoC volání LLM
 * TODO(WP-A-11): agent + MCP klient + streaming endpoint
 * TODO(WP-A-13): systémový prompt (čeština, dnešní datum, převod "ve středu" na datum)
 * TODO(WP-A-21): potvrzování zápisových akcí
 */
@Injectable()
export class AiService {}
