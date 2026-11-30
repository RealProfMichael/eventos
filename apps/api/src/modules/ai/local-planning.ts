import { Injectable } from '@nestjs/common';
import { createAiTimeContext, resolveAiTimeRange, type HistoryMessage } from '@eventos/ai-core';
import { formatPrague, freeGaps, parsePragueInput, type Room } from '@eventos/shared';
import type { AuthUser } from '../../common/auth/decorators';
import { CatalogService } from '../catalog/catalog.service';
import { EventsService } from '../events/events.service';

const roomPrefixes = 'OA|SP|PX|ZN|[ABCDEFGHJPRS]';
const compactRoom = new RegExp(`\\b(${roomPrefixes})-?(\\d{1,5})\\b`, 'i');
const separatedRoom = new RegExp(`\\b(${roomPrefixes}) +(\\d{1,5})\\b`);
const normalize = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

interface RoomCode {
  building: string;
  number: string;
}

function roomCode(message: string): RoomCode | undefined {
  const match = compactRoom.exec(message) ?? separatedRoom.exec(message);
  if (match) return { building: match[1].toUpperCase(), number: match[2] };
}

function dayAfter(date: string, days = 1) {
  const calendar = new Date(`${date}T00:00:00Z`);
  calendar.setUTCDate(calendar.getUTCDate() + days);
  return calendar.toISOString().slice(0, 10);
}

function findDate(message: string, time: ReturnType<typeof createAiTimeContext>) {
  const dates = new Set<string>();
  if (/\bdnes\b/.test(message)) dates.add(time.localDate);
  if (/\b(zitra|zitrek)\b/.test(message)) dates.add(time.tomorrowDate);
  if (/\bpozitri\b/.test(message)) dates.add(dayAfter(time.tomorrowDate));
  for (const [date] of message.matchAll(/\b\d{4}-\d{2}-\d{2}\b/g)) dates.add(date);
  for (const [, day, month, year] of message.matchAll(/\b(\d{1,2})\.\s*(\d{1,2})\.(?:\s*(\d{4})\b)?/g)) {
    dates.add(`${year ?? time.localDate.slice(0, 4)}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`);
  }
  return [...dates];
}

function asksForEvents(message: string) {
  return (
    /\bakc(e|i|ich)\b/.test(message) &&
    /\b(jake|jsou|budou|naplanovane|naplanovano|prehled|seznam|ukaz|ktere|ktereho)\b/.test(message) &&
    !/\b(vytvor|zaloz|udelat|usporadat|zarezervuj|naplanuj)\b/.test(message)
  );
}

const explicitRange =
  /\b(?:od |mezi )(\d{1,2}(?::\d{2})?)\s*(?:do |a |[-–]\s*)(\d{1,2}(?::\d{2})?)(?![:.\d])/;
const clockRange = /\b(\d{1,2}:\d{2})\s*(?:do |[-–]\s*)(\d{1,2}:\d{2})(?![:.\d])/;
const normalizeClock = (value: string) => (value.includes(':') ? value : `${value}:00`).padStart(5, '0');

type PlanningIntent =
  | {
      room?: RoomCode;
      date: string;
      interval?: { from: string; to: string };
      missingTime: boolean;
      mine: boolean;
    }
  | { question: string };

const asFollowUp = (message: string) =>
  /^(?:a\b|co\b|spis\b|jen\b|tak\b|od\b|do\b|mezi\b|v \d|dnes\b|zitra\b|pozitri\b|\d)/.test(message);
const withoutDates = (message: string) =>
  message.replace(/\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\.\s*\d{1,2}\.\s*(?:\d{4}\b)?/g, ' ');

export function planLocalQuery(
  body: string,
  history: readonly HistoryMessage[],
  now: Date,
): PlanningIntent | undefined {
  const message = normalize(body);
  const time = createAiTimeContext(now);
  const days = findDate(message, time);
  const plain = withoutDates(message);
  const clock = explicitRange.exec(plain) ?? clockRange.exec(plain);
  let room = roomCode(body);
  let events = !room && asksForEvents(message);
  const clockHint = /\b(?:od|kolem|v|do) \d{1,2}(?::\d{2})?\b/.test(plain);
  const continues = asFollowUp(message) && (days.length > 0 || !!clock || clockHint);
  let oldDays: string[] = [];
  let previous = '';
  let previousStart: string | undefined;
  if (continues) {
    for (const turn of history
      .filter((item) => item.role === 'user')
      .slice(-8)
      .reverse()) {
      const prior = normalize(turn.text);
      previousStart ??= /\bod (\d{1,2}(?::\d{2})?)\b/.exec(withoutDates(prior))?.[1];
      if (!oldDays.length) oldDays = findDate(prior, time);
      const priorRoom = roomCode(turn.text);
      const priorEvents = asksForEvents(prior);
      if (priorRoom || priorEvents) {
        previous = prior;
        if (!room && !events) {
          room = priorRoom;
          events = !room && priorEvents;
        }
        break;
      }
      if (!asFollowUp(prior)) break;
    }
  }
  if (!events && !room) return;
  // Explicit writes go through the usual proposal flow with confirmation.
  if (room && /\b(zarezervuj|potvrd|zverejni|vytvor koncept|zaloz koncept)\b/.test(message)) return;
  if (
    room &&
    !continues &&
    !days.length &&
    !clock &&
    !/\b(voln\w*|obsazen\w*|akci|rozvrh|termin|kdy)\b/.test(message)
  )
    return;
  const requested = days.length ? days : oldDays;
  if (requested.length !== 1)
    return {
      question:
        requested.length > 1
          ? 'Který den mám ověřit? Napište jedno konkrétní datum.'
          : 'Který den mám ověřit?',
    };
  const endOnly = /^(?:a )?do (\d{1,2}(?::\d{2})?)\b/.exec(plain)?.[1];
  const interval = clock
    ? { from: normalizeClock(clock[1]), to: normalizeClock(clock[2]) }
    : endOnly && previousStart
      ? { from: normalizeClock(previousStart), to: normalizeClock(endOnly) }
      : undefined;
  return {
    room,
    date: requested[0],
    interval,
    missingTime: !interval && clockHint,
    mine: /\bmoje\b/.test(message) || /\bmoje\b/.test(previous),
  };
}

