import { Controller, Injectable, Module, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { notImplemented } from '../../common/zod';

/**
 * AI asistent v aplikaci.
 * Architektura: FE chat → POST /api/ai/chat (stream) → agent (Vercel AI SDK, provider dle AI_PROVIDER)
 *   → nástroje z našeho MCP serveru (apps/mcp, MCP_URL) → MCP volá REST API s tokenem uživatele.
 * Zápisové nástroje AI jen NAVRHNE, uživatel potvrdí v UI (POST /api/ai/actions/:id/confirm).
 *
 * TODO(WP-A-01): výběr provideru, PoC volání LLM
 * TODO(WP-A-11): agent + MCP klient + streaming endpoint
 * TODO(WP-A-13): systémový prompt (čeština, dnešní datum, převod "ve středu" na datum)
 * TODO(WP-A-21): potvrzování zápisových akcí
 */
@Injectable()
export class AiService {}

@ApiTags('ai')
@ApiBearerAuth()
@Controller('ai')
class AiController {
  @Post('chat')
  chat() {
    return notImplemented('WP-A-11');
  }

  @Post('actions/:id/confirm')
  confirm(@Param('id') _id: string) {
    return notImplemented('WP-A-21');
  }
}

@Module({
  controllers: [AiController],
  providers: [AiService],
})
export class AiModule {}
