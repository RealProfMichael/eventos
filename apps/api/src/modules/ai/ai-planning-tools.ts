import { Injectable, NotFoundException } from '@nestjs/common';
import { AssistantError, resolveAiTimeRange, type ReadTool, type ToolCall } from '@eventos/ai-core';
import {
  AvailabilitySearchSchema,
  CreateEventSchema,
  RoomSelectionSchema,
  freeGaps,
  parsePragueInput,
  type AiReservationTarget,
} from '@eventos/shared';
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import type { AuthUser } from '../../common/auth/decorators';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AvailabilityService } from '../availability/availability.service';
import { CatalogService } from '../catalog/catalog.service';
import { EventsService } from '../events/events.service';
import { AiDraftActions } from './ai-draft-actions';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const count = z.number().int().min(1).max(100_000);
const range = { fromDate: date, throughDate: date.optional() };
const groupName = z.string().trim().min(2).max(80);
const dayHours = { from: clock, to: clock };
const schemas = {
  list_event_calendar: z
    .object({ ...range, mine: z.boolean().optional(), buildingCode: z.string().max(8).optional() })
    .strict(),
  list_group_calendar: z.object({ ...range, groupName }).strict(),
  get_event_overview: z.object({ eventId: z.string().min(1).max(128) }).strict(),
  list_my_events: z.object({ title: z.string().trim().min(2).max(120).optional() }).strict(),
  inspect_room: z
    .object({
      room: z.string().trim().min(1).max(32),
      buildingCode: z.string().max(8).optional(),
      date,
      from: clock.optional(),
      to: clock.optional(),
    })
    .strict(),
  search_room_options: z
    .object({
      ...range,
      ...dayHours,
      minCapacity: count,
      durationMinutes: z.number().int().min(15).max(1440).optional(),
      buildingCodes: z.array(z.string().max(8)).max(8).optional(),
      features: z.array(z.string().max(60)).max(8).optional(),
      roomType: z.string().max(60).optional(),
    })
    .strict(),
  propose_event_draft: z
    .object({
      title: z.string().trim().min(3).max(200),
      description: z.string().max(5000).optional(),
      expectedAttendees: count,
      groupName: groupName.optional(),
    })
    .strict(),
  propose_reservation: z
    .object({
      useRecommendedSlot: z.boolean().optional(),
      roomId: z.string().min(1).max(128).optional(),
      startsAt: z.string().datetime({ offset: true }).optional(),
      endsAt: z.string().datetime({ offset: true }).optional(),
      eventId: z.string().min(1).max(128).optional(),
      title: z.string().trim().min(3).max(200).optional(),
      expectedAttendees: count.optional(),
      groupName: groupName.optional(),
    })
    .strict(),
};
type Name = keyof typeof schemas;
const descriptions: Record<Name, string> = {
  list_event_calendar:
    'Seznam skutečných akcí EventOS v místních kalendářních dnech od fromDate do throughDate včetně. Bez budovy funguje pro celý kampus. Běžně čte zveřejněné akce; mine=true čte termíny mých akcí. Výuka ze STAG sem nepatří.',
  list_group_calendar:
    'Kalendář zveřejněných akcí jedné uživatelem uvedené skupiny. Použij její přesný název a místní datum od fromDate do throughDate včetně. Ověřený výsledek se zobrazí uživateli přímo.',
  get_event_overview:
    'Přehled události podle ID z kalendáře nebo vlastních akcí. Vrací stav, přihlášky a prostor bez osobních údajů, soukromých poznámek či seznamu účastníků.',
  list_my_events:
    'Vlastní aktivní akce a koncepty s počtem účastníků a stavem rezervace. Pole title je nepovinná část názvu, který uvedl uživatel. Použij k nalezení ID akce před návrhem rezervace.',
  inspect_room:
    'Rozvrh, obsazenost a ověřené volné úseky konkrétní místnosti podle uživatelského kódu (například J30). Při vynechání from i to vypíše celý místní den. Při nejasném kódu lze přidat buildingCode.',
  search_room_options:
    'Hledá alternativy a ověřené volné místnosti. Časy HH:mm jsou místní a platí samostatně pro každý vybraný den. throughDate je nepovinný poslední den (nejvýše 14 dnů). Pokud délku neznáš, můžeš vrátit kandidáty pro celé časové okno nebo se doptat před rezervací. Pro přesné okno i kratší než 15 min vynech durationMinutes. Vrať možnosti bez dalšího schvalování vyhledávání.',
  propose_event_draft:
    'Připraví potvrzovací kartu pro nový koncept bez termínu. Pouze na výslovnou žádost. Při omezení na skupinu zadej její název v groupName. Akce vznikne stiskem tlačítka v kartě.',
  propose_reservation:
    'Vytvoří kartu k potvrzení rezervace. Použij při žádosti o rezervaci konkrétního ověřeného termínu a místnosti. Pro doporučenou možnost použij useRecommendedSlot=true a vynech roomId/startsAt/endsAt. Pro jiný konkrétní termín zadej roomId, startsAt, endsAt z ověřených nástrojů. Zadej buď eventId vlastní existující akce, nebo title a expectedAttendees nové akce. Pro novou akci omezenou na skupinu zadej také groupName. Rezervace vznikne jen po kliknutí na potvrzení.',
};

