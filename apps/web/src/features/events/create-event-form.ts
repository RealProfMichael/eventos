import {
  TimeRangeSchema,
  parsePragueInput,
  toPragueInput,
  type CreateEvent,
  type RoomSelection,
} from '@eventos/shared';
import { defaultSearchWindow } from '../search/search-time';

export type WizardValues = Omit<CreateEvent, 'registrationOpen'> & {
  date: string;
  from: string;
  to: string;
  roomId: string;
};

export function wizardDefaults(selection?: RoomSelection): WizardValues {
  const window = defaultSearchWindow();
  const from = selection ? toPragueInput(selection.startsAt, true) : window.from;
  const to = selection ? toPragueInput(selection.endsAt, true) : window.to;
  return {
    title: '',
    description: '',
    visibility: 'PUBLIC',
    expectedAttendees: selection?.expectedAttendees ?? 20,
    date: from.slice(0, 10),
    from: from.slice(11),
    to: from.slice(0, 10) === to.slice(0, 10) ? to.slice(11) : '',
    // Multi-day handoffs are outside UC2; require the user to choose a new single-day interval.
    roomId: selection && from.slice(0, 10) === to.slice(0, 10) ? selection.roomId : '',
  };
}

export function wizardTime(values: Pick<WizardValues, 'date' | 'from' | 'to'>, now = Date.now()) {
  const range = TimeRangeSchema.safeParse({
    startsAt: parsePragueInput(`${values.date}T${values.from}`),
    endsAt: parsePragueInput(`${values.date}T${values.to}`),
  });
  if (!range.success) throw new Error('Konec musí být po začátku ve stejném dni.');
  if (Date.parse(range.data.startsAt) <= now) throw new Error('Vyberte budoucí termín.');
  return range.data;
}
