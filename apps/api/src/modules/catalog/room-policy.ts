import type { Room } from '@prisma/client';

export function isRoomAvailableInCatalog(room: Pick<Room, 'isActive' | 'archivedAt'>) {
  return room.isActive && !room.archivedAt;
}

export function requiresRoomApproval(room: Pick<Room, 'requiresApproval' | 'approvalOverride'>) {
  return room.approvalOverride ?? room.requiresApproval;
}
