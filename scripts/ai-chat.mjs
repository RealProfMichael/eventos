import { createRequire } from 'node:module';
import { parseArgs } from 'node:util';

const requireApi = createRequire(new URL('../apps/api/package.json', import.meta.url));
const { readSseJson } = requireApi('@eventos/ai-core');
const { AiChatRequestSchema, AiStreamEventSchema, LoginResponseSchema } = requireApi('@eventos/shared');
const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { conversation: { type: 'string' } },
});
const body = AiChatRequestSchema.parse({
  message: positionals.join(' '),
  conversationId: values.conversation,
});
const controller = new AbortController();
const cancel = () => controller.abort();
process.once('SIGINT', cancel);
try {
  const base = process.env.EVENTOS_API_URL ?? 'http://localhost:3000/api';
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(125_000)]);
  let token = process.env.EVENTOS_TOKEN;
  if (!token) {
    const login = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal,
      body: JSON.stringify({
        email: process.env.EVENTOS_EMAIL ?? 'organizator@eventos.local',
        password: process.env.EVENTOS_PASSWORD ?? 'eventos123',
      }),
    });
    if (!login.ok) throw new Error(`Přihlášení selhalo (${login.status}).`);
    token = LoginResponseSchema.parse(await login.json()).accessToken;
  }
  const response = await fetch(`${base}/ai/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok)
    throw new Error(
      `Chat nelze spustit (${response.status}). Zkontrolujte konfiguraci API, model a přihlášení.`,
    );
  let done = false;
  for await (const raw of readSseJson(response, signal, 520 * 1024)) {
    const event = AiStreamEventSchema.parse(raw);
    if (event.type === 'text') process.stdout.write(event.delta);
    if (event.type === 'tool') console.error(`[nástroj: ${event.name}]`);
    if (event.type === 'error') {
      console.error(event.message);
      process.exitCode = 1;
    }
    if (event.type === 'done') {
      done = true;
      console.log(`\nKonverzace: ${event.conversationId}`);
    }
  }
  if (!done) throw new Error('Odpověď se nedokončila.');
} catch {
  console.error('AI chat se nepodařilo dokončit. Ověřte běh API/MCP a backend konfiguraci.');
  process.exitCode = 1;
} finally {
  process.removeListener('SIGINT', cancel);
}
