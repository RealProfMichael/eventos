import { z } from 'zod';

const text = z
  .string()
  .nullable()
  .optional()
  .transform((value) => value ?? null);
const id = z
  .number()
  .int()
  .nullable()
  .optional()
  .transform((value) => value ?? null);
const value = z
  .object({ value: z.string() })
  .passthrough()
  .nullable()
  .optional()
  .transform((item) => item ?? null);
const code = z.string().trim().min(1).max(64);

/** Keep additional STAG fields for the importers; never turn a missing envelope into an empty list. */
export const StagBuildingsSchema = z.object({
  ciselnikItem: z.array(
    z
      .object({
        domena: z.literal('BUDOVA'),
        key: code,
        nazev: z.string(),
        zkratka: text,
      })
      .passthrough(),
  ),
});

export const StagRoomsSchema = z.object({
  mistnostInfo: z.array(
    z
      .object({
        zkrBudovy: code,
        cisloMistnosti: code,
        typ: text,
        kapacita: z
          .number()
          .int()
          .nonnegative()
          .nullable()
          .optional()
          .transform((n) => n ?? null),
        katedra: text,
        podlazi: text,
        poznamka: text,
        identifikatorMistnost: text,
        adresaBudovy: text,
        budovaGPSX: z
          .number()
          .finite()
          .nullable()
          .optional()
          .transform((n) => n ?? null),
        budovaGPSY: z
          .number()
          .finite()
          .nullable()
          .optional()
          .transform((n) => n ?? null),
        spolecnyFond: text,
        provozOd: value,
        provozDo: value,
      })
      .passthrough(),
  ),
});

export const StagScheduleSchema = z.object({
  rozvrhovaAkce: z.array(
    z
      .object({
        roakIdno: id,
        referencedIdno: id,
        druhAkce: z.enum(['R', 'J', 'Z', 'G', 'B', 'K']),
        nazev: z.string(),
        // STAG also places free text here. Committed schedule fixtures use synthetic codes.
        predmet: text,
        katedra: text,
        typAkce: text,
        budova: code,
        mistnost: code,
        denZkr: text,
        hodinaSkutOd: value,
        hodinaSkutDo: value,
        tydenZkr: text,
        datumOd: value,
        datumDo: value,
        datum: value,
        semestr: text,
        rok: z.string().regex(/^\d{4}$/),
        vsichniUciteleJmenaTituly: text,
        nekonaSe: z
          .union([z.string(), z.boolean(), z.number(), z.null()])
          .optional()
          .transform((item) => item ?? null),
      })
      .passthrough(),
  ),
});

export const StagScheduleQuerySchema = z.object({
  buildingCode: code,
  roomCode: code,
  year: z.string().regex(/^\d{4}$/, 'Akademický rok musí být počáteční rok, například 2026.'),
});

export type StagBuilding = z.infer<typeof StagBuildingsSchema>['ciselnikItem'][number];
export type StagRoom = z.infer<typeof StagRoomsSchema>['mistnostInfo'][number];
export type StagScheduleItem = z.infer<typeof StagScheduleSchema>['rozvrhovaAkce'][number];
export type StagScheduleQuery = z.infer<typeof StagScheduleQuerySchema>;
