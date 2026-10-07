import type { OpenAPIObject, SchemaObject } from '@nestjs/swagger';
import { ApiContracts } from '@eventos/shared';
import { zodToJsonSchema } from 'zod-to-json-schema';
import type { ZodTypeAny } from 'zod';

// Avoid expanding the converter's recursive generic across the entire contract union.
const toOpenApi = zodToJsonSchema as unknown as (
  value: ZodTypeAny,
  options: { target: 'openApi3'; $refStrategy: 'none' },
) => unknown;

/** Swagger is populated from the same Zod contracts used for runtime validation. */
export function applyContracts(document: OpenAPIObject): OpenAPIObject {
  for (const contract of ApiContracts) {
    const operation =
      document.paths[`/api${contract.path}`]?.[contract.method] ??
      document.paths[contract.path]?.[contract.method];
    if (!operation) throw new Error(`Chybí endpoint kontraktu: ${contract.method} ${contract.path}`);
    const schema = (value: ZodTypeAny) =>
      toOpenApi(value, { target: 'openApi3', $refStrategy: 'none' }) as SchemaObject;
    if (contract.request)
      operation.requestBody = {
        required: true,
        content: { 'application/json': { schema: schema(contract.request) } },
      };
    const code = String(contract.status ?? (contract.method === 'post' ? 201 : 200));
    operation.responses[code] = {
      description: 'Úspěch',
      content: {
        [contract.streaming ? 'text/event-stream' : 'application/json']: {
          schema: schema(contract.response),
        },
      },
    };
    if (contract.query) {
      const query = schema(contract.query);
      operation.parameters = [
        ...(operation.parameters ?? []).filter((p) => !('in' in p) || p.in !== 'query'),
        ...Object.entries(query.properties ?? {}).map(([name, field]) => ({
          name,
          in: 'query' as const,
          required: query.required?.includes(name) ?? false,
          schema: field,
        })),
      ];
    }
    if (contract.workPackage)
      operation.description = `Plánované rozhraní; implementace WP-${contract.workPackage}. Do dokončení vrací 501.`;
  }
  return document;
}
