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
  TimeRangeSchema,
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
};

function publicOccupancy(item: { kind: 'SCHEDULE' | 'RESERVATION' | 'BLOCK'; title: string }, index: number) {
  return {
    ...item,
    refId: `occupancy-${index}`,
    title: { SCHEDULE: 'Rozvrh STAG', RESERVATION: 'Rezervováno', BLOCK: 'Provozní blokace' }[item.kind],
  };
}

// Calendar titles and free-text notes can contain internal user content. Model tools need time and kind.
function publicRoom<T extends { note: string | null; department: string | null }>(room: T): T {
  return { ...room, note: null, department: null };
}

function modelToolResult(name: string, value: unknown) {
  if (name === 'get_room_detail') return publicRoom(RoomSchema.parse(value));
  if (name === 'get_room_schedule') {
    const data = OccupancyResponseSchema.parse(value);
    return { ...data, items: data.items.map(publicOccupancy) };
  }
  if (name === 'find_available_rooms') {
    const data = AvailabilityResponseSchema.parse(value);
    return {
      ...data,
      items: data.items.map((item) => ({
        ...item,
        room: publicRoom(item.room),
        occupancy: item.occupancy.map(publicOccupancy),
      })),
    };
  }
  if (name === 'check_conflicts') {
    const data = ConflictCheckResultSchema.parse(value);
    return { ...data, conflicts: data.conflicts.map((item) => ({ ...item, refId: undefined })) };
  }
  return value;
}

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
              inputSchema:
                tool.name === 'check_conflicts'
                  ? {
                      ...tool.inputSchema,
                      properties: Object.fromEntries(
                        Object.entries(tool.inputSchema.properties ?? {}).filter(
                          ([name]) => name !== 'ignoreReservationId',
                        ),
                      ),
                    }
                  : tool.inputSchema,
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
        if (call.name === 'check_conflicts' && Object.hasOwn(call.args, 'ignoreReservationId'))
          throw new AssistantError('TOOL_INVALID_ARGUMENTS');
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
          return modelToolResult(call.name, schema.parse(JSON.parse(content.text)));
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
