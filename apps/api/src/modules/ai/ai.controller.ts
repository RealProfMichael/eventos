import { Body, Controller, Param, Post, Req, Res, HttpCode, UnauthorizedException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ZodValidationPipe } from '../../common/zod';
import {
  AiChatRequestSchema,
  CreateAiActionSchema,
  type AiChatRequest,
  type CreateAiAction,
} from '@eventos/shared';
import { CurrentUser, type AuthUser } from '../../common/auth/decorators';
import { AiService } from './ai.service';
import { createAiStreamWriter, aiErrorMessage } from './ai-stream';
import { AiDraftActions } from './ai-draft-actions';

@ApiTags('ai')
@ApiBearerAuth()
@Controller('ai')
export class AiController {
  constructor(
    private readonly ai: AiService,
    private readonly drafts: AiDraftActions,
  ) {}

  @Post('chat')
  @HttpCode(200)
  async chat(
    @Body(new ZodValidationPipe(AiChatRequestSchema)) body: AiChatRequest,
    @CurrentUser() user: AuthUser,
    @Req() request: Request,
    @Res() response: Response,
  ) {
    const token = /^Bearer (\S+)$/.exec(request.headers.authorization ?? '')?.[1];
    if (!token) throw new UnauthorizedException('Chybí přihlašovací token.');
    const handle = this.ai.prepare(user.id, body);
    const controller = new AbortController();
    const cancel = () => {
      if (!response.writableEnded) controller.abort();
    };
    response.once('close', cancel);
    const emit = createAiStreamWriter(response, controller.signal);
    try {
      response.status(200).set({
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'X-Accel-Buffering': 'no',
      });
      response.flushHeaders();
      try {
        await this.ai.chat(handle, user, token, body, controller.signal, emit);
      } catch (error) {
        if (!controller.signal.aborted) await emit({ type: 'error', message: aiErrorMessage(error) });
      }
      if (!controller.signal.aborted) await emit({ type: 'done', conversationId: handle.conversationId });
    } catch {
      // A transport may close between the signal check and write/drain. Never send JSON over an open SSE response.
      controller.abort();
    } finally {
      handle.release();
      response.removeListener('close', cancel);
      response.end();
    }
  }

  @Post('actions')
  propose(
    @Body(new ZodValidationPipe(CreateAiActionSchema)) body: CreateAiAction,
    @CurrentUser() user: AuthUser,
  ) {
    return this.drafts.proposeOperation(user, body);
  }

  @Post('actions/:id/confirm')
  @HttpCode(200)
  confirm(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.drafts.resolve(id, user, 'confirm');
  }

  @Post('actions/:id/cancel')
  @HttpCode(200)
  cancel(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.drafts.resolve(id, user, 'cancel');
  }
}
