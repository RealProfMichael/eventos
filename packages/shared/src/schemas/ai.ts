import { z } from 'zod';
import { isoDateTime } from './common';
import { CreateEventSchema, CreateReservationSchema, ChangeReservationSchema } from './events';

export const NotifyAttendeesSchema = z.object({
  eventId: z.string().min(1),
  message: z.string().min(1).max(2000),
});
/** Operations which A-20 may propose, never execute. */
export const AiProposalOperationSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('CREATE_EVENT'), input: CreateEventSchema }).strict(),
  z.object({ kind: z.literal('CREATE_RESERVATION'), input: CreateReservationSchema }).strict(),
  z.object({ kind: z.literal('CANCEL_RESERVATION'), reservationId: z.string().min(1) }).strict(),
  z.object({ kind: z.literal('REGISTER_FOR_EVENT'), eventId: z.string().min(1) }).strict(),
]);
export const AiOperationSchema = z.discriminatedUnion('kind', [
  ...AiProposalOperationSchema.options,
  z.object({
    kind: z.literal('CHANGE_RESERVATION'),
    reservationId: z.string().min(1),
    input: ChangeReservationSchema,
  }),
  z.object({ kind: z.literal('NOTIFY_ATTENDEES'), input: NotifyAttendeesSchema }),
]);
export type AiOperation = z.infer<typeof AiOperationSchema>;
/** Identity, status, result and expiry are assigned by the server, not the client. */
export const CreateAiActionSchema = z.object({ operation: AiProposalOperationSchema }).strict();
export type CreateAiAction = z.infer<typeof CreateAiActionSchema>;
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
