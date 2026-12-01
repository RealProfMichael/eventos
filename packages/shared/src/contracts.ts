import { z } from 'zod';
import { EventQuerySchema, ReservationQuerySchema, RoomBlockSchema } from './schemas/events';
import { ApiErrorSchema, paginated } from './schemas/common';
import {
  ChangePasswordSchema,
  LoginRequestSchema,
  LoginResponseSchema,
  RegisterRequestSchema,
  UpdateUserRoleSchema,
  UserSchema,
} from './schemas/auth';
import {
  BuildingSchema,
  RoomSchema,
  RoomQuerySchema,
  OccupancyQuerySchema,
  OccupancyResponseSchema,
} from './schemas/catalog';
import {
  AvailabilitySearchSchema,
  AvailabilityResponseSchema,
  ConflictCheckSchema,
  ConflictCheckResultSchema,
} from './schemas/availability';
import {
  EventSchema,
  ReservationSchema,
  RegistrationSchema,
  CalendarItemSchema,
  CalendarQuerySchema,
  CreateEventSchema,
  UpdateEventSchema,
  CreateReservationSchema,
  ChangeReservationSchema,
  DecideReservationSchema,
  CreateRoomBlockSchema,
} from './schemas/events';
import { NotificationSchema, AuditLogSchema, AuditQuerySchema } from './schemas/system';
import {
  StagSyncRequestSchema,
  StagSyncAcceptedSchema,
  StagSyncRunsQuerySchema,
  StagSyncRunSchema,
} from './schemas/stag';
import {
  AiActionSchema,
  AiChatRequestSchema,
  AiStreamEventSchema,
  NotifyAttendeesSchema,
} from './schemas/ai';

export const EventDetailSchema = EventSchema.extend({
  reservations: z.array(ReservationSchema),
  registeredCount: z.number().int().nonnegative(),
  waitlistedCount: z.number().int().nonnegative(),
  myRegistration: RegistrationSchema.nullable(),
});
export type EventDetail = z.infer<typeof EventDetailSchema>;
export const ReservationAlternativeSchema = z.object({
  room: RoomSchema,
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  reasons: z.array(z.string()),
});
export type ReservationAlternative = z.infer<typeof ReservationAlternativeSchema>;
/**
 * Tělo `details` u 409 z PATCH /reservations/{id}, když cílový termín koliduje (UC5, krok 6a):
 * důvody kolize a nově ověřené alternativy. Původní rezervace zůstává beze změny.
 */
export const ReservationChangeConflictSchema = ConflictCheckResultSchema.extend({
  alternatives: z.array(ReservationAlternativeSchema),
});
export type ReservationChangeConflict = z.infer<typeof ReservationChangeConflictSchema>;
export const DashboardSchema = z.object({
  events: z.array(EventSchema),
  reservations: z.array(ReservationSchema),
  registrations: z.array(RegistrationSchema),
  unreadNotifications: z.number().int().nonnegative(),
});
export type Dashboard = z.infer<typeof DashboardSchema>;

