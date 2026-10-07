import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { DomainEvents, type DomainEvent } from '@eventos/shared';

/**
 * Notifikace – NEZÁVISLÝ modul: jen poslouchá doménové události, nikdo ho přímo nevolá.
 * TODO(WP-B-23): uložit Notification pro dotčené uživatele + poslat e-mail přes SMTP do Mailpitu (nodemailer)
 */
@Injectable()
export class NotificationsListener {
  private readonly logger = new Logger(NotificationsListener.name);

  // Ukázka vzoru – ostatní události doplní WP-B-23.
  @OnEvent(DomainEvents.ReservationCreated)
  onReservationCreated(payload: DomainEvent<'reservation.created'>) {
    this.logger.debug(
      `[TODO WP-B-23] notifikace pro ${DomainEvents.ReservationCreated}: ${JSON.stringify(payload)}`,
    );
  }
}
