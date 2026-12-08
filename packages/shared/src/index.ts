/**
 * @eventos/shared – jediný zdroj pravdy pro kontrakty mezi web, api a mcp.
 * Při změně API nejdřív uprav schéma zde, pak implementaci.
 */
export * from './enums';
export * from './faculty-buildings';
export * from './schemas/common';
export * from './schemas/czech-validation';
export * from './schemas/auth';
export * from './schemas/catalog';
export * from './schemas/availability';
export * from './schemas/events';
export * from './schemas/system';
export * from './schemas/stag';
export * from './time';
export * from './prague-time';
export * from './availability-rules';
export * from './schemas/ai';
export * from './domain-events';
export * from './change-summary';
export * from './contracts';
export * from './sse-data';
