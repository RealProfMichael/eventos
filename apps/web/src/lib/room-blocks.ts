import { CreateRoomBlockSchema, RoomBlockSchema, type CreateRoomBlock } from '@eventos/shared';
import { z } from 'zod';
import { api } from './api';

const CreateRoomBlockResponseSchema = z.object({
  id: z.string(),
  affectedReservationIds: z.array(z.string()),
});

export const roomBlocksApi = {
  list: async () => RoomBlockSchema.array().parse(await api.get<unknown>('/room-blocks')),
  create: async (body: CreateRoomBlock) =>
    CreateRoomBlockResponseSchema.parse(
      await api.post<unknown>('/room-blocks', CreateRoomBlockSchema.parse(body)),
    ),
  remove: async (id: string) =>
    z
      .object({ deleted: z.literal(true) })
      .parse(await api.delete<unknown>(`/room-blocks/${encodeURIComponent(id)}`)),
};