interface Contract {
  method: 'get' | 'post' | 'patch' | 'delete';
  path: string;
  request?: z.ZodTypeAny;
  query?: z.ZodTypeAny;
  response: z.ZodTypeAny;
  status?: number;
  streaming?: boolean;
  workPackage?: string;
}
/** Stable REST contracts for frontend, API, mocks, MCP and Swagger. Paths omit /api. */
export const ApiContracts: readonly Contract[] = [
  { method: 'post', path: '/auth/login', request: LoginRequestSchema, response: LoginResponseSchema },
  {
    method: 'post',
    path: '/auth/register',
    request: RegisterRequestSchema,
    response: LoginResponseSchema,
  },
  { method: 'get', path: '/auth/me', response: UserSchema },
  {
    method: 'post',
    path: '/auth/password',
    status: 200,
    request: ChangePasswordSchema,
    response: UserSchema,
  },
  { method: 'get', path: '/buildings', response: z.array(BuildingSchema) },
  { method: 'get', path: '/rooms', query: RoomQuerySchema, response: z.array(RoomSchema) },
  { method: 'get', path: '/rooms/{id}', response: RoomSchema },
  {
    method: 'get',
    path: '/rooms/{id}/occupancy',
    query: OccupancyQuerySchema,
    response: OccupancyResponseSchema,
  },
  {
    method: 'post',
    path: '/availability/search',
    status: 200,
    request: AvailabilitySearchSchema,
    response: AvailabilityResponseSchema,
  },
  {
    method: 'post',
    path: '/availability/check',
    status: 200,
    request: ConflictCheckSchema,
    response: ConflictCheckResultSchema,
  },
  {
    method: 'get',
    path: '/events',
    query: EventQuerySchema,
    response: paginated(EventSchema),
  },
  { method: 'get', path: '/events/{id}', response: EventDetailSchema },
  { method: 'post', path: '/events', request: CreateEventSchema, response: EventSchema },
  {
    method: 'patch',
    path: '/events/{id}',
    request: UpdateEventSchema,
    response: EventSchema,
  },
  ...['publish', 'cancel'].map((action) => ({
    method: 'post' as const,
    path: `/events/{id}/${action}`,
    response: EventSchema,
  })),
  {
    method: 'get',
    path: '/reservations',
    query: ReservationQuerySchema,
    response: z.array(ReservationSchema),
    status: 200,
  },
  {
    method: 'post',
    path: '/reservations',
    request: CreateReservationSchema,
    response: ReservationSchema,
    status: 201,
  },
  {
    method: 'patch',
    path: '/reservations/{id}',
    request: ChangeReservationSchema,
    response: ReservationSchema,
  },
  { method: 'post', path: '/reservations/{id}/cancel', response: ReservationSchema, status: 201 },
  ...['approve', 'reject'].map((action) => ({
    method: 'post' as const,
    path: `/reservations/{id}/${action}`,
    request: DecideReservationSchema,
    response: ReservationSchema,
    workPackage: 'B-20',
  })),
  {
    method: 'get',
    path: '/reservations/{id}/alternatives',
    response: z.array(ReservationAlternativeSchema),
  },
  {
    method: 'post',
    path: '/room-blocks',
    request: CreateRoomBlockSchema,
    response: z.object({ id: z.string(), affectedReservationIds: z.array(z.string()) }),
    workPackage: 'B-22',
  },
  { method: 'get', path: '/room-blocks', response: z.array(RoomBlockSchema), workPackage: 'B-22' },
  {
    method: 'delete',
    path: '/room-blocks/{id}',
    status: 200,
    response: z.object({ deleted: z.literal(true) }),
    workPackage: 'B-22',
  },
  {
    method: 'get',
    path: '/events/{eventId}/registrations',
    response: z.array(RegistrationSchema),
  },
  {
    method: 'post',
    path: '/events/{eventId}/registrations',
    response: RegistrationSchema,
  },
  {
    method: 'delete',
    path: '/events/{eventId}/registrations/me',
    response: RegistrationSchema,
    status: 200,
  },
  {
    method: 'get',
    path: '/calendar',
    query: CalendarQuerySchema,
    response: z.array(CalendarItemSchema),
    workPackage: 'B-15',
  },
  { method: 'get', path: '/notifications', response: z.array(NotificationSchema), workPackage: 'B-23' },
  { method: 'post', path: '/notifications/{id}/read', response: NotificationSchema, workPackage: 'B-23' },
  {
    method: 'post',
    path: '/notifications/read-all',
    response: z.object({ updatedCount: z.number().int() }),
    workPackage: 'B-23',
  },
  { method: 'get', path: '/users', response: z.array(UserSchema), workPackage: 'B-25' },
  {
    method: 'patch',
    path: '/users/{id}',
    request: UpdateUserRoleSchema,
    response: UserSchema,
    workPackage: 'B-25',
  },
  {
    method: 'post',
    path: '/admin/stag/sync',
    request: StagSyncRequestSchema,
    response: StagSyncAcceptedSchema,
    status: 202,
  },
  {
    method: 'get',
    path: '/admin/stag/runs',
    query: StagSyncRunsQuerySchema,
    response: z.array(StagSyncRunSchema),
  },
  {
    method: 'get',
    path: '/audit',
    query: AuditQuerySchema,
    response: z.array(AuditLogSchema),
    workPackage: 'B-24',
  },
  {
    method: 'post',
    path: '/ai/chat',
    request: AiChatRequestSchema,
    response: AiStreamEventSchema,
    streaming: true,
    status: 200,
  },
  { method: 'post', path: '/ai/actions/{id}/confirm', response: AiActionSchema, workPackage: 'A-21' },
  { method: 'post', path: '/ai/actions/{id}/cancel', response: AiActionSchema, workPackage: 'A-21' },
  {
    method: 'post',
    path: '/events/{id}/notify',
    request: NotifyAttendeesSchema.omit({ eventId: true }),
    response: z.object({ recipientCount: z.number().int() }),
    workPackage: 'B-23',
  },
  { method: 'get', path: '/me/dashboard', response: DashboardSchema },
];
export { ApiErrorSchema };
