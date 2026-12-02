#!/usr/bin/env node
/**
 * EventOS MCP server.
 *
 * Režimy:
 *   stdio (výchozí)  – pro MCP Inspector a Claude Desktop: `pnpm mcp:inspect`
 *   --http           – Streamable HTTP na MCP_PORT; každý požadavek má vlastní Bearer token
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
  if (process.argv.includes('--http')) {
    const { startMcpHttp } = await import('./http.js');
    const port = Number(process.env.MCP_PORT ?? 3001);
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Neplatný MCP_PORT');
    const host = process.env.MCP_HOST?.trim() || '127.0.0.1';
    const http = await startMcpHttp({
      baseUrl: process.env.EVENTOS_API_URL ?? 'http://localhost:3000/api',
      port,
      host,
      allowedOrigins: (process.env.MCP_ALLOWED_ORIGINS ?? '')
        .split(',')
        .map((origin) => origin.trim())
        .filter((origin) => origin.length > 0),
    });
    const address = http.address();
    const actual = address && typeof address === 'object' ? address.port : port;
    console.error(`[eventos-mcp] HTTP na ${host}:${actual}/mcp`);
    return;
  }

  const server = createServer(EventosApiClient.fromEnv());
  await server.connect(new StdioServerTransport());
  console.error('[eventos-mcp] běží (stdio)');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch((err) => {
    console.error('[eventos-mcp] chyba:', err);
    process.exit(1);
  });
