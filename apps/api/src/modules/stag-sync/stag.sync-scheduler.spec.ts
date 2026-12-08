import { describe, expect, it, vi } from 'vitest';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DomainEvents, type DomainEvent } from '@eventos/shared';
import { syncScheduleConfig, scheduledSyncInput } from './stag.sync-scheduler';
import { emitSyncFinished, syncErrorCode } from './stag.sync-runs';
import { StagSyncLeaseLost } from './stag.sync-lease';

const config = (values: Record<string, string | undefined>) => ({
  get: <T>(key: string) => values[key] as T | undefined,
});
describe('scheduled sync configuration', () => {
  it('bounds a listener that never finishes so the durable event can be retried', async () => {
    vi.useFakeTimers();
    try {
      const events = new EventEmitter2();
      events.on(DomainEvents.StagSyncFinished, () => new Promise(() => {}));
      const event: DomainEvent<'stag.sync.finished'> = {
        id: 'sync:1',
        name: DomainEvents.StagSyncFinished,
        occurredAt: new Date().toISOString(),
        payload: { syncRunId: '1', roomIds: [], affectedReservationIds: [] },
      };
      const result = expect(emitSyncFinished(events, event)).rejects.toThrow('EVENT_DELIVERY_TIMEOUT');
      await vi.advanceTimersByTimeAsync(5_000);
      await result;
    } finally {
      vi.useRealTimers();
    }
  });
  it('does not start network work by default', () => {
    expect(syncScheduleConfig(config({}))).toEqual({ enabled: false });
  });
  it.each(['', '   ', undefined])('treats an empty room filter as omitted (%s)', (roomCodes) => {
    const result = syncScheduleConfig(
      config({
        STAG_SYNC_ENABLED: 'true',
        STAG_SYNC_BUILDINGS: 'J,A,S,B',
        STAG_SYNC_DAYS: '7',
        STAG_SYNC_ROOM_CODES: roomCodes,
      }),
    );
    expect(result.enabled).toBe(true);
    if (result.enabled) expect(result.roomCodes).toBeUndefined();
  });
  it.each([
    { STAG_SYNC_ENABLED: 'yes' },
    { STAG_SYNC_ENABLED: 'true' },
    { STAG_SYNC_ENABLED: 'true', STAG_SYNC_BUILDINGS: 'J', STAG_SYNC_CRON: 'invalid' },
    { STAG_SYNC_ENABLED: 'true', STAG_SYNC_BUILDINGS: 'J', STAG_SYNC_DAYS: '0' },
  ])('rejects incomplete or invalid configuration %s', (values) => {
    expect(() => syncScheduleConfig(config(values))).toThrow();
  });
  it('uses Prague calendar boundaries across the 25-hour autumn day', () => {
    const result = scheduledSyncInput(
      syncScheduleConfig(
        config({ STAG_SYNC_ENABLED: 'true', STAG_SYNC_BUILDINGS: 'J', STAG_SYNC_DAYS: '1' }),
      ),
      new Date('2026-10-25T12:00Z'),
    );
    expect(result.from).toBe('2026-10-24T22:00:00.000Z');
    expect(result.to).toBe('2026-10-25T23:00:00.000Z');
  });
  it('rejects duplicated scope rather than scheduling an invalid job', () => {
    expect(() =>
      scheduledSyncInput(
        syncScheduleConfig(config({ STAG_SYNC_ENABLED: 'true', STAG_SYNC_BUILDINGS: 'J,J' })),
      ),
    ).toThrow();
  });
  it('does not expose arbitrary exception messages as admin diagnostics', () => {
    expect(syncErrorCode(new Error('postgres://user:secret@example.test'))).toBe('IMPORT_FAILED');
    expect(syncErrorCode({ code: 'HTTP', url: 'secret' })).toBe('HTTP');
    expect(syncErrorCode(new StagSyncLeaseLost())).toBe('SYNC_LEASE_LOST');
  });
});