const toSchema = zodToJsonSchema as unknown as (
  value: z.ZodTypeAny,
  options: { target: 'openApi3'; $refStrategy: 'none' },
) => Record<string, unknown>;

function declarations(names: readonly Name[]): ReadTool[] {
  return names.map((name) => {
    const inputSchema = toSchema(schemas[name], { target: 'openApi3', $refStrategy: 'none' });
    delete inputSchema.$schema;
    return { name, description: descriptions[name], inputSchema };
  });
}
const viewNames = [
  'list_event_calendar',
  'list_group_calendar',
  'list_my_events',
  'get_event_overview',
  'inspect_room',
  'search_room_options',
] as const;
const actionNames = ['propose_event_draft', 'propose_reservation'] as const;
const viewTools = declarations(viewNames);
const actionTools = declarations(actionNames);

function input<K extends Name>(name: K, args: ToolCall['args']): z.infer<(typeof schemas)[K]> {
  const valid = schemas[name].safeParse(args);
  if (!valid.success) throw new AssistantError('TOOL_INVALID_ARGUMENTS');
  return valid.data as z.infer<(typeof schemas)[K]>;
}
function addCalendarDays(date: string, offset: number) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + offset);
  return value.toISOString().slice(0, 10);
}
function days(fromDate: string, throughDate = fromDate, limit = 31) {
  try {
    const from = parsePragueInput(`${fromDate}T00:00`);
    const to = parsePragueInput(`${addCalendarDays(throughDate, 1)}T00:00`);
    const length = (Date.parse(throughDate) - Date.parse(fromDate)) / 86_400_000 + 1;
    if (length < 1 || length > limit || from >= to) throw new Error('range');
    return { from, to, length };
  } catch {
    throw new AssistantError('TIME_NEEDS_CLARIFICATION');
  }
}

function time(date: string, from: string, to: string) {
  try {
    return resolveAiTimeRange({ date, from, to });
  } catch {
    throw new AssistantError('TIME_NEEDS_CLARIFICATION');
  }
}

function roomCode(value: string) {
  return value
    .trim()
    .toUpperCase()
    .replace(/[-/\s]+/g, '')
    .replace(/^([A-Z]+)0+(?=\d)/, '$1');
}

@Injectable()
export class AiPlanningTools {
  constructor(
    private readonly catalog: CatalogService,
    private readonly events: EventsService,
    private readonly availability: AvailabilityService,
    private readonly prisma: PrismaService,
    private readonly drafts: AiDraftActions,
  ) {}

  list(allowActions: boolean) {
    return allowActions ? [...viewTools, ...actionTools] : viewTools;
  }

