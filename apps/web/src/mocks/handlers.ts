import { http, HttpResponse } from 'msw';
import { authHandlers } from './auth';
import { availabilityHandlers } from './availability';
import { stagHandlers } from './stag';
import { aiHandlers } from './ai';
import { aiActionHandlers } from './ai-actions';
import { catalogHandlers } from './catalog';
import { eventHandlers } from './events';
import { reservationHandlers } from './reservations';
import { registrationHandlers } from './registrations';
import { notificationHandlers } from './notifications';
import { auditHandlers } from './audit';
import { userHandlers } from './users';

/** Add each feature's contract-backed handlers before the explicit fallback. */
export const handlers = [
  ...authHandlers,
  ...catalogHandlers,
  ...availabilityHandlers,
  ...stagHandlers,
  ...aiActionHandlers,
  ...aiHandlers,
  ...eventHandlers,
  ...reservationHandlers,
  ...registrationHandlers,
  ...notificationHandlers,
  ...auditHandlers,
  ...userHandlers,
  http.all('*/api/*', () =>
    HttpResponse.json(
      {
        statusCode: 501,
        message: 'Tento mock ještě není implementován. Doplňte handler příslušné funkce v src/mocks.',
      },
      { status: 501 },
    ),
  ),
];
