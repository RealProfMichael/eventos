import { Injectable } from '@nestjs/common';

/**
 * Akce (eventy).
 * TODO(WP-B-12): CRUD, stavy DRAFT → PUBLISHED → CANCELLED/COMPLETED, emit DomainEvents.EventUpdated/EventCancelled
 * TODO(WP-B-15): kalendářový feed GET /calendar
 */
@Injectable()
export class EventsService {}
