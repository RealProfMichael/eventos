import type { Prisma } from '@prisma/client';
import type { DomainEvent } from '@eventos/shared';

/** Called and awaited BEFORE source commit. No SMTP or EventEmitter in this transaction. */
export async function persistDomainNotifications(tx: Prisma.TransactionClient, message: DomainEvent) {
  const payload = message.payload;
  const eventIds =
    'eventId' in payload
      ? [payload.eventId]
      : 'affectedReservationIds' in payload
        ? (
            await tx.reservation.findMany({
              where: { id: { in: payload.affectedReservationIds } },
              select: { eventId: true },
              distinct: ['eventId'],
            })
          ).map((row) => row.eventId)
        : [];
  for (const eventId of eventIds) await persistForEvent(tx, message, eventId);
}

async function persistForEvent(tx: Prisma.TransactionClient, message: DomainEvent, eventId: string) {
  const payload = message.payload;
  const event = await tx.event.findUnique({
    where: { id: eventId },
    select: {
      id: true,
      title: true,
      organizerId: true,
      registrations: { select: { id: true, userId: true, status: true } },
    },
  });
  if (!event) throw new Error('Notification source event is missing');
  const users = new Set<string>([event.organizerId]);
  if ('registrationId' in payload) {
    users.add(payload.userId);
  } else {
    const justCancelled =
      message.name === 'event.cancelled' ? message.payload.changes.cancelledRegistrationIds?.after : [];
    const cancelledIds = new Set(Array.isArray(justCancelled) ? justCancelled : []);
    for (const row of event.registrations) {
      if (row.status !== 'CANCELLED' || cancelledIds.has(row.id)) users.add(row.userId);
    }
  }
  // Deliberate allowlist. Never serialize changes, reservation.note, rejection reason or the payload.
  const titles: Partial<Record<DomainEvent['name'], string>> = {
    'reservation.created': 'Rezervace vytvořena',
    'reservation.cancelled': 'Rezervace zrušena',
    'reservation.changed': 'Rezervace změněna',
    'reservation.approved': 'Rezervace schválena',
    'reservation.rejected': 'Rezervace zamítnuta',
    'event.updated': 'Akce změněna',
    'event.cancelled': 'Akce zrušena',
    'registration.created': 'Přihláška aktualizována',
    'registration.cancelled': 'Přihláška zrušena',
    'room.blocked': 'Prostor nedostupný',
    'stag.sync.finished': 'Rozvrh změněn',
  };
  const title = titles[message.name];
  if (!title) return;
  const body = `${title}: ${event.title}.`;
  await tx.notification.createMany({
    data: [...users].map((userId) => ({
      userId,
      dedupeKey: 'eventId' in payload ? message.id : `${message.id}:event:${event.id}`,
      type: message.name,
      title,
      body,
      link: `/events/${event.id}`,
    })),
    skipDuplicates: true,
  });
}
