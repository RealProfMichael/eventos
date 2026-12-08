import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { EventosApiClient } from './api-client.js';
import { createServer as createMcpServer } from './server.js';

export interface McpHttpOptions {
  baseUrl: string;
  port: number;
  host?: string;
  /** Další povolené hodnoty Origin. Loopback vázaného portu je povolený vždy. */
  allowedOrigins?: readonly string[];
}

export function bearerToken(header: string | undefined): string | undefined {
  const match = /^Bearer\s+(\S+)$/i.exec(header ?? '');
  return match?.[1];
}

function pathname(url: string | undefined): string {
  return new URL(url ?? '/', 'http://127.0.0.1').pathname.replace(/\/$/, '') || '/';
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  if (res.headersSent || res.destroyed) return;
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

/** Loopback původ vázaného portu plus volitelný seznam z konfigurace. */
export function allowedOriginsFor(port: number, extra: readonly string[] = []): string[] {
  return [...new Set([`http://127.0.0.1:${port}`, `http://localhost:${port}`, ...extra])];
}

/**
 * Chybějící Origin je povolený (nativní klient ho neposílá).
 * Přítomný musí přesně odpovídat seznamu, jinak jde o DNS rebinding.
 */
export function originAllowed(origin: string | string[] | undefined, allowed: readonly string[]): boolean {
  if (origin === undefined) return true;
  return !Array.isArray(origin) && origin.length > 0 && allowed.includes(origin);
}

/**
 * Ověří token proti API. 401 je neplatné přihlášení, ostatní chyby znamenají nedostupné API.
 */
async function authenticate(api: EventosApiClient): Promise<'ok' | 'unauthorized' | 'unavailable'> {
  try {
    await api.get('/auth/me');
    return 'ok';
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    return message.includes('→ 401') ? 'unauthorized' : 'unavailable';
  }
}

async function handleMcp(
  req: IncomingMessage,
  res: ServerResponse,
  baseUrl: string,
  allowedOrigins: readonly string[],
) {
  if (!originAllowed(req.headers.origin, allowedOrigins)) {
    sendJson(res, 403, { error: 'Nepovolený Origin' });
    return;
  }
  const token = bearerToken(req.headers.authorization);
  if (!token) {
    sendJson(res, 401, { error: 'Chybí Bearer token' });
    return;
  }
  const controller = new AbortController();
  res.once('close', () => controller.abort());
  const api = EventosApiClient.forBearer(baseUrl, token, controller.signal);
  const auth = await authenticate(api);
  if (auth !== 'ok') {
    sendJson(res, auth === 'unauthorized' ? 401 : 503, {
      error: auth === 'unauthorized' ? 'Neplatný přihlašovací token' : 'API není dostupné',
    });
    return;
  }

  const mcp = createMcpServer(api);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  res.on('close', () => {
    void transport.close();
    void mcp.close();
  });
  await mcp.connect(transport);
  await transport.handleRequest(req, res);
}

/** Streamable HTTP. Každý požadavek má vlastní server a token; demo přihlášení se nepoužije. */
export function startMcpHttp({
  baseUrl,
  port,
  host = process.env.MCP_HOST ?? '127.0.0.1',
  allowedOrigins = [],
}: McpHttpOptions): Promise<Server> {
  const server = createServer(async (req, res) => {
    try {
      const path = pathname(req.url);
      if (req.method === 'GET' && path === '/health') {
        sendJson(res, 200, { ok: true });
        return;
      }
      if (path !== '/mcp') {
        sendJson(res, 404, { error: 'Neznámá cesta' });
        return;
      }
      const bound = server.address();
      const boundPort = bound && typeof bound === 'object' ? bound.port : port;
      await handleMcp(req, res, baseUrl, allowedOriginsFor(boundPort, allowedOrigins));
    } catch {
      console.error('[eventos-mcp] HTTP požadavek selhal');
      sendJson(res, 500, { error: 'MCP požadavek selhal' });
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve(server));
  });
}
