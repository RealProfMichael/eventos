import { czechValidation } from '@eventos/shared';
import { BadRequestException, NotImplementedException, PipeTransform } from '@nestjs/common';
import type { ZodTypeAny, z } from 'zod';

/**
 * Validace vstupu pomocí Zod schématu ze @eventos/shared.
 * Použití: `@Body(new ZodValidationPipe(CreateEventSchema)) body: CreateEvent`
 */
export class ZodValidationPipe<T extends ZodTypeAny> implements PipeTransform<unknown, z.infer<T>> {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.infer<T> {
    const result = this.schema.safeParse(value, { errorMap: czechValidation });
    if (!result.success) {
      throw new BadRequestException({
        statusCode: 400,
        message: 'Neplatný vstup',
        details: result.error.flatten(),
      });
    }
    return result.data;
  }
}

/** Placeholder pro endpointy, které ještě čekají na implementaci daného pracovního balíčku. */
export function notImplemented(workPackage: string): never {
  throw new NotImplementedException(
    `Zatím neimplementováno – viz pracovní balíček ${workPackage} v docs/ROADMAP.md`,
  );
}
