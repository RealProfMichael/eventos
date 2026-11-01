import { http, HttpResponse } from 'msw';
import { authHandlers } from './auth';
import { catalogHandlers } from './catalog';
import { availabilityHandlers } from './availability';
import { eventWizardHandlers } from './event-wizard';

/** Add each feature's contract-backed handlers before the explicit fallback. */
export const handlers = [
  ...authHandlers,
  ...catalogHandlers,
  ...availabilityHandlers,
  ...eventWizardHandlers,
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
