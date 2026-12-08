import { z } from 'zod';
import { isoDateTime } from './common';
import { RoomSelectionSchema } from './availability';
import { CreateEventSchema, CreateReservationSchema, ChangeReservationSchema } from './events';

export const NotifyAttendeesSchema = z.object({
  eventId: z.string().min(1),
  message: z.string().min(1).max(2000),
});
export const NotifyAttendeesResponseSchema = z.object({ recipientCount: z.number().int().nonnegative() });
export const AiReservationTargetSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('existing'), eventId: z.string().min(1) }),
  z.object({ type: z.literal('new'), event: CreateEventSchema }),
]);
export type AiReservationTarget = z.infer<typeof AiReservationTargetSchema>;
export const AiReservationProposalSchema = z.object({
  kind: z.literal('PLAN_RESERVATION'),
  target: AiReservationTargetSchema,
  slot: RoomSelectionSchema,
  roomLabel: z.string(),
  requiresApproval: z.boolean(),
  eventLabel: z.string(),
});
export type AiReservationProposal = z.infer<typeof AiReservationProposalSchema>;
const createEventOperation = z.object({ kind: z.literal('CREATE_EVENT'), input: CreateEventSchema }).strict();
const createReservationOperation = z
  .object({ kind: z.literal('CREATE_RESERVATION'), input: CreateReservationSchema })
  .strict();
/** These operations have a transactional executor in AiDraftActions (requires the feature flag). */
export const AiConfirmableOperationSchema = z.discriminatedUnion('kind', [
  createEventOperation,
  createReservationOperation,
  AiReservationProposalSchema,
]);
export type AiConfirmableOperation = z.infer<typeof AiConfirmableOperationSchema>;
/** Persistable intent only. Confirm must reject these without any domain write. */
export const AiProposalOnlyOperationSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('CANCEL_RESERVATION'), reservationId: z.string().min(1) }).strict(),
  z.object({ kind: z.literal('REGISTER_FOR_EVENT'), eventId: z.string().min(1) }).strict(),
]);
/** Public REST/MCP proposals cannot forge PLAN_RESERVATION with unverified labels/availability. */
export const AiProposalOperationSchema = z.discriminatedUnion('kind', [
  createEventOperation,
  createReservationOperation,
  ...AiProposalOnlyOperationSchema.options,
]);
export const CreateAiActionSchema = z.object({ operation: AiProposalOperationSchema }).strict();
export type CreateAiAction = z.infer<typeof CreateAiActionSchema>;
export const AiOperationSchema = z.discriminatedUnion('kind', [
  ...AiConfirmableOperationSchema.options,
  ...AiProposalOnlyOperationSchema.options,
  z.object({
    kind: z.literal('CHANGE_RESERVATION'),
    reservationId: z.string().min(1),
    input: ChangeReservationSchema,
  }),
  z.object({ kind: z.literal('NOTIFY_ATTENDEES'), input: NotifyAttendeesSchema }),
]);
export type AiOperation = z.infer<typeof AiOperationSchema>;
export const AiActionSchema = z.object({
  id: z.string(),
  status: z.enum(['PROPOSED', 'EXECUTED', 'CANCELLED', 'EXPIRED', 'FAILED']),
  operation: AiOperationSchema,
  expiresAt: isoDateTime,
  result: z.unknown().optional(),
});
export type AiAction = z.infer<typeof AiActionSchema>;
export const AiChatRequestSchema = z.object({
  message: z.string().trim().min(1).max(4000),
  conversationId: z.string().uuid().optional(),
});
export type AiChatRequest = z.infer<typeof AiChatRequestSchema>;
/** Each SSE data line is JSON matching one of these variants. Done terminates the response. */
export const AiStreamEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), delta: z.string() }),
  z.object({ type: z.literal('action'), action: AiActionSchema }),
  z.object({ type: z.literal('tool'), name: z.string(), result: z.unknown() }),
  z.object({ type: z.literal('error'), message: z.string() }),
  z.object({ type: z.literal('done'), conversationId: z.string() }),
]);
export type AiStreamEvent = z.infer<typeof AiStreamEventSchema>;