  async call(call: ToolCall, user: AuthUser, signal: AbortSignal) {
    signal.throwIfAborted();
    switch (call.name) {
      case 'list_event_calendar': {
        const { fromDate, throughDate, mine, buildingCode } = input(call.name, call.args);
        const { from, to } = days(fromDate, throughDate);
        const building =
          buildingCode &&
          (await this.catalog.listBuildings()).find(({ code }) => code === buildingCode.toUpperCase());
        if (buildingCode && !building) return { error: 'BUILDING_NOT_FOUND' };
        const items = await this.events.calendar(
          { from, to, mine, buildingId: building ? building.id : undefined },
          user,
          true,
        );
        return {
          fromDate,
          throughDate: throughDate ?? fromDate,
          mine: !!mine,
          items: items.slice(0, 30),
          truncated: items.length > 30,
        };
      }
      case 'get_event_overview': {
        const { eventId } = input(call.name, call.args);
        const event = await this.events.get(eventId, user).catch((error: unknown) => {
          if (error instanceof NotFoundException) return undefined;
          throw error;
        });
        if (!event) return { error: 'EVENT_NOT_FOUND' };
        const publicEvent =
          event.visibility === 'PUBLIC' && ['PUBLISHED', 'COMPLETED'].includes(event.status);
        if (!publicEvent && event.organizerId !== user.id) return { error: 'EVENT_NOT_FOUND' };
        return {
          eventId,
          title: publicEvent ? event.title : 'Vlastní neveřejná akce',
          status: event.status,
          expectedAttendees: event.expectedAttendees,
          registrationOpen: event.registrationOpen,
          ...(publicEvent && event.organizerId === user.id ? { registeredCount: event.registeredCount } : {}),
          reservations: event.reservations
            .slice(0, 8)
            .map(({ roomId, startsAt, endsAt, status }) => ({ roomId, startsAt, endsAt, status })),
        };
      }
      case 'list_my_events': {
        const { title } = input(call.name, call.args);
        const rows = await this.prisma.event.findMany({
          where: {
            organizerId: user.id,
            status: { in: ['DRAFT', 'PUBLISHED'] },
            ...(title ? { title: { contains: title, mode: 'insensitive' } } : {}),
          },
          select: {
            id: true,
            title: true,
            status: true,
            visibility: true,
            expectedAttendees: true,
            reservations: {
              where: { status: { in: ['PENDING', 'CONFIRMED'] } },
              take: 1,
              select: { status: true, startsAt: true, endsAt: true },
            },
          },
          orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
          take: 16,
        });
        return {
          items: rows
            .slice(0, 15)
            .map(({ id, title, status, visibility, expectedAttendees, reservations }) => ({
              eventId: id,
              title: visibility === 'PUBLIC' && status === 'PUBLISHED' ? title : 'Vlastní neveřejná akce',
              status,
              expectedAttendees,
              reservation: reservations[0] ?? null,
            })),
          truncated: rows.length > 15,
        };
      }
      case 'inspect_room': {
        const args = input(call.name, call.args);
        if (!!args.from !== !!args.to) throw new AssistantError('TIME_NEEDS_CLARIFICATION');
        const parsed = args.from && args.to ? time(args.date, args.from, args.to) : null;
        const day = parsed ? { from: parsed.startsAt, to: parsed.endsAt } : days(args.date);
        const code = roomCode(args.room);
        const rooms = (
          await this.catalog.listRooms({ buildingCode: args.buildingCode?.toUpperCase() })
        ).filter((room) => {
          const label = roomCode(room.code);
          return label === code || roomCode(room.buildingCode + room.code) === code;
        });
        if (rooms.length !== 1)
          return {
            error: rooms.length ? 'AMBIGUOUS_ROOM' : 'ROOM_NOT_FOUND',
            matches: rooms.slice(0, 10).map(({ buildingCode, code }) => ({ buildingCode, code })),
          };
        const room = rooms[0];
        const occupancy = await this.catalog.getOccupancy(room.id, { from: day.from, to: day.to });
        const busy = occupancy.items.map(({ kind, startsAt, endsAt }) => ({ kind, startsAt, endsAt }));
        const slots = occupancy.coverage.verified
          ? freeGaps(
              { start: new Date(day.from), end: new Date(day.to) },
              busy.map(({ startsAt, endsAt }) => ({ start: new Date(startsAt), end: new Date(endsAt) })),
            )
          : [];
        return {
          room: {
            id: room.id,
            code: room.code,
            buildingCode: room.buildingCode,
            capacity: room.capacity,
            requiresApproval: room.requiresApproval,
          },
          from: day.from,
          to: day.to,
          coverage: occupancy.coverage,
          busy: busy.slice(0, 32),
          free: slots
            .slice(0, 16)
            .map(({ start, end }) => ({ startsAt: start.toISOString(), endsAt: end.toISOString() })),
          truncated: busy.length > 32 || slots.length > 16,
        };
      }
      case 'search_room_options':
        return this.options(input(call.name, call.args), signal);
      default:
        throw new AssistantError('TOOL_NOT_ALLOWED');
    }
  }

