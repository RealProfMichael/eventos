// @vitest-environment jsdom
import type { Reservation, Room } from '@eventos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { ReservationChange, canChangeReservation, canManageEventReservations } from './ReservationChange';

const get = vi.hoisted(() => vi.fn());
const patch = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  api: { get, patch },
}));

afterEach(() => {
  cleanup();
  get.mockReset();
  patch.mockReset();
});

const room = (id: string, code: string, extra: Partial<Room> = {}): Room => ({
  id,
  buildingId: 'b1',
  buildingCode: 'J',
  code,
  type: 'Učebna',
  capacity: 40,
  floor: null,
  department: null,
  note: null,
  features: [],
  requiresApproval: false,
  isActive: true,
  source: 'LOCAL',
  ...extra,
});
const rooms = [
  room('r1', 'J1'),
  room('r10', 'J10'),
  room('r2', 'J2'),
  room('r3', 'J3', { requiresApproval: true }),
  room('small', 'J4', { capacity: 5 }),
  room('old', 'J5', { isActive: false }),
];
// 18. 11. 2026 18:00–19:00 v Praze.
const reservation: Reservation = {
  id: 'res-1',
  eventId: 'e1',
  roomId: 'r1',
  startsAt: '2026-11-18T17:00:00.000Z',
  endsAt: '2026-11-18T18:00:00.000Z',
  status: 'CONFIRMED',
  requestedById: 'organizer',
  decidedById: null,
  decidedAt: null,
  note: null,
};
const alternatives = [
  {
    room: rooms[2],
    startsAt: reservation.startsAt,
    endsAt: reservation.endsAt,
    reasons: ['Jiná místnost ve stejném čase.'],
  },
  {
    room: rooms[0],
    startsAt: '2026-11-19T17:00:00.000Z',
    endsAt: '2026-11-19T18:00:00.000Z',
    reasons: ['Stejná místnost v jiném čase.'],
  },
];

function show(onChanged = vi.fn(), minCapacity?: number) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ReservationChange
        reservation={reservation}
        rooms={rooms}
        minCapacity={minCapacity}
        onChanged={onChanged}
      />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Změnit termín nebo místnost' }));
  return onChanged;
}

