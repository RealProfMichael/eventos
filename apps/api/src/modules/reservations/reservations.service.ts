import { Injectable } from '@nestjs/common';

/**
 * Rezervace místností a blokace (výpadky).
 * Pravidlo: rezervace bez konfliktu se potvrdí automaticky, místnost s requiresApproval jde do PENDING
 * a schvaluje ji SPACE_MANAGER.
 *
 * TODO(WP-B-13): create/cancel s kontrolou konfliktů (AvailabilityService), emit ReservationCreated/Cancelled
 * TODO(WP-B-20): approve/reject, emit ReservationApproved/Rejected
 * TODO(WP-B-21): změna (PATCH) + alternatives, emit ReservationChanged
 * TODO(WP-B-22): room blocks, detekce zasažených rezervací, emit RoomBlocked
 */
@Injectable()
export class ReservationsService {}
