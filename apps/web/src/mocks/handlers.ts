import { http, HttpResponse } from 'msw';
import { authHandlers } from './auth';
import { catalogHandlers } from './catalog';
import { availabilityHandlers } from './availability';
import { reservationHandlers } from './reservations';

/** Add each feature's contract-backed handlers before the explicit fallback. */
export const handlers = [
  ...authHandlers,
  ...catalogHandlers,
  ...availabilityHandlers,
  ...reservationHandlers,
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
