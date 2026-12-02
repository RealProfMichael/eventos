import { z } from 'zod';
import {
  AvailabilityResponseSchema,
  CalendarItemSchema,
  FreeSlotSchema,
  ScheduleCoverageSchema,
  formatPrague,
} from '@eventos/shared';
import type { ToolCall } from '@eventos/ai-core';

export interface VerifiedChoice {
  roomId: string;
  roomCode: string;
  buildingCode: string;
  capacity: number;
  startsAt: string;
  endsAt: string;
}
const alternatives = z.object({
  criteria: z.object({ durationMinutes: z.number().optional() }),
  unverifiedRoomDays: z.number(),
  options: z.array(
    z.object({
      roomId: z.string(),
      roomCode: z.string(),
      buildingCode: z.string(),
      capacity: z.number(),
      source: z.enum(['LIVE', 'FIXTURE']).nullable(),
      free: z.array(FreeSlotSchema),
    }),
  ),
});
const inspection = z.object({
  room: z.object({ code: z.string(), buildingCode: z.string() }),
  coverage: ScheduleCoverageSchema,
  free: z.array(FreeSlotSchema),
});
const calendar = z.object({ items: CalendarItemSchema.array(), truncated: z.boolean() });
const endTime = (value: string) => formatPrague(value, { timeStyle: 'short' });
const slotText = (startsAt: string, endsAt: string) => `${formatPrague(startsAt)}–${endTime(endsAt)}`;
const choiceText = (choice: VerifiedChoice) =>
  `${choice.buildingCode} / ${choice.roomCode} · ${slotText(choice.startsAt, choice.endsAt)} · ${choice.capacity} míst`;

function timedChoice(
  room: Omit<VerifiedChoice, 'startsAt' | 'endsAt'>,
  slot: z.infer<typeof FreeSlotSchema>,
  duration?: number,
): VerifiedChoice | undefined {
  const end =
    duration === undefined ? Date.parse(slot.endsAt) : Date.parse(slot.startsAt) + duration * 60_000;
  if (!Number.isFinite(end) || end > Date.parse(slot.endsAt) || end <= Date.parse(slot.startsAt)) return;
  return { ...room, startsAt: slot.startsAt, endsAt: new Date(end).toISOString() };
}

function availabilityAnswer(choices: VerifiedChoice[], unverified: number) {
  const recommendation = choices[0];
  const limitation = unverified ? '\nČást místností má neověřený rozvrh.' : '';
  if (!recommendation)
    return { text: 'Ve zvoleném období jsem nenašel ověřenou volnou možnost.' + limitation };
  const rest = choices.slice(1, 4);
  return {
    recommendation,
    text:
      [
        'Doporučený ověřený termín',
        choiceText(recommendation),
        ...(rest.length
          ? ['', 'Další ověřené možnosti', ...rest.map((choice) => '• ' + choiceText(choice))]
          : []),
      ].join('\n') + limitation,
  };
}

export function verifiedPlanningAnswer(
  call: ToolCall,
  result: unknown,
):
  | {
      text: string;
      recommendation?: VerifiedChoice;
    }
  | undefined {
  if (call.name === 'find_available_rooms') {
    const data = AvailabilityResponseSchema.safeParse(result);
    if (!data.success) return;
    const duration = typeof call.args.durationMinutes === 'number' ? call.args.durationMinutes : undefined;
    const choices = data.data.items.flatMap(({ room, coverage, freeSlots }) =>
      coverage.verified && coverage.source
        ? freeSlots.slice(0, 1).flatMap((slot) => {
            const picked = timedChoice(
              {
                roomId: room.id,
                roomCode: room.code,
                buildingCode: room.buildingCode,
                capacity: room.capacity,
              },
              slot,
              duration,
            );
            return picked ? [picked] : [];
          })
        : [],
    );
    return availabilityAnswer(choices, data.data.summary.unverifiedRooms);
  }
  if (call.name === 'search_room_options') {
    const data = alternatives.safeParse(result);
    if (!data.success) return;
    const choices = data.data.options.flatMap(({ source, free, ...room }) =>
      source
        ? free.slice(0, 1).flatMap((slot) => {
            const picked = timedChoice(room, slot, data.data.criteria.durationMinutes);
            return picked ? [picked] : [];
          })
        : [],
    );
    return availabilityAnswer(choices, data.data.unverifiedRoomDays);
  }
  if (call.name === 'inspect_room') {
    const data = inspection.safeParse(result);
    if (!data.success) return;
    const { room, coverage, free } = data.data;
    const label = `${room.buildingCode} / ${room.code}`;
    if (!coverage.verified || !coverage.source)
      return { text: `${label}: pro celé zadané období chybí ověřený rozvrh.` };
    return {
      text: free.length
        ? `${label} · ověřené volné úseky\n${free
            .slice(0, 5)
            .map((slot) => '• ' + slotText(slot.startsAt, slot.endsAt))
            .join('\n')}`
        : `${label}: v ověřeném období není volný úsek.`,
    };
  }
  if (call.name === 'list_event_calendar') {
    const data = calendar.safeParse(result);
    if (!data.success) return;
    if (!data.data.items.length)
      return { text: 'Kalendář EventOS pro zvolené období neukazuje žádné dostupné akce.' };
    return {
      text: [
        'Kalendář EventOS',
        ...data.data.items
          .slice(0, 6)
          .map(
            (item) =>
              `• ${item.title} · ${slotText(item.startsAt, item.endsAt)} · ${item.roomCode}${item.status === 'PENDING' ? ' · čeká na schválení' : ''}`,
          ),
        ...(data.data.truncated || data.data.items.length > 6
          ? ['Další termíny jsou v přehledu kalendáře.']
          : []),
      ].join('\n'),
    };
  }
}
