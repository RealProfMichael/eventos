import { Controller, Get, Injectable, Logger, Module, Param, Post } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { DomainEvents } from '@eventos/shared';
import { notImplemented } from '../../common/zod';

/**
 * Notifikace – NEZÁVISLÝ modul: jen poslouchá doménové události, nikdo ho přímo nevolá.
 * TODO(WP-B-23): uložit Notification pro dotčené uživatele + poslat e-mail přes SMTP do Mailpitu (nodemailer)
 */
@Injectable()
export class NotificationsListener {
  private readonly logger = new Logger(NotificationsListener.name);

  // Ukázka vzoru – ostatní události doplní WP-B-23.
  @OnEvent(DomainEvents.ReservationCreated)
  onReservationCreated(payload: unknown) {
    this.logger.debug(`[TODO WP-B-23] notifikace pro ${DomainEvents.ReservationCreated}: ${JSON.stringify(payload)}`);
  }
}

@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notifications')
class NotificationsController {
  @Get()
  list() {
    return notImplemented('WP-B-23');
  }

  @Post(':id/read')
  markRead(@Param('id') _id: string) {
    return notImplemented('WP-B-23');
  }

  @Post('read-all')
  markAllRead() {
    return notImplemented('WP-B-23');
  }
}

@Module({
  controllers: [NotificationsController],
  providers: [NotificationsListener],
})
export class NotificationsModule {}
