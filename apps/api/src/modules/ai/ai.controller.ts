import { Body, Controller, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { notImplemented, ZodValidationPipe } from '../../common/zod';
import { AiChatRequestSchema } from '@eventos/shared';

@ApiTags('ai')
@ApiBearerAuth()
@Controller('ai')
export class AiController {
  @Post('chat')
  chat(@Body(new ZodValidationPipe(AiChatRequestSchema)) _body: unknown) {
    return notImplemented('WP-A-11');
  }

  @Post('actions/:id/confirm')
  confirm(@Param('id') _id: string) {
    return notImplemented('WP-A-21');
  }

  @Post('actions/:id/cancel')
  cancel(@Param('id') _id: string) {
    return notImplemented('WP-A-21');
  }
}
