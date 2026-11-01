/**
 * Mapování surových odpovědí STAG API na náš datový model.
 * Čisté funkce bez závislostí => snadno testovatelné (stag.mapper.spec.ts)
 * a použitelné i v prisma/seed.ts.
 *
 * Živé omezení typů/platnosti/veřejných prostor řeší stag.catalog-plan.ts; seed zůstává ukázkovým snapshotem.
 * TODO(WP-I-03): mapStagScheduleAction + materializace výskytů (sudý/lichý týden, jednorázové akce, nekonaSe).
 */

/** Položka z /mistnost/getMistnostiInfo (jen pole, která používáme). */
export interface StagRoomInfo {
  zkrBudovy: string;
  cisloMistnosti: string;
  typ: string | null;
  kapacita: number | null;
  katedra: string | null;
  podlazi: string | null;
  poznamka: string | null;
  identifikatorMistnost: string | null;
  adresaBudovy: string | null;
  budovaGPSX: number | null;
  budovaGPSY: number | null;
  provozDo: { value: string } | null;
}

/** Položka z /rozvrhy/getRozvrhByMistnost (jen pole, která používáme). */
export interface StagScheduleAction {
  roakIdno: number | null;
  referencedIdno: number | null;
  druhAkce: string;
  nazev: string;
  predmet: string | null;
  katedra: string | null;
  typAkce: string | null;
  budova: string;
  mistnost: string;
  denZkr: string | null; // "Po", "Út", ...
  hodinaSkutOd: { value: string } | null; // "08:15"
  hodinaSkutDo: { value: string } | null;
  tydenZkr: string | null; // "K" každý, "S" sudý, "L" lichý, "J" jiný
  datumOd: { value: string } | null; // "21.9.2026"
  datumDo: { value: string } | null;
  datum: { value: string } | null; // jednorázová akce
  semestr: string | null;
  rok: string;
  vsichniUciteleJmenaTituly: string | null;
  nekonaSe: unknown;
}

export interface MappedRoom {
  code: string;
  stagId: string | null;
  type: string;
  capacity: number;
  floor: string | null;
  department: string | null;
  note: string | null;
  features: string[];
  requiresApproval: boolean;
}

/** Heuristika vybavení z volného textu poznámky STAG. */
export function parseFeatures(note: string | null | undefined): string[] {
  if (!note) return [];
  const n = note.toLowerCase();
  const features = new Set<string>();
  if (/počítačov|\bpc\d*/.test(n)) features.add('PC');
  if (/laborato/.test(n)) features.add('laboratoř');
  if (/posluchárn|aula/.test(n)) features.add('posluchárna');
  if (/projektor|dataprojektor/.test(n)) features.add('projektor');
  return [...features];
}

/** Velké místnosti chceme schvalovat správcem prostor (viz rozhodnutí v ROADMAP). */
export const APPROVAL_CAPACITY_THRESHOLD = 100;

export function mapStagRoom(r: StagRoomInfo): MappedRoom {
  const capacity = r.kapacita ?? 0;
  return {
    code: r.cisloMistnosti.trim(),
    stagId: r.identifikatorMistnost?.trim() || null,
    type: r.typ?.trim() || 'Neurčeno',
    capacity,
    floor: r.podlazi?.trim() || null,
    department: r.katedra?.trim() || null,
    note: r.poznamka?.trim() || null,
    features: parseFeatures(r.poznamka),
    requiresApproval: capacity >= APPROVAL_CAPACITY_THRESHOLD,
  };
}

/** "21.9.2026" -> Date (půlnoc UTC daného dne). */
export function parseStagDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(value.trim());
  if (!m) return null;
  const year = Number(m[3]);
  const month = Number(m[2]) - 1;
  const day = Number(m[1]);
  const date = new Date(Date.UTC(year, month, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month && date.getUTCDate() === day
    ? date
    : null;
}

const DAY_MAP: Record<string, number> = { Po: 1, Út: 2, St: 3, Čt: 4, Pá: 5, So: 6, Ne: 7 };

export function parseStagDay(denZkr: string | null | undefined): number | null {
  return denZkr ? (DAY_MAP[denZkr] ?? null) : null;
}
