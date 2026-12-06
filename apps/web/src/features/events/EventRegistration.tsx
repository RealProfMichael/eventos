import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { RegistrationSchema, type EventDetail } from '@eventos/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/primitives';
import { api, ApiError, tokenStorage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { registrationLabels } from './event-view';

/** Counts come from the detail; an outcome is trusted only after a validated API response. */
export function EventRegistration({ event, available }: { event: EventDetail; available: boolean }) {
  const { user } = useAuth();
  const client = useQueryClient();
  const [now, setNow] = useState(Date.now);
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(''),
    [error, setError] = useState('');
  const [unavailable, setUnavailable] = useState(false);
  const locked = useRef(false),
    mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      mounted.current = false;
      clearInterval(timer);
    };
  }, []);
  const active = event.reservations.filter(
    (item) => item.status === 'PENDING' || item.status === 'CONFIRMED',
  );
  const confirmed = active.length === 1 && active[0].status === 'CONFIRMED' ? active[0] : undefined;
  const future = !!confirmed && Date.parse(confirmed.startsAt) > now;
  const current = event.myRegistration?.status;
  const organizer = user?.id === event.organizerId;
  const registered = current === 'REGISTERED' || current === 'WAITLISTED';
  const limit = event.capacityLimit ?? event.expectedAttendees;
  const free = Math.max(0, limit - event.registeredCount);
  const canJoin =
    event.status === 'PUBLISHED' && event.registrationOpen && future && !registered && current !== 'ATTENDED';
  const canLeave = registered && event.status === 'PUBLISHED';
  const disabledReason =
    event.status !== 'PUBLISHED'
      ? 'Přihlásit se lze pouze na zveřejněnou akci.'
      : !future
        ? 'Akce nemá jeden potvrzený budoucí termín.'
        : !event.registrationOpen
          ? 'Pořadatel přihlašování uzavřel.'
          : '';

  async function change(action: 'join' | 'leave') {
    if (!user || locked.current || !available || unavailable || (action === 'join' ? !canJoin : !canLeave))
      return;
    locked.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    const token = tokenStorage.get();
    try {
      const path = `/events/${encodeURIComponent(event.id)}/registrations`;
      const parsed = RegistrationSchema.safeParse(
        action === 'join' ? await api.post(path) : await api.delete(`${path}/me`),
      );
      if (tokenStorage.get() !== token || !mounted.current) return;
      if (!parsed.success) throw new Error('Server nepotvrdil platnou změnu přihlášky. Obnovte detail akce.');
      const result = parsed.data;
      if (result.eventId !== event.id || result.userId !== user.id)
        throw new Error('Server nevrátil přihlášku pro tuto akci a účet.');
      await Promise.all([
        client.invalidateQueries({ queryKey: ['events'] }),
        client.invalidateQueries({ queryKey: ['dashboard'] }),
        client.invalidateQueries({ queryKey: ['audit'] }),
      ]);
      if (mounted.current && tokenStorage.get() === token) setNotice(registrationLabels[result.status]);
    } catch (problem) {
      if (mounted.current && tokenStorage.get() === token) {
        if (problem instanceof ApiError && problem.status === 501) setUnavailable(true);
        setError(
          problem instanceof ApiError && problem.status === 501
            ? 'Přihlašování účastníků zatím není dostupné.'
            : problem instanceof ApiError && problem.status === 409
              ? 'Podmínky přihlášení se změnily. Obnovte detail akce a zkontrolujte aktuální stav.'
              : problem instanceof Error
                ? problem.message
                : 'Změnu přihlášky se nepodařilo potvrdit.',
        );
      }
    } finally {
      locked.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <Card className="min-w-0 self-start" aria-labelledby="event-participation">
      <h2 id="event-participation" className="text-lg font-semibold">
        Účast na akci
      </h2>
      <dl className="mt-4 space-y-3 text-sm">
        <div>
          <dt className="text-slate-500">Přihlášení účastníci</dt>
          <dd>
            {event.registeredCount} z {limit}
          </dd>
        </div>
        <div>
          <dt className="text-slate-500">Volná místa podle posledního načtení</dt>
          <dd>{free}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Na čekací listině</dt>
          <dd>{event.waitlistedCount}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Můj stav</dt>
          <dd>
            {organizer ? 'Pořadatel akce' : current ? registrationLabels[current] : 'Nejste přihlášeni'}
          </dd>
        </div>
      </dl>
      {current === 'WAITLISTED' && (
        <p className="mt-3 text-sm">Čekáte na uvolnění místa. O přidělení rozhoduje server.</p>
      )}
      {organizer ? (
        <p className="mt-3 text-sm text-slate-600">
          Jako pořadatel jste součástí akce automaticky. Vaše místo se do limitu přihlášek nepočítá.
        </p>
      ) : !available || unavailable ? (
        <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          Přihlašování a odhlašování účastníků zatím není dostupné. Zobrazený stav přihlášky pochází z
          uložených údajů.
        </p>
      ) : (
        <div className="mt-4 space-y-3">
          {!registered && current !== 'ATTENDED' && (
            <Button disabled={busy || !canJoin} className="w-full" onClick={() => void change('join')}>
              {busy ? 'Ověřuji přihlášku…' : free === 0 ? 'Zařadit na čekací listinu' : 'Přihlásit se'}
            </Button>
          )}
          {registered && (
            <Button
              variant="outline"
              disabled={busy || !canLeave}
              className="w-full"
              onClick={() => void change('leave')}
            >
              {busy ? 'Ověřuji změnu…' : 'Odhlásit se'}
            </Button>
          )}
          {!canJoin && !registered && disabledReason && (
            <p className="text-sm text-slate-600">{disabledReason}</p>
          )}
          {registered && !canLeave && (
            <p className="text-sm text-slate-600">Odhlásit se lze pouze ze zveřejněné akce.</p>
          )}
        </div>
      )}
      {notice && (
        <p role="status" className="mt-3 text-sm text-teal-800">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-rose-800">
          {error}
        </p>
      )}
      {error && !unavailable && (
        <Button
          variant="outline"
          className="mt-3"
          onClick={() => void client.invalidateQueries({ queryKey: ['events'] })}
        >
          Obnovit detail akce
        </Button>
      )}
    </Card>
  );
}
