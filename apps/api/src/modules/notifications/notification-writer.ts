import type { Prisma } from '@prisma/client';
import { changedRoomIds, formatPrague, summarizeChanges, type DomainEvent } from '@eventos/shared';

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
  const changes = 'changes' in payload ? payload.changes : undefined;
  const registrationChange = message.name === 'event.updated' && message.payload.changes.registrationOpen;
  const published = message.name === 'event.updated' && message.payload.changes.status?.after === 'PUBLISHED';
  const title = published
    ? 'Akce zveřejněna'
    : registrationChange && typeof registrationChange.after === 'boolean'
      ? registrationChange.after
        ? 'Přihlašování otevřeno'
        : 'Přihlašování uzavřeno'
      : titles[message.name];
  if (!title) return;
  const actor = 'actor' in payload ? payload.actor : undefined;
  const actorName = actor?.name;
  const ids = message.name === 'reservation.changed' ? changedRoomIds(changes) : [];
  const rooms = ids.length
    ? await tx.room.findMany({
        where: { id: { in: ids } },
        select: { id: true, code: true, building: { select: { code: true } } },
      })
    : [];
  const lines = summarizeChanges(
    changes,
    new Map(rooms.map((room) => [room.id, `${room.building.code} / ${room.code}`])),
  );
  const body = [
    `${title}: ${event.title}.`,
    actor?.type === 'AI'
      ? `AI asistent${actorName ? ` · potvrdil/a ${actorName}` : ''}`
      : actorName
        ? `Provedl/a ${actorName}`
        : actor?.type === 'USER'
          ? 'Provedl uživatel EventOS'
          : 'Provedl systém EventOS',
    ...lines.map(({ label, before, after }) => `${label}: ${before} → ${after}`),
    ...('reservationId' in payload && !lines.some((line) => ['Začátek', 'Konec'].includes(line.label))
      ? [`Termín: ${formatPrague(payload.startsAt)} – ${formatPrague(payload.endsAt)}`]
      : []),
  ].join('\n');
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