describe('ReservationChange', () => {
  it('lists both kinds of alternatives and confirms the picked one with a PATCH of changed fields only', async () => {
    get.mockResolvedValue(alternatives);
    patch.mockResolvedValue({ ...reservation, roomId: 'r2' });
    const onChanged = show();
    expect(await screen.findByText('Jiná místnost ve stejném čase')).toBeTruthy();
    expect(screen.getByText('Stejná místnost v jiném čase')).toBeTruthy();
    expect(get).toHaveBeenCalledWith('/reservations/res-1/alternatives');

    fireEvent.click(screen.getByRole('button', { name: /Vybrat J \/ J2,/ }));
    expect(screen.getByText('Potvrďte změnu')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Potvrdit změnu' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(expect.objectContaining({ roomId: 'r2' })));
    expect(patch).toHaveBeenCalledWith('/reservations/res-1', { roomId: 'r2' });
  });

  it('shows the conflicts from the API and keeps the dialog open', async () => {
    get.mockResolvedValue(alternatives);
    patch.mockRejectedValue(
      new ApiError(409, 'Rezervaci nelze přesunout na zvolenou místnost a termín.', {
        ok: false,
        conflicts: [
          { kind: 'RESERVATION', message: 'Místnost je mezitím obsazená.' },
          {
            kind: 'SCHEDULE',
            message: 'Termín koliduje s rozvrhem STAG.',
            startsAt: '2026-11-19T17:00:00.000Z',
            endsAt: '2026-11-19T17:45:00.000Z',
          },
          {
            kind: 'SCHEDULE',
            message: 'Termín koliduje s rozvrhem STAG.',
            startsAt: '2026-11-19T17:00:00.000Z',
            endsAt: '2026-11-19T17:45:00.000Z',
          },
        ],
      }),
    );
    const onChanged = show();
    fireEvent.click(await screen.findByRole('button', { name: /Vybrat J \/ J1,/ }));
    expect(patch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Potvrdit změnu' }));
    expect(await screen.findByText('Místnost je mezitím obsazená.')).toBeTruthy();
    expect(
      screen.getAllByText(/Termín koliduje s rozvrhem STAG\. \(19\. 11\. 2026 18:00 – 18:45\)/),
    ).toHaveLength(1);
    expect(patch).toHaveBeenCalledWith('/reservations/res-1', {
      startsAt: '2026-11-19T17:00:00.000Z',
      endsAt: '2026-11-19T18:00:00.000Z',
    });
    expect(onChanged).not.toHaveBeenCalled();
    expect(screen.getByText('Potvrďte změnu')).toBeTruthy();
  });

  it('accepts a custom room and Prague time, warns about approval and validates the interval', async () => {
    get.mockResolvedValue([]);
    show();
    expect(await screen.findByText(/Žádná vhodná alternativa/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Konec · Praha'), { target: { value: '2026-11-18T17:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Pokračovat' }));
    expect(screen.getByRole('alert').textContent).toContain('Začátek musí být před koncem');

    fireEvent.change(screen.getByLabelText('Místnost'), { target: { value: 'r3' } });
    fireEvent.change(screen.getByLabelText('Začátek · Praha'), { target: { value: '2026-11-18T20:00' } });
    fireEvent.change(screen.getByLabelText('Konec · Praha'), { target: { value: '2026-11-18T21:30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Pokračovat' }));
    expect(screen.getByText(/vyžaduje schválení/)).toBeTruthy();
    patch.mockResolvedValue({ ...reservation, roomId: 'r3', status: 'PENDING' });
    fireEvent.click(screen.getByRole('button', { name: 'Potvrdit změnu' }));
    await waitFor(() =>
      expect(patch).toHaveBeenCalledWith('/reservations/res-1', {
        roomId: 'r3',
        startsAt: '2026-11-18T19:00:00.000Z',
        endsAt: '2026-11-18T20:30:00.000Z',
      }),
    );
  });

  it('refuses an unchanged custom proposal and shows a failed alternatives load', async () => {
    get.mockRejectedValue(
      new ApiError(409, 'Pro probíhající nebo minulou rezervaci se alternativy nehledají.'),
    );
    show();
    expect(await screen.findByText(/Alternativy se nepodařilo načíst/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Pokračovat' }));
    expect(screen.getByText('Zvolte jinou místnost nebo jiný čas.')).toBeTruthy();
  });
});

describe('ReservationChange room choice', () => {
  it('offers only active rooms large enough, sorted naturally, and keeps the current one', async () => {
    get.mockResolvedValue([]);
    show(vi.fn(), 20);
    await screen.findByText(/Žádná vhodná alternativa/);
    const options = [...(screen.getByLabelText('Místnost') as HTMLSelectElement).options].map((o) => o.value);
    expect(options).toEqual(['r1', 'r2', 'r3', 'r10']);
  });
});

describe('canChangeReservation', () => {
  const now = Date.parse('2026-11-01T00:00:00Z');
  it('allows only active future reservations', () => {
    expect(canChangeReservation(reservation, now)).toBe(true);
    expect(canChangeReservation({ ...reservation, status: 'PENDING' }, now)).toBe(true);
    expect(canChangeReservation({ ...reservation, status: 'CANCELLED' }, now)).toBe(false);
    expect(canChangeReservation({ ...reservation, status: 'REJECTED' }, now)).toBe(false);
    expect(canChangeReservation(reservation, Date.parse('2026-11-18T17:00:00Z'))).toBe(false);
  });
});

describe('canManageEventReservations', () => {
  const event = { organizerId: 'owner', status: 'PUBLISHED' };
  it('matches canManageEvent in the API', () => {
    expect(canManageEventReservations({ id: 'owner', role: 'ORGANIZER' }, event)).toBe(true);
    expect(canManageEventReservations({ id: 'owner', role: 'SPACE_MANAGER' }, event)).toBe(true);
    expect(canManageEventReservations({ id: 'x', role: 'ADMIN' }, event)).toBe(true);
    expect(canManageEventReservations({ id: 'owner', role: 'MEMBER' }, event)).toBe(false);
    expect(canManageEventReservations({ id: 'x', role: 'SPACE_MANAGER' }, event)).toBe(false);
    expect(
      canManageEventReservations({ id: 'owner', role: 'ORGANIZER' }, { ...event, status: 'CANCELLED' }),
    ).toBe(false);
    expect(canManageEventReservations(null, event)).toBe(false);
  });
});
