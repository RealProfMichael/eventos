import { http, HttpResponse } from 'msw';
import { AiChatRequestSchema, AiStreamEventSchema, BuildingSchema } from '@eventos/shared';
import { mockUser, buildings } from './data';
import { unauthorized } from './auth';

const conversations = new Map<string, { userId: string; expiresAt: number }>();

/** Contract fixture, not a live model. Never falls through to real AI. */
export const aiHandlers = [
  // The offline chat fixture does not create proposals.
  ...['confirm', 'cancel'].map((action) =>
    http.post(`*/api/ai/actions/:id/${action}`, ({ request }) =>
      mockUser(request)
        ? HttpResponse.json({ statusCode: 404, message: 'Návrh nebyl nalezen.' }, { status: 404 })
        : unauthorized(),
    ),
  ),
  http.post('*/api/ai/chat', async ({ request }) => {
    const user = mockUser(request);
    if (!user) return unauthorized();
    const body = AiChatRequestSchema.safeParse(await request.json().catch(() => null));
    if (!body.success)
      return HttpResponse.json({ statusCode: 400, message: 'Neplatná zpráva' }, { status: 400 });
    for (const [id, record] of conversations) if (record.expiresAt <= Date.now()) conversations.delete(id);
    const id = body.data.conversationId;
    if (id && conversations.get(id)?.userId !== user.id)
      return HttpResponse.json({ statusCode: 404, message: 'Konverzace není dostupná.' }, { status: 404 });
    if (!id && conversations.size >= 100)
      return HttpResponse.json(
        { statusCode: 429, message: 'Kapacita konverzací je naplněná.' },
        { status: 429 },
      );
    const conversationId = id ?? crypto.randomUUID();
    conversations.set(conversationId, { userId: user.id, expiresAt: Date.now() + 600_000 });
    const events = [
      { type: 'tool', name: 'list_buildings', result: BuildingSchema.array().parse(buildings) },
      { type: 'text', delta: 'Ukázková odpověď asistenta nad testovacími daty. ' },
      {
        type: 'text',
        delta: `Budovy: ${buildings.map((building) => building.code).join(', ')}. Dostupnost místností tím není ověřená.`,
      },
      { type: 'done', conversationId },
    ].map((event) => AiStreamEventSchema.parse(event));
    const encoder = new TextEncoder();
    let cancelled = false;
    return new HttpResponse(
      new ReadableStream({
        async start(controller) {
          for (const event of events) {
            await new Promise((done) => setTimeout(done, 45));
            if (cancelled) return;
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
          }
          controller.close();
        },
        cancel() {
          cancelled = true;
        },
      }),
      { headers: { 'Content-Type': 'text/event-stream' } },
    );
  }),
];
