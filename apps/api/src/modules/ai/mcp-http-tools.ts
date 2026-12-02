import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { z } from 'zod';
import {
  AssistantError,
  READ_TOOL_NAMES,
  resolveAiTimeRange,
  type ReadTools,
  type ToolCall,
} from '@eventos/ai-core';
import {
  BuildingSchema,
  RoomSchema,
  OccupancyResponseSchema,
  AvailabilityResponseSchema,
  ConflictCheckResultSchema,
  EventDetailSchema,
  EventSchema,
  ReservationSchema,
  TimeRangeSchema,
  paginated,
} from '@eventos/shared';

const resultSchemas = {
  list_buildings: BuildingSchema.array(),
  search_rooms: z.object({
    count: z.number().int().nonnegative(),
    rooms: z.array(
      z.object({
        id: z.string(),
        code: z.string(),
        building: z.string(),
        capacity: z.number().int(),
        type: z.string(),
        features: z.string().array(),
        requiresApproval: z.boolean(),
      }),
    ),
  }),
  get_room_detail: RoomSchema,
  get_room_schedule: OccupancyResponseSchema,
  find_available_rooms: AvailabilityResponseSchema,
  check_conflicts: ConflictCheckResultSchema,
  list_events: paginated(EventSchema),
  get_event: EventDetailSchema,
  list_my_reservations: ReservationSchema.array(),
};

export async function connectHttpReadTools(url: string, token: string, signal: AbortSignal) {
  if (!token.trim()) throw new AssistantError('MISSING_EVENTOS_TOKEN');
  const client = new Client({ name: 'eventos-backend-agent', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL(url), {
    requestInit: { headers: { Authorization: `Bearer ${token}` }, redirect: 'error' },
  });
  const close = async () => {
    await client.close().catch(() => undefined);
    await transport.close().catch(() => undefined);
  };
  try {
    await client.connect(transport, { signal, timeout: 15_000 });
    const tools: ReadTools = {
      list: async (abort) => {
        const { tools, nextCursor } = await client.listTools({}, { signal: abort, timeout: 15_000 });
        if (nextCursor) throw new AssistantError('MCP_TOOL_LIST_INCOMPLETE');
        return [
          ...tools
            .filter((tool) => Object.hasOwn(resultSchemas, tool.name))
            .map((tool) => ({
              name: tool.name,
              description: tool.description ?? tool.name,
              inputSchema: tool.inputSchema,
            })),
          {
            name: 'resolve_local_time',
            description:
              'Převede UPŘESNĚNÉ jednodenní datum YYYY-MM-DD a časy HH:mm v Europe/Prague do UTC. Nejasné datum nejdřív upřesni otázkou. Neověřuje volno.',
            inputSchema: {
              type: 'object',
              properties: { date: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' } },
              required: ['date', 'from', 'to'],
              additionalProperties: false,
            },
          },
        ];
      },
      call: async (call: ToolCall, abort) => {
        abort.throwIfAborted();
        if (!READ_TOOL_NAMES.has(call.name)) throw new AssistantError('TOOL_NOT_ALLOWED');
        if (call.name === 'resolve_local_time') {
          try {
            return TimeRangeSchema.parse(resolveAiTimeRange(call.args));
          } catch {
            throw new AssistantError('TIME_NEEDS_CLARIFICATION');
          }
        }
        const schema = resultSchemas[call.name as keyof typeof resultSchemas];
        if (!schema) throw new AssistantError('TOOL_NOT_ALLOWED');
        const result = await client.callTool({ name: call.name, arguments: call.args }, undefined, {
          signal: abort,
          timeout: 15_000,
        });
        if (result.isError || !Array.isArray(result.content) || result.content.length !== 1)
          throw new AssistantError('MCP_TOOL_FAILED');
        const content = result.content[0];
        if (content.type !== 'text' || typeof content.text !== 'string')
          throw new AssistantError('MCP_INVALID_RESULT');
        if (Buffer.byteLength(content.text) > 128 * 1024) throw new AssistantError('TOOL_RESULT_TOO_LARGE');
        try {
          return schema.parse(JSON.parse(content.text));
        } catch {
          throw new AssistantError('MCP_INVALID_RESULT');
        }
      },
    };
    return { tools, close };
  } catch {
    await close();
    throw new AssistantError('MCP_CONNECT_FAILED');
  }
}
