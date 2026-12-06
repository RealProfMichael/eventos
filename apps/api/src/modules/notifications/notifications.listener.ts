import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { DomainEvents, type DomainEvent } from '@eventos/shared';
import { NotificationEmailWorker } from './notification-email.worker';
import { PrismaService } from '../../common/prisma/prisma.service';
import { persistDomainNotifications } from './notification-writer';

/**
 * Wake-up only, after commit. Durable notifications already exist in the source transaction.
 * STAG uses its existing durable eventPending dispatcher with idempotent notification writes.
 * No listener serializes a private payload into a message.
 */
@Injectable()
export class NotificationsListener {
  constructor(
    private readonly email: NotificationEmailWorker,
    private readonly prisma: PrismaService,
  ) {}

  @OnEvent(DomainEvents.ReservationCreated)
  onReservationCreated() {
    return this.email.drain();
  }
  @OnEvent(DomainEvents.ReservationCancelled)
  onReservationCancelled() {
    return this.email.drain();
  }
  @OnEvent(DomainEvents.ReservationChanged)
  onReservationChanged() {
    return this.email.drain();
  }
  @OnEvent(DomainEvents.ReservationApproved)
  onReservationApproved() {
    return this.email.drain();
  }
  @OnEvent(DomainEvents.ReservationRejected)
  onReservationRejected() {
    return this.email.drain();
  }
  @OnEvent(DomainEvents.EventUpdated)
  onEventUpdated() {
    return this.email.drain();
  }
  @OnEvent(DomainEvents.EventCancelled)
  onEventCancelled() {
    return this.email.drain();
  }
  @OnEvent(DomainEvents.RegistrationCreated)
  onRegistrationCreated() {
    return this.email.drain();
  }
  @OnEvent(DomainEvents.RegistrationCancelled)
  onRegistrationCancelled() {
    return this.email.drain();
  }
  @OnEvent(DomainEvents.RoomBlocked)
  onRoomBlocked() {
    return this.email.drain();
  }

  @OnEvent(DomainEvents.StagSyncFinished, { suppressErrors: false })
  async onStagSyncFinished(message: DomainEvent<'stag.sync.finished'>) {
    // STAG already has a durable syncRun.eventPending outbox. Reject storage failures to retain it.
    await this.prisma.$transaction((tx) => persistDomainNotifications(tx, message));
    void this.email.drain();
  }
}
