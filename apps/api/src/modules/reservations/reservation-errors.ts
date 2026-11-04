import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/** Never turn an unrelated audit/DB failure into an alleged room conflict. */
export function reservationWriteError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    const detail = JSON.stringify(error.meta ?? {});
    if (
      (error.code === 'P2004' && detail.includes('Reservation_no_active_overlap')) ||
      error.code === 'P2034' ||
      (error.code === 'P2010' && error.meta?.code === '40P01')
    )
      throw new ConflictException('Dostupnost se mezitím změnila. Obnovte údaje a zkuste to znovu.');
  }
  // Prisma represents PostgreSQL exclusion violations as an unknown error in some versions.
  if (
    error instanceof Prisma.PrismaClientUnknownRequestError &&
    error.message.includes('Reservation_no_active_overlap')
  )
    throw new ConflictException('Termín koliduje s aktivní rezervací.');
  throw error;
}
