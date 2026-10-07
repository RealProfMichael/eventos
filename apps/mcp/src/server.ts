#!/usr/bin/env node
/**
 * EventOS MCP server.
 *
 * Režimy:
 *   stdio (výchozí)  – pro MCP Inspector a Claude Desktop: `pnpm mcp:inspect`
 *   --http           – Streamable HTTP na MCP_PORT (pro AI modul v backendu)  TODO(WP-A-22)
 *
 * POZOR: ve stdio režimu se NESMÍ logovat na stdout (rozbije protokol) – používej console.error.
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { EventosApiClient } from './api-client.js';
import { registerAllTools } from './tools/index.js';
import { pathToFileURL } from 'node:url';

export function createServer(api: EventosApiClient): McpServer {
  const server = new McpServer({ name: 'eventos', version: '0.1.0' });
  registerAllTools(server, api);
  return server;
}

async function main() {
  const api = EventosApiClient.fromEnv();

  if (process.argv.includes('--http')) {
    // TODO(WP-A-22): StreamableHTTPServerTransport, token uživatele z hlavičky Authorization → api.withToken(token)
    console.error(
      '[eventos-mcp] HTTP režim zatím není implementován (WP-A-22). Běží jen stdio přes `pnpm mcp:inspect`.',
    );
    process.exitCode = 1;
    return;
  }

  const server = createServer(api);
  await server.connect(new StdioServerTransport());
  console.error('[eventos-mcp] běží (stdio)');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch((err) => {
    console.error('[eventos-mcp] chyba:', err);
    process.exit(1);
  });
