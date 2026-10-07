/**
 * Enumy sdílené napříč systémem. MUSÍ odpovídat enumům v apps/api/prisma/schema.prisma.
 * Při změně uprav obojí ve stejném PR.
 */
export const Roles = ['ADMIN', 'SPACE_MANAGER', 'ORGANIZER', 'MEMBER'] as const;
export type Role = (typeof Roles)[number];

export const DataSources = ['STAG', 'LOCAL'] as const;
export type DataSource = (typeof DataSources)[number];

export const WeekParities = ['EVERY', 'ODD', 'EVEN'] as const;
export type WeekParity = (typeof WeekParities)[number];

export const EventStatuses = ['DRAFT', 'PUBLISHED', 'CANCELLED', 'COMPLETED'] as const;
export type EventStatus = (typeof EventStatuses)[number];

export const EventVisibilities = ['PUBLIC', 'INTERNAL'] as const;
export type EventVisibility = (typeof EventVisibilities)[number];

export const ReservationStatuses = ['PENDING', 'CONFIRMED', 'REJECTED', 'CANCELLED'] as const;
export type ReservationStatus = (typeof ReservationStatuses)[number];

export const RegistrationStatuses = ['REGISTERED', 'WAITLISTED', 'CANCELLED', 'ATTENDED'] as const;
export type RegistrationStatus = (typeof RegistrationStatuses)[number];

export const ActorTypes = ['USER', 'AI', 'SYSTEM'] as const;
export type ActorType = (typeof ActorTypes)[number];

/** Lidsky čitelné názvy rolí pro UI. */
export const RoleLabels: Record<Role, string> = {
  ADMIN: 'Administrátor',
  SPACE_MANAGER: 'Správce prostor',
  ORGANIZER: 'Organizátor',
  MEMBER: 'Člen / student',
};
