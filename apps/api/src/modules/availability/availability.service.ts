import { Injectable } from '@nestjs/common';

/**
 * JÁDRO SYSTÉMU – dostupnost místností a konflikty.
 * Pomocné čisté funkce intervalsOverlap / freeGaps jsou v @eventos/shared (otestované).
 *
 * TODO(WP-B-10): search() – kandidáti (kapacita, filtry) → obsazenost → freeGaps → skóre → řazení
 * TODO(WP-B-11): checkConflicts() – STAG výskyty + rezervace (PENDING|CONFIRMED) + blokace + kapacita
 * TODO(WP-B-21): findAlternatives(reservationId)
 *
 * Tuto službu používají moduly reservations a ai/mcp – drž její veřejné API stabilní.
 */
@Injectable()
export class AvailabilityService {}
