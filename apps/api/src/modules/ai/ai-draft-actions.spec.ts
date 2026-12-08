import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { afterEach, expect, it, vi } from 'vitest';
import type { AuthUser } from '../../common/auth/decorators';
import type { PrismaService } from '../../common/prisma/prisma.service';
import type { EventsService } from '../events/events.service';
import type { ReservationsService } from '../reservations/reservations.service';
import type { AvailabilityService } from '../availability/availability.service';
import { AiDraftActions } from './ai-draft-actions';
import type { AiActionStore } from './ai-action-store';

afterEach(() => vi.unstubAllEnvs());
it('uses the same disabled feature gate for REST proposals, chat proposals and resolution', async () => {
  vi.stubEnv('AI_DRAFT_PROPOSALS_ENABLED', 'false');
  const create = vi.fn();
  const findFirst = vi.fn();
  const service = new AiDraftActions(
    { aiAction: { create, findFirst } } as unknown as PrismaService,
    {} as EventsService,
    {} as ReservationsService,
    {} as AvailabilityService,
    { create } as unknown as AiActionStore,
  );
  const user: AuthUser = { id: 'owner', email: 'owner@eventos.local', name: 'Owner', role: 'ORGANIZER' };
  const input = {
    title: 'Koncept',
    expectedAttendees: 20,
    visibility: 'PUBLIC' as const,
    registrationOpen: false,
  };
  await expect(
    service.proposeOperation(user, { operation: { kind: 'CREATE_EVENT', input } }),
  ).rejects.toBeInstanceOf(ForbiddenException);
  await expect(service.propose(user, input)).rejects.toBeInstanceOf(ForbiddenException);
  await expect(service.resolve('proposal', user, 'confirm')).rejects.toBeInstanceOf(NotFoundException);
  expect(create).not.toHaveBeenCalled();
  expect(findFirst).not.toHaveBeenCalled();
});
