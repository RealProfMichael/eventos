import type { Event, Reservation } from '@eventos/shared';

/** UC2 store, shared with mock occupancy so successful writes block later searches/checks. */
export const wizardEvents: Event[] = [];
export const wizardReservations: Reservation[] = [];
export function resetWizardData() {
  wizardEvents.length = 0;
  wizardReservations.length = 0;
}
