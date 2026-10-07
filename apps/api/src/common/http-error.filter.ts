import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Response } from 'express';

@Catch()
export class HttpErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpErrorFilter.name);
  catch(error: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    const statusCode = error instanceof HttpException ? error.getStatus() : 500;
    const body = error instanceof HttpException ? error.getResponse() : undefined;
    const detail =
      typeof body === 'object' && body
        ? (body as { message?: string | string[]; details?: unknown })
        : undefined;
    if (statusCode >= 500 && statusCode !== 501) this.logger.error(error);
    response.status(statusCode).json({
      statusCode,
      message:
        typeof body === 'string'
          ? body
          : Array.isArray(detail?.message)
            ? detail.message.join('; ')
            : (detail?.message ?? 'Vnitřní chyba serveru'),
      ...(detail?.details ? { details: detail.details } : {}),
    });
  }
}
