import { http, HttpResponse } from 'msw';
import {
  AiActionSchema,
  AiConfirmableOperationSchema,
  CreateAiActionSchema,
  type AiAction,
  type User,
} from '@eventos/shared';
import { mockEventGroups, mockUser, rooms, users } from './data';
import { unauthorized } from './auth';
import { mockEvents, type StoredEvent } from './event-data';

/** Local fixture state only. Creating a proposal never changes mockEvents or reservations. */
export const mockAiActions = new Map<string, { userId: string; action: AiAction; createdAt: number }>();
const error = (status: number, message: string) =>
  HttpResponse.json({ statusCode: status, message }, { status });
const canManage = (user: User, event: StoredEvent) => user.role === 'ADMIN' || user.id === event.organizerId;
function canRead(user: User, event: StoredEvent) {
  if (canManage(user, event)) return true;
  const participant = event.registrations.some((row) => row.userId === user.id);
  if (event.audienceGroupId)
    return (
      mockEventGroups.some((group) => group.id === event.audienceGroupId) &&
      !!users.find((member) => member.id === user.id)?.groupIds?.includes(event.audienceGroupId) &&
      (['PUBLISHED', 'COMPLETED'].includes(event.status) || (event.status === 'CANCELLED' && participant))
    );
  if (event.status === 'CANCELLED') return participant;
  return (
    ['PUBLISHED', 'COMPLETED'].includes(event.status) &&
    (event.visibility === 'PUBLIC' || user.role === 'SPACE_MANAGER' || participant)
  );
}

export const aiActionHandlers = [
  ...(['confirm', 'cancel'] as const).map((decision) =>
    http.post(`*/api/ai/actions/:id/${decision}`, ({ request, params }) => {
      const user = mockUser(request);
      if (!user) return unauthorized();
      const record = mockAiActions.get(String(params.id));
      if (!record || record.userId !== user.id) return error(404, 'Návrh nebyl nalezen.');
      if (record.action.status !== 'PROPOSED') return HttpResponse.json(record.action);
      if (Date.parse(record.action.expiresAt) <= Date.now() || decision === 'cancel') {
        record.action = AiActionSchema.parse({
          ...record.action,
          status: Date.parse(record.action.expiresAt) <= Date.now() ? 'EXPIRED' : 'CANCELLED',
        });
        return HttpResponse.json(record.action);
      }
      if (!AiConfirmableOperationSchema.safeParse(record.action.operation).success)
        return error(409, 'Tento typ návrhu není dostupný.');
      return error(501, 'Potvrzení konceptu tato offline fixture neimplementuje. Použijte skutečné API.');
    }),
  ),
  http.post('*/api/ai/actions', async ({ request }) => {
    const user = mockUser(request);
    if (!user) return unauthorized();
    const body = CreateAiActionSchema.safeParse(await request.json().catch(() => null));
    if (!body.success) return error(400, 'Neplatný vstup');
    const operation =
      body.data.operation.kind === 'CREATE_EVENT'
        ? { ...body.data.operation, input: { ...body.data.operation.input, registrationOpen: false } }
        : body.data.operation;
    if (operation.kind !== 'REGISTER_FOR_EVENT' && user.role === 'MEMBER')
      return error(403, 'Na tuto akci nemáte oprávnění.');
    if (operation.kind === 'CREATE_RESERVATION') {
      const event = mockEvents.find((row) => row.id === operation.input.eventId);
      if (!event || !canManage(user, event)) return error(404, 'Akce nenalezena.');
      if (!rooms.some((room) => room.id === operation.input.roomId))
        return error(404, 'Místnost nenalezena.');
    } else if (operation.kind === 'CANCEL_RESERVATION') {
      const event = mockEvents.find((row) => row.reservations.some((r) => r.id === operation.reservationId));
      if (!event || !canManage(user, event)) return error(404, 'Rezervace nenalezena.');
    } else if (operation.kind === 'REGISTER_FOR_EVENT') {
      const event = mockEvents.find((row) => row.id === operation.eventId);
      if (!event || !canRead(user, event)) return error(404, 'Akce nenalezena.');
    }
    const now = Date.now();
    for (const [id, record] of mockAiActions)
      if (
        ['PROPOSED', 'CANCELLED', 'EXPIRED', 'FAILED'].includes(record.action.status) &&
        record.action.result == null &&
        Date.parse(record.action.expiresAt) < now - 24 * 60 * 60_000
      )
        mockAiActions.delete(id);
    if (
      [...mockAiActions.values()].filter((row) => row.userId === user.id && row.createdAt >= now - 60_000)
        .length >= 30
    )
      return error(429, 'Limit 30 AI návrhů za minutu je vyčerpán. Zkuste to později.');
    const action = AiActionSchema.parse({
      id: crypto.randomUUID(),
      status: 'PROPOSED',
      operation,
      expiresAt: new Date(now + 600_000).toISOString(),
    });
    mockAiActions.set(action.id, { userId: user.id, action, createdAt: now });
    return HttpResponse.json(action, { status: 201 });
  }),
];
