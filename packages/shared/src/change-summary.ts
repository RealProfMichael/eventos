import { RoleLabels, type Role } from './enums';
import { formatPrague } from './prague-time';

type ChangeLine = { label: string; before: string; after: string };
const labels: Record<string, string> = {
  title: 'Název akce',
  expectedAttendees: 'Očekávaný počet účastníků',
  capacityLimit: 'Limit přihlášek',
  visibility: 'Viditelnost',
  registrationOpen: 'Přihlašování',
  startsAt: 'Začátek',
  endsAt: 'Konec',
  roomId: 'Místnost',
  status: 'Stav',
  role: 'Role',
  archived: 'Vyřazení z nabídky',
  requiresApproval: 'Schvalování rezervací',
  approvalOverride: 'Pravidlo schvalování',
  group: 'Skupina',
};
const statuses: Record<string, string> = {
  DRAFT: 'Koncept',
  PUBLISHED: 'Zveřejněná',
  PENDING: 'Čeká na schválení',
  CONFIRMED: 'Potvrzeno',
  REJECTED: 'Zamítnuto',
  CANCELLED: 'Zrušeno',
  COMPLETED: 'Dokončeno',
  REGISTERED: 'Přihlášeno',
  WAITLISTED: 'Čekací listina',
  ATTENDED: 'Účast potvrzena',
};
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

/** Only allowlisted fields reach human summaries and automatic emails. */
export function summarizeChanges(
  input: unknown,
  roomNames: ReadonlyMap<string, string> = new Map(),
): ChangeLine[] {
  const changes = record(input);
  const previous = record(changes.reservation ?? changes.registration ?? changes.block);
  const before = record(previous.before),
    after = record(previous.after ?? changes.after);
  const lines: ChangeLine[] = [];
  const value = (field: string, item: unknown) => {
    if (field === 'registrationOpen' && typeof item === 'boolean') return item ? 'Otevřeno' : 'Uzavřeno';
    if (field === 'archived' && typeof item === 'boolean') return item ? 'Vyřazena' : 'Nevyřazena';
    if (field === 'requiresApproval' && typeof item === 'boolean') return item ? 'Vyžadováno' : 'Automatické';
    if (field === 'approvalOverride') {
      if (item === null) return 'Výchozí podle kapacity';
      if (typeof item === 'boolean') return item ? 'Vždy schválit správcem' : 'Automatické';
    }
    if (item === null && field === 'capacityLimit') return 'Podle očekávaného počtu';
    if (item == null) return '—';
    if (field === 'roomId') return typeof item === 'string' ? roomNames.get(item) : undefined;
    if (typeof item === 'number') return String(item);
    if (typeof item !== 'string') return undefined;
    if (field === 'startsAt' || field === 'endsAt')
      return Number.isFinite(Date.parse(item)) ? formatPrague(item) : undefined;
    if (field === 'role') return Object.hasOwn(RoleLabels, item) ? RoleLabels[item as Role] : undefined;
    if (field === 'visibility') return item === 'PUBLIC' ? 'Pro všechny přihlášené' : 'Omezená';
    if (field === 'status') return Object.hasOwn(statuses, item) ? statuses[item] : undefined;
    return item.slice(0, 200);
  };
  for (const [field, label] of Object.entries(labels)) {
    const diff = record(changes[field]);
    const old = Object.hasOwn(diff, 'before') ? diff.before : before[field];
    const next = Object.hasOwn(diff, 'after') ? diff.after : after[field];
    if (old === next) continue;
    const oldText = value(field, old),
      newText = value(field, next);
    if (oldText !== undefined && newText !== undefined)
      lines.push({ label, before: oldText, after: newText });
  }
  if (Object.hasOwn(changes, 'description'))
    lines.push({ label: 'Popis', before: 'Původní popis', after: 'Popis byl upraven' });
  return lines;
}

export function changedRoomIds(input: unknown) {
  const changes = record(input);
  const diff = record(changes.reservation ?? changes.block);
  return [
    ...new Set(
      [record(diff.before).roomId, record(diff.after).roomId].filter(
        (id): id is string => typeof id === 'string',
      ),
    ),
  ];
}
