import { z } from 'zod';
import { EventQuerySchema, ReservationQuerySchema, RoomBlockSchema } from './schemas/events';
import { ApiErrorSchema, paginated } from './schemas/common';
import {
  ChangePasswordSchema,
  AdminBootstrapStatusSchema,
  BootstrapAdminRequestSchema,
  AdminUserSchema,
  AdminUserSearchSchema,
  AdminUserSearchResultSchema,
  CreateEventGroupSchema,
  EventGroupSchema,
  UpdateEventGroupMembershipSchema,
  AdminCreateUserSchema,
  AdminResetPasswordSchema,
  AdminUpdateUserStatusSchema,
  AdminUpdateUserEmailSchema,
  PasswordResetRequestSchema,
  PasswordResetSchema,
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
  AdminRoomSchema,
  AdminRoomQuerySchema,
  AdminRoomListSchema,
  AdminRoomUpdateSchema,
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
  EventImageSchema,
  EventImagePositionSchema,
  ReservationSchema,
  RegistrationSchema,
  CalendarItemSchema,
  CalendarQuerySchema,
  CreateEventSchema,
  UpdateEventSchema,
  CreateReservationSchema,
  ChangeReservationSchema,
  DecideReservationSchema,
  ReservationApprovalItemSchema,
  CreateRoomBlockSchema,
} from './schemas/events';
import {
  NotificationSchema,
  NotificationsReadAllResponseSchema,
  AuditLogSchema,
  AuditQuerySchema,
} from './schemas/system';
import {
  StagSyncRequestSchema,
  StagSyncAcceptedSchema,
  StagSyncRunsQuerySchema,
  StagSyncRunSchema,
} from './schemas/stag';
import {
  AiActionSchema,
  CreateAiActionSchema,
  AiChatRequestSchema,
  AiStreamEventSchema,
  NotifyAttendeesSchema,
  NotifyAttendeesResponseSchema,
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
export const CreateRoomBlockResultSchema = z.object({
  id: z.string(),
  affectedReservationIds: z.array(z.string()),
});
export const RoomBlockQuerySchema = z.object({ roomId: z.string().min(1).optional() });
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
  {
    method: 'get',
    path: '/auth/bootstrap-status',
    response: AdminBootstrapStatusSchema,
  },
  {
    method: 'post',
    path: '/auth/bootstrap-admin',
    request: BootstrapAdminRequestSchema,
    response: LoginResponseSchema,
    status: 201,
  },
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
  {
    method: 'post',
    path: '/auth/password/forgot',
    status: 202,
    request: PasswordResetRequestSchema,
    response: z.object({ ok: z.literal(true) }),
  },
  {
    method: 'post',
    path: '/auth/password/reset',
    status: 200,
    request: PasswordResetSchema,
    response: z.object({ ok: z.literal(true) }),
  },
  { method: 'get', path: '/buildings', response: z.array(BuildingSchema) },
  { method: 'get', path: '/rooms', query: RoomQuerySchema, response: z.array(RoomSchema) },
  { method: 'get', path: '/rooms/{id}', response: RoomSchema },
  { method: 'get', path: '/admin/rooms', query: AdminRoomQuerySchema, response: AdminRoomListSchema },
  { method: 'patch', path: '/admin/rooms/{id}', request: AdminRoomUpdateSchema, response: AdminRoomSchema },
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
  { method: 'get', path: '/events/{id}/image', response: EventImageSchema },
  { method: 'post', path: '/events/{id}/image', response: EventSchema },
  { method: 'patch', path: '/events/{id}/image', request: EventImagePositionSchema, response: EventSchema },
  { method: 'delete', path: '/events/{id}/image', response: EventSchema },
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
    status: 200,
  },
  { method: 'post', path: '/reservations/{id}/cancel', response: ReservationSchema, status: 201 },
  {
    method: 'get',
    path: '/reservations/approval-queue',
    response: z.array(ReservationApprovalItemSchema),
    status: 200,
  },
  ...['approve', 'reject'].map((action) => ({
    method: 'post' as const,
    path: `/reservations/{id}/${action}`,
    request: DecideReservationSchema,
    response: ReservationSchema,
    status: 201,
  })),
  {
    method: 'get',
    path: '/reservations/{id}/alternatives',
    response: z.array(ReservationAlternativeSchema),
    status: 200,
  },
  {
    method: 'post',
    path: '/room-blocks',
    request: CreateRoomBlockSchema,
    response: CreateRoomBlockResultSchema,
    status: 201,
  },
  {
    method: 'get',
    path: '/room-blocks',
    query: RoomBlockQuerySchema,
    response: z.array(RoomBlockSchema),
    status: 200,
  },
  {
    method: 'delete',
    path: '/room-blocks/{id}',
    status: 200,
    response: z.object({ deleted: z.literal(true) }),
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
  { method: 'get', path: '/notifications', response: z.array(NotificationSchema) },
  { method: 'post', path: '/notifications/{id}/read', response: NotificationSchema },
  {
    method: 'post',
    path: '/notifications/read-all',
    response: NotificationsReadAllResponseSchema,
  },
  { method: 'get', path: '/users', response: z.array(AdminUserSchema), status: 200 },
  {
    method: 'get',
    path: '/users/search',
    query: AdminUserSearchSchema,
    response: AdminUserSearchResultSchema,
  },
  { method: 'get', path: '/event-groups', response: z.array(EventGroupSchema) },
  { method: 'post', path: '/event-groups', request: CreateEventGroupSchema, response: EventGroupSchema },
  {
    method: 'patch',
    path: '/event-groups/{id}',
    request: CreateEventGroupSchema,
    response: EventGroupSchema,
  },
  { method: 'delete', path: '/event-groups/{id}', response: z.object({ removed: z.literal(true) }) },
  {
    method: 'patch',
    path: '/users/{id}/groups',
    request: UpdateEventGroupMembershipSchema,
    response: AdminUserSchema,
  },
  { method: 'post', path: '/users', request: AdminCreateUserSchema, response: AdminUserSchema },
  {
    method: 'patch',
    path: '/users/{id}/email',
    request: AdminUpdateUserEmailSchema,
    response: AdminUserSchema,
  },
  { method: 'delete', path: '/users/{id}', response: z.object({ removed: z.literal(true) }) },
  {
    method: 'patch',
    path: '/users/{id}/status',
    request: AdminUpdateUserStatusSchema,
    response: AdminUserSchema,
  },
  {
    method: 'patch',
    path: '/users/{id}/password',
    request: AdminResetPasswordSchema,
    response: AdminUserSchema,
  },
  {
    method: 'patch',
    path: '/users/{id}',
    request: UpdateUserRoleSchema,
    response: AdminUserSchema,
    status: 200,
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
    status: 200,
  },
  {
    method: 'post',
    path: '/ai/chat',
    request: AiChatRequestSchema,
    response: AiStreamEventSchema,
    streaming: true,
    status: 200,
  },
  { method: 'post', path: '/ai/actions', request: CreateAiActionSchema, response: AiActionSchema },
  { method: 'post', path: '/ai/actions/{id}/confirm', response: AiActionSchema, status: 200 },
  { method: 'post', path: '/ai/actions/{id}/cancel', response: AiActionSchema, status: 200 },
  {
    method: 'post',
    path: '/events/{id}/notify',
    request: NotifyAttendeesSchema.omit({ eventId: true }),
    response: NotifyAttendeesResponseSchema,
  },
  { method: 'get', path: '/me/dashboard', response: DashboardSchema },
];
export { ApiErrorSchema };