function findRoom(rooms: Room[], { building, number }: RoomCode) {
  const codeInBuilding = (code: string) => code.toUpperCase().replace(new RegExp(`^${building}[- ]?`), '');
  const exact = rooms.filter((item) => codeInBuilding(item.code) === number);
  return exact.length
    ? exact
    : rooms.filter(
        (item) =>
          /^\d+$/.test(codeInBuilding(item.code)) && Number(codeInBuilding(item.code)) === Number(number),
      );
}
const localClock = (date: Date | string) => formatPrague(date, { hour: '2-digit', minute: '2-digit' });

@Injectable()
export class LocalPlanning {
  constructor(
    private readonly catalog: CatalogService,
    private readonly events: EventsService,
  ) {}

  async answer(intent: PlanningIntent, user: AuthUser): Promise<string> {
    if ('question' in intent) return intent.question;
    if (intent.missingTime) return 'Jak dlouho má akce trvat, nebo do kolika hodin mám termín ověřit?';
    let from: string;
    let to: string;
    try {
      if (intent.interval) {
        const time = resolveAiTimeRange({ date: intent.date, ...intent.interval });
        from = time.startsAt;
        to = time.endsAt;
      } else {
        from = parsePragueInput(`${intent.date}T00:00`);
        to = parsePragueInput(`${dayAfter(intent.date)}T00:00`);
      }
    } catch {
      return 'Zadané datum nebo čas není jednoznačný. Napište platné datum a případně čas od–do.';
    }
    const day = formatPrague(from, { dateStyle: 'long' });
    if (!intent.room) {
      const items = await this.events.calendar({ from, to, mine: intent.mine }, user);
      const when = intent.interval ? `${day} od ${localClock(from)} do ${localClock(to)}` : day;
      if (!items.length)
        return `V kalendáři EventOS pro ${when} nejsou žádné akce, které máte oprávnění vidět.`;
      const rows = items
        .slice(0, 10)
        .map(
          (item) =>
            `• ${formatPrague(item.startsAt)}–${localClock(item.endsAt)} · ${item.title} · ${item.roomCode}${item.status === 'PENDING' ? ' · čeká na schválení' : ''}`,
        );
      return [
        `Kalendář EventOS pro ${when}`,
        ...rows,
        ...(items.length > rows.length
          ? [`Dalších ${items.length - rows.length} akcí najdete v kalendáři.`]
          : []),
      ].join('\n');
    }

    const code = intent.room;
    const label = `${code.building}${code.number}`;
    const rooms = findRoom(await this.catalog.listRooms({ buildingCode: code.building }), code);
    if (!rooms.length)
      return `Místnost ${label} jsem v katalogu aktivních místností nenašel. Zkontrolujte označení v sekci Budovy a místnosti.`;
    if (rooms.length !== 1) return `Kód ${label} odpovídá více místnostem. Vyberte přesný kód v katalogu.`;
    const occupancy = await this.catalog.getOccupancy(rooms[0].id, { from, to });
    const window = { start: new Date(from), end: new Date(to) };
    const busy = occupancy.items.map((item) => ({
      start: new Date(item.startsAt),
      end: new Date(item.endsAt),
    }));
    const gaps = freeGaps(window, busy);
    const source =
      occupancy.coverage.source === 'LIVE' ? 'živý rozvrh STAG a rezervace EventOS' : 'uložená data EventOS';
    if (!occupancy.coverage.verified) {
      const known = busy.length ? ' V tomto období jsou evidované obsazené úseky.' : '';
      return `Pro ${label} dne ${day} chybí ověřený rozvrh pro celé období. Volno nemohu potvrdit.${known}`;
    }
    const endClock = (date: Date) =>
      date.getTime() === window.end.getTime() && !intent.interval ? '24:00' : localClock(date);
    const slots = gaps.slice(0, 8).map(({ start, end }) => `${localClock(start)}–${endClock(end)}`);
    const available = !busy.length
      ? `Celé ověřené období je volné (${slots[0]}).`
      : slots.length
        ? `Ověřené volné úseky: ${slots.join(', ')}.${gaps.length > slots.length ? ' Další úseky uvidíte v detailu místnosti.' : ''}`
        : 'V ověřeném období není volný úsek.';
    return `${label}, ${day}${intent.interval ? ` v ${localClock(from)}–${localClock(to)}` : ''}. ${available}\nZdroj: ${source}.`;
  }
}
