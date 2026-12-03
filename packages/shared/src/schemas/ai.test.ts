import { describe, expect, it } from 'vitest';
import { AiConfirmableOperationSchema, AiProposalOnlyOperationSchema, CreateAiActionSchema } from './ai';

describe('AI proposal boundary', () => {
  const operation = { kind: 'CREATE_EVENT', input: { title: 'Seminář', expectedAttendees: 20 } };
  it('uses the existing domain defaults and strips untrusted nested identity fields', () => {
    const parsed = CreateAiActionSchema.parse({
      operation: { ...operation, input: { ...operation.input, organizerId: 'other', actorType: 'SYSTEM' } },
    });
    expect(parsed.operation).toEqual({
      kind: 'CREATE_EVENT',
      input: { ...operation.input, visibility: 'PUBLIC', registrationOpen: false },
    });
  });
  it('rejects client-controlled lifecycle fields and operational tools outside A-20', () => {
    for (const extra of [{ userId: 'other' }, { status: 'EXECUTED' }, { expiresAt: '2099-01-01T00:00:00Z' }])
      expect(CreateAiActionSchema.safeParse({ operation, ...extra }).success).toBe(false);
    expect(CreateAiActionSchema.safeParse({ operation: { ...operation, actorType: 'AI' } }).success).toBe(
      false,
    );
    for (const kind of ['CHANGE_RESERVATION', 'NOTIFY_ATTENDEES', 'CONFIRM', 'unknown'])
      expect(CreateAiActionSchema.safeParse({ operation: { kind } }).success).toBe(false);
  });
  it('preserves reservation time validation instead of trusting the tool JSON schema', () => {
    expect(
      CreateAiActionSchema.safeParse({
        operation: {
          kind: 'CREATE_RESERVATION',
          input: {
            eventId: 'event',
            roomId: 'room',
            startsAt: '2027-01-03T14:00:00Z',
            endsAt: '2027-01-03T13:00:00Z',
          },
        },
      }).success,
    ).toBe(false);
  });
  it('distinguishes confirmed chat planning from proposal-only operations', () => {
    expect(AiConfirmableOperationSchema.safeParse(operation).success).toBe(true);
    for (const proposal of [
      { kind: 'CANCEL_RESERVATION', reservationId: 'reservation' },
      { kind: 'REGISTER_FOR_EVENT', eventId: 'event' },
    ]) {
      expect(CreateAiActionSchema.safeParse({ operation: proposal }).success).toBe(true);
      expect(AiProposalOnlyOperationSchema.safeParse(proposal).success).toBe(true);
      expect(AiConfirmableOperationSchema.safeParse(proposal).success).toBe(false);
    }
    expect(CreateAiActionSchema.safeParse({ operation: { kind: 'PLAN_RESERVATION' } }).success).toBe(false);
  });
  it('allows the same validated reservation input to be proposed and explicitly confirmed', () => {
    const operation = {
      kind: 'CREATE_RESERVATION',
      input: {
        eventId: 'event',
        roomId: 'room',
        startsAt: '2027-01-03T13:00:00Z',
        endsAt: '2027-01-03T14:00:00Z',
        note: 'Vlastní poznámka',
      },
    };
    expect(CreateAiActionSchema.parse({ operation }).operation).toEqual(operation);
    expect(AiConfirmableOperationSchema.parse(operation)).toEqual(operation);
    expect(AiProposalOnlyOperationSchema.safeParse(operation).success).toBe(false);
  });
});
