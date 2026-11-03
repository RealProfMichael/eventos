import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { reservationWriteError } from './reservation-errors';

describe('reservation database failures', () => {
  it.each([
    new Prisma.PrismaClientKnownRequestError('constraint', {
      code: 'P2004',
      clientVersion: 'test',
      meta: { database_error: 'Reservation_no_active_overlap' },
    }),
    new Prisma.PrismaClientKnownRequestError('transaction', { code: 'P2034', clientVersion: 'test' }),
    new Prisma.PrismaClientKnownRequestError('deadlock', {
      code: 'P2010',
      clientVersion: 'test',
      meta: { code: '40P01' },
    }),
    new Prisma.PrismaClientUnknownRequestError('Reservation_no_active_overlap', { clientVersion: 'test' }),
  ])('maps an identified occupancy race to a controlled 409', (error) => {
    expect(() => reservationWriteError(error)).toThrow(ConflictException);
  });

  it.each([
    new Error('audit failed'),
    new Prisma.PrismaClientKnownRequestError('unrelated constraint', {
      code: 'P2004',
      clientVersion: 'test',
      meta: { database_error: 'other_constraint' },
    }),
    new Prisma.PrismaClientKnownRequestError('SQL failed', {
      code: 'P2010',
      clientVersion: 'test',
      meta: { code: '23514' },
    }),
  ])('preserves unrelated failures rather than pretending they are conflicts', (error) => {
    expect.assertions(1);
    try {
      reservationWriteError(error);
    } catch (caught) {
      expect(caught).toBe(error);
    }
  });
});
