import { AiActionSchema, CreateAiActionSchema, type CreateAiAction } from '@eventos/shared';
import type { EventosApiClient } from '../api-client.js';
import { jsonResult } from './util.js';

/** Proposal tools only call this endpoint, never the domain write or confirm endpoints. */
export async function proposeAction(api: EventosApiClient, operation: CreateAiAction['operation']) {
  const body = CreateAiActionSchema.parse({ operation });
  return jsonResult(AiActionSchema.parse(await api.post('/ai/actions', body)));
}

export const proposalAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
};

export const proposalNotice =
  'Pouze uloží návrh platný 10 minut pro přihlášeného uživatele. ' +
  'Akci neprovede. ' +
  'Návrh nezaručuje dostupnost, kapacitu ani úspěch budoucího potvrzení.';

export const proposalOnlyNotice =
  proposalNotice + ' Tento typ zatím nelze potvrdit; confirm jej odmítne bez doménového zápisu.';
