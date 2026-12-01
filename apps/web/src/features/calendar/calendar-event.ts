import type { EventInput } from '@fullcalendar/core';
import type { CalendarItem } from '@eventos/shared';

const COLORS = {
  // Potvrzená rezervace: plná indigo.
  CONFIRMED: { backgroundColor: '#4f46e5', borderColor: '#4338ca', textColor: '#ffffff' },
  // Čeká na schválení: světlá s oranžovým okrajem.
  PENDING: { backgroundColor: '#fef3c7', borderColor: '#d97706', textColor: '#78350f' },
  // Zrušená akce: šedá a přeškrtnutá, navíc s textem „Zrušeno“ (barva nesmí být jediný rozlišovací znak).
  CANCELLED: { backgroundColor: '#e2e8f0', borderColor: '#94a3b8', textColor: '#334155' },
} as const;

/** Převede položku z GET /calendar na událost FullCalendaru (měsíc, týden i seznam). */
export function toEvent(item: CalendarItem): EventInput {
  const cancelled = item.status === 'CANCELLED';
  const colors = cancelled ? COLORS.CANCELLED : item.status === 'PENDING' ? COLORS.PENDING : COLORS.CONFIRMED;
  return {
    id: item.id,
    title: `${cancelled ? 'Zrušeno: ' : ''}${item.title} · ${item.roomCode}`,
    start: item.startsAt,
    end: item.endsAt,
    extendedProps: { eventId: item.eventId, status: item.status },
    classNames: cancelled ? ['line-through', 'opacity-80'] : [],
    ...colors,
  };
}
