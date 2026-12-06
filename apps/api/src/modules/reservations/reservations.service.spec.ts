import { describe, expect, it } from 'vitest';
import { ReservationsService } from './reservations.service';
import type { AuthUser } from '../../common/auth/decorators';

const organizer: AuthUser = {
  id: 'user-1',
  email: 'organizator@eventos.local',
  name: 'Organizátor',
  role: 'ORGANIZER',
};
const admin: AuthUser = { ...organizer, id: 'admin-1', role: 'ADMIN' };

function harness() {
  const queries: unknown[] = [];
  let eventLookups = 0;
  const prisma = {
    event: {
      findUnique: async () => {
        eventLookups += 1;
        return { id: 'evt-foreign', organizerId: 'someone-else' };
      },
    },
    reservation: {
      findMany: async (args: unknown) => {
        queries.push(args);
        return [];
      },
    },
  };
  return {
    service: new ReservationsService(prisma as never, {} as never, {} as never),
    queries,
    eventLookups: () => eventLookups,
  };
}

describe('reservation list ownership', () => {
  it('keeps mine as reservations of events the caller organizes', async () => {
    const { service, queries } = harness();
    await service.list({ mine: true }, admin);
    expect(queries).toEqual([
      {
        where: { eventId: undefined, status: undefined, event: { organizerId: admin.id } },
        orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
      },
    ]);
  });

  it('lists requests the caller made on someone else event', async () => {
    const { service, queries, eventLookups } = harness();
    await service.list({ requestedByMe: true, eventId: 'evt-foreign' }, organizer);
    expect(eventLookups()).toBe(0);
    expect(queries).toEqual([
      {
        where: { eventId: 'evt-foreign', status: undefined, requestedById: organizer.id },
        orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
      },
    ]);
  });

  it('does not treat an admin without mine as the requester', async () => {
    const { service, queries } = harness();
    await service.list({}, admin);
    expect(queries[0]).toMatchObject({ where: { eventId: undefined, status: undefined } });
    expect(JSON.stringify(queries[0])).not.toContain('requestedById');
    expect(JSON.stringify(queries[0])).not.toContain('organizerId');
  });
});