  async groupCalendar(call: ToolCall, user: AuthUser) {
    const { fromDate, throughDate, groupName } = input('list_group_calendar', call.args);
    const { from, to } = days(fromDate, throughDate);
    const group = await this.findGroup(user, groupName);
    if (!group) return null;
    const items = await this.events.calendar({ from, to }, user, true, group.id);
    return { items: items.slice(0, 30), truncated: items.length > 30 };
  }

  private findGroup(user: AuthUser, name: string) {
    return this.prisma.eventGroup.findFirst({
      where: {
        name: { equals: name, mode: 'insensitive' },
        ...(user.role === 'ADMIN' ? {} : { members: { some: { userId: user.id } } }),
      },
      select: { id: true },
    });
  }

  async propose(call: ToolCall, user: AuthUser) {
    if (call.name === 'propose_event_draft') {
      const { groupName, ...body } = input(call.name, call.args);
      const group = groupName && (await this.findGroup(user, groupName));
      if (groupName && !group) return { error: 'EVENT_GROUP_NOT_AVAILABLE' as const };
      return {
        action: await this.drafts.propose(
          user,
          CreateEventSchema.parse({
            ...body,
            registrationOpen: false,
            ...(group ? { visibility: 'INTERNAL', audienceGroupId: group.id } : {}),
          }),
        ),
      };
    }
    const args = input('propose_reservation', call.args);
    let target: AiReservationTarget;
    if (args.eventId && args.groupName) return { error: 'EXISTING_EVENT_AUDIENCE_UNCHANGED' as const };
    if (args.eventId && !args.title && !args.expectedAttendees) {
      target = { type: 'existing', eventId: args.eventId };
    } else if (!args.eventId && args.title && args.expectedAttendees) {
      const group = args.groupName && (await this.findGroup(user, args.groupName));
      if (args.groupName && !group) return { error: 'EVENT_GROUP_NOT_AVAILABLE' as const };
      target = {
        type: 'new',
        event: CreateEventSchema.parse({
          title: args.title,
          expectedAttendees: args.expectedAttendees,
          ...(group ? { visibility: 'INTERNAL', audienceGroupId: group.id } : {}),
        }),
      };
    } else {
      return { error: 'EVENT_DETAILS_REQUIRED' as const };
    }
    const slot = RoomSelectionSchema.safeParse({ ...args, expectedAttendees: args.expectedAttendees ?? 1 });
    if (!slot.success) throw new AssistantError('TIME_NEEDS_CLARIFICATION');
    return this.drafts.proposeReservation(user, target, {
      roomId: slot.data.roomId,
      startsAt: slot.data.startsAt,
      endsAt: slot.data.endsAt,
    });
  }

  private async options(args: z.infer<typeof schemas.search_room_options>, signal: AbortSignal) {
    const length = days(args.fromDate, args.throughDate, 14).length;
    const windows = Array.from({ length }, (_, i) => {
      const date = addCalendarDays(args.fromDate, i);
      const { startsAt, endsAt } = time(date, args.from, args.to);
      const parsed = AvailabilitySearchSchema.safeParse({
        minCapacity: args.minCapacity,
        windowStart: startsAt,
        windowEnd: endsAt,
        durationMinutes: args.durationMinutes,
        buildingCodes: args.buildingCodes?.map((code) => code.toUpperCase()),
        features: args.features,
        roomType: args.roomType,
        limit: 6,
      });
      if (!parsed.success) throw new AssistantError('TOOL_INVALID_ARGUMENTS');
      return { date, query: parsed.data };
    });
    let missingCoverage = 0;
    let matching = 0;
    const options = [];
    for (let i = 0; i < windows.length; i += 4) {
      signal.throwIfAborted();
      const batch = windows.slice(i, i + 4);
      const results = await Promise.all(batch.map(({ query }) => this.availability.search(query)));
      for (const [j, result] of results.entries()) {
        missingCoverage += result.summary.unverifiedRooms;
        matching += result.summary.matchingRooms;
        for (const { room, freeSlots, coverage } of result.items) {
          options.push({
            date: batch[j].date,
            roomId: room.id,
            roomCode: room.code,
            buildingCode: room.buildingCode,
            capacity: room.capacity,
            requiresApproval: room.requiresApproval,
            source: coverage.source,
            free: freeSlots.slice(0, 2),
          });
        }
      }
    }
    return {
      criteria: args,
      checkedDays: windows.length,
      unverifiedRoomDays: missingCoverage,
      matchingRoomDays: matching,
      options: options.slice(0, 12),
      truncated: options.length > 12,
    };
  }
}
