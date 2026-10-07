import { Injectable } from '@nestjs/common';

/**
 * Přihlášky na akce.
 * TODO(WP-B-14): přihlásit/odhlásit, kontrola capacityLimit, čekací listina (WAITLISTED),
 * automatický posun z čekací listiny, emit RegistrationCreated/Cancelled
 */
@Injectable()
export class RegistrationsService {}
