import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useSearchParams } from 'react-router';
import {
  AvailabilityResponseSchema,
  AvailabilitySearchSchema,
  BuildingSchema,
  ConflictCheckResultSchema,
  CreateEventSchema,
  EventDetailSchema,
  RoomSelectionSchema,
  RoomSchema,
  OccupancyResponseSchema,
  matchesAvailability,
  rankAvailability,
  formatPrague,
  type AvailabilitySearch,
  type AvailabilityResult,
  type ConflictCheckResult,
  type CreateEvent,
  type Event as CatalogEvent,
  type Reservation,
} from '@eventos/shared';
import { Button } from '@/components/ui/button';
import { ErrorState, LoadingState } from '@/components/states';
import { Badge, Card, Input, PageHeader } from '@/components/ui/primitives';
import { api, tokenStorage } from '@/lib/api';
import { buildingLabel, orderBuildings } from '@/lib/buildings';
import { useAuth } from '@/lib/auth';
import { usersApi } from '@/lib/users';
import { CoverageNotice } from '@/features/search/CoverageNotice';
import { OccupancyTimeline } from '@/features/search/OccupancyTimeline';
import { wizardDefaults, wizardTime, type WizardValues } from './create-event-form';
import { completeEvent, conflictDetails, UncertainEventError } from './create-event-submit';
import { visibilityLabels } from './event-view';

const steps = ['Detaily', 'Čas', 'Místnost', 'Souhrn'];

export function CreateEventPage() {
  const { user, hasRole } = useAuth();
  const [parameters] = useSearchParams();
  const draftId = parameters.get('draft');
  const allowed = !!user && hasRole('ORGANIZER', 'SPACE_MANAGER');
  const draft = useQuery({
    queryKey: ['draft-for-reservation', user?.id, user?.role, draftId],
    queryFn: async () => EventDetailSchema.parse(await api.get(`/events/${encodeURIComponent(draftId!)}`)),
    enabled: allowed && !!draftId,
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
  });
  if (!user || !allowed) return <p role="alert">Pro vytvoření akce nemáte oprávnění.</p>;
  if (draftId) {
    if (draft.isPending) return <LoadingState label="Načítám uložený koncept…" />;
    if (draft.isError) return <ErrorState error={draft.error} onRetry={() => void draft.refetch()} />;
    if (
      draft.data.status !== 'DRAFT' ||
      (user.role !== 'ADMIN' && draft.data.organizerId !== user.id) ||
      draft.data.reservations.some((item) => item.status === 'PENDING' || item.status === 'CONFIRMED')
    )
      return (
        <div className="space-y-2">
          <p role="alert">Tímto průvodcem lze naplánovat pouze vlastní koncept bez aktivní rezervace.</p>
          <Link className="text-brand-700 underline" to={`/events/${encodeURIComponent(draftId)}`}>
            Otevřít detail akce
          </Link>
        </div>
      );
    return <CreateEventWizard key={`${user.id}:${user.role}:${draftId}`} existing={draft.data} />;
  }
  return <CreateEventWizard key={`${user.id}:${user.role}`} />;
}

function CreateEventWizard({ existing }: { existing?: CatalogEvent }) {
  const { state } = useLocation();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [selection] = useState(() => {
    const parsed = RoomSelectionSchema.safeParse((state as { selection?: unknown } | null)?.selection);
    return parsed.success ? parsed.data : undefined;
  });
  const [useSelection, setUseSelection] = useState(!!selection);
  const [defaults] = useState(() => {
    const defaults = wizardDefaults(selection);
    return existing
      ? {
          ...defaults,
          title: existing.title,
          description: existing.description ?? '',
          visibility: existing.visibility,
          audienceGroupId: existing.audienceGroupId,
          expectedAttendees: existing.expectedAttendees,
          capacityLimit: existing.capacityLimit ?? undefined,
        }
      : defaults;
  });
  const {
    register,
    handleSubmit,
    watch,
    setError,
    setValue,
    clearErrors,
    formState: { errors },
  } = useForm<WizardValues>({ defaultValues: defaults });
  const [step, setStep] = useState(0);
  const [eventInput, setEventInput] = useState<CreateEvent | null>(null);
  const [searchInput, setSearchInput] = useState<AvailabilitySearch | null>(null);
  const [building, setBuilding] = useState('');
  const [check, setCheck] = useState<ConflictCheckResult | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [progress, setProgress] = useState('');
  const [savedEvent, setSavedEvent] = useState<CatalogEvent | null>(existing ?? null);
  const [reservation, setReservation] = useState<Reservation | null>(null);
  const [reviewRoom, setReviewRoom] = useState<AvailabilityResult | null>(null);
  const [uncertainCreate, setUncertainCreate] = useState(false);
  const mounted = useRef(true),
    inFlight = useRef(false);
  const savedRef = useRef<CatalogEvent | null>(existing ?? null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    heading.current?.focus();
  }, [step]);
  const roomId = watch('roomId');
  const visibility = watch('visibility');
  const groups = useQuery({
    queryKey: ['event-groups', user?.id],
    queryFn: usersApi.eventGroups,
    enabled: visibility === 'INTERNAL',
    retry: false,
  });
  const buildings = useQuery({
    queryKey: ['buildings'],
    queryFn: async () => BuildingSchema.array().parse(await api.get('/buildings')),
    enabled: step === 2,
  });
  const search = useQuery({
    queryKey: ['event-wizard', 'rooms', searchInput, building],
    queryFn: async () =>
      AvailabilityResponseSchema.parse(
        await api.post('/availability/search', {
          ...searchInput,
          buildingCodes: building ? [building] : undefined,
        }),
      ),
    enabled: step === 2 && searchInput !== null,
    retry: false,
  });
  const handoff = useQuery({
    queryKey: ['event-wizard', 'handoff', defaults.roomId, searchInput, building],
    queryFn: async () => {
      const room = RoomSchema.parse(await api.get(`/rooms/${encodeURIComponent(defaults.roomId)}`));
      const input = { ...searchInput!, buildingCodes: building ? [building] : undefined };
      if (!matchesAvailability(room, input)) return null;
      const occupancy = OccupancyResponseSchema.parse(
        await api.get(`/rooms/${encodeURIComponent(room.id)}/occupancy`, {
          from: input.windowStart,
          to: input.windowEnd,
        }),
      );
      return rankAvailability(room, occupancy.coverage, occupancy.items, input) ?? null;
    },
    enabled: step === 2 && !!defaults.roomId && !!searchInput,
    retry: false,
  });
  // A room selected in UC1 may rank outside the first 50 results when its old filters are absent.
  const candidates = [...(search.data?.items ?? [])];
  const handedRoom = handoff.data;
  if (handedRoom && !candidates.some((item) => item.room.id === handedRoom.room.id))
    candidates.unshift(handedRoom);
  const selected =
    step === 3 ? reviewRoom : search.isError ? undefined : candidates.find((item) => item.room.id === roomId);
  const searching = search.isFetching || handoff.isFetching;
  const busy = progress !== '';

  async function run(action: (assertActive: () => void) => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setMessage(null);
    const token = tokenStorage.get();
    const assertActive = () => {
      if (!mounted.current || tokenStorage.get() !== token) throw new Error('Přihlášení se změnilo.');
    };
    try {
      await action(assertActive);
    } catch (problem) {
      if (mounted.current) {
        const result = conflictDetails(problem);
        if (result) {
          setCheck(result);
          void queryClient.invalidateQueries({ queryKey: ['event-wizard', 'rooms'] });
        }
        if (problem instanceof UncertainEventError) setUncertainCreate(true);
        setMessage(problem instanceof Error ? problem.message : 'Požadavek se nepodařilo dokončit.');
      }
    } finally {
      inFlight.current = false;
      if (mounted.current) setProgress('');
    }
  }

  async function recheck(
    assertActive: () => void,
    target = selected ? { room: selected.room.id, query: searchInput } : undefined,
  ) {
    assertActive();
    if (!target?.query) throw new Error('Vyberte dostupnou místnost.');
    setCheck(null);
    setProgress('Ověřuji aktuální konflikty…');
    const result = ConflictCheckResultSchema.parse(
      await api.post('/availability/check', {
        roomId: target.room,
        startsAt: target.query.windowStart,
        endsAt: target.query.windowEnd,
        expectedAttendees: target.query.minCapacity,
      }),
    );
    assertActive();
    setCheck(result);
    if (!result.ok || result.conflicts.length > 0)
      void queryClient.invalidateQueries({ queryKey: ['event-wizard', 'rooms'] });
    return result.ok && result.conflicts.length === 0;
  }

  async function advance(values: WizardValues) {
    clearErrors();
    setMessage(null);
    if (step === 0) {
      const savedLimit = savedRef.current?.capacityLimit;
      if (savedLimit != null && values.capacityLimit === undefined) {
        setValue('capacityLimit', savedLimit);
        setError('capacityLimit', {
          message: 'Uložený limit nelze vymazat. Obnovili jsme jeho hodnotu; můžete zadat jiný limit.',
        });
        return;
      }
      const group = values.visibility === 'INTERNAL' ? values.audienceGroupId : undefined;
      const previousGroup = savedRef.current?.audienceGroupId ?? existing?.audienceGroupId;
      const details = CreateEventSchema.safeParse({
        ...values,
        title: values.title.trim(),
        audienceGroupId: group || (previousGroup ? null : undefined),
        registrationOpen: false,
      });
      if (!details.success) {
        for (const issue of details.error.issues)
          setError(issue.path[0] as keyof WizardValues, { message: issue.message });
        return;
      }
      setEventInput(details.data);
      setCheck(null);
      if (useSelection && selection) {
        await run(async (assertActive) => {
          setProgress('Ověřuji vybraný termín…');
          if (Date.parse(selection.startsAt) <= Date.now())
            throw new Error('Vybraný termín už začal. Zvolte jiný.');
          const query = AvailabilitySearchSchema.parse({
            windowStart: selection.startsAt,
            windowEnd: selection.endsAt,
            minCapacity: Math.max(details.data.expectedAttendees, details.data.capacityLimit ?? 0),
          });
          const path = `/rooms/${encodeURIComponent(selection.roomId)}`;
          const [room, occupancy] = await Promise.all([
            api.get(path).then((value) => RoomSchema.parse(value)),
            api
              .get(`${path}/occupancy`, { from: selection.startsAt, to: selection.endsAt })
              .then((value) => OccupancyResponseSchema.parse(value)),
          ]);
          const result = await recheck(assertActive, { room: room.id, query });
          const available = rankAvailability(room, occupancy.coverage, occupancy.items, query);
          if (!result || !available)
            throw new Error('Vybraný čas už nelze potvrdit. Zvolte jiný termín nebo místnost.');
          setSearchInput(query);
          setReviewRoom(available);
          setStep(3);
        });
        return;
      }
      setStep(1);
    } else if (step === 1) {
      try {
        const range = wizardTime(values);
        setSearchInput(
          AvailabilitySearchSchema.parse({
            windowStart: range.startsAt,
            windowEnd: range.endsAt,
            minCapacity: Math.max(eventInput!.expectedAttendees, eventInput!.capacityLimit ?? 0),
            limit: 50,
          }),
        );
        setCheck(null);
        setStep(2);
      } catch (problem) {
        setError('to', { message: problem instanceof Error ? problem.message : 'Zkontrolujte termín.' });
      }
    } else if (step === 2) {
      if (!selected || searching) {
        setMessage('Vyberte dostupnou místnost.');
        return;
      }
      await run(async (assertActive) => {
        await recheck(assertActive);
        setReviewRoom(selected);
        setStep(3);
      });
    } else {
      await run(async (assertActive) => {
        if (uncertainCreate || !eventInput || !searchInput || !selected) return;
        const result = await completeEvent({
          details: eventInput,
          selection: {
            roomId: selected.room.id,
            startsAt: searchInput.windowStart,
            endsAt: searchInput.windowEnd,
          },
          saved: savedRef.current,
          assertActive,
          recheck: () => recheck(assertActive),
          progress: setProgress,
          onSaved: (event) => {
            savedRef.current = event;
            if (mounted.current) setSavedEvent(event);
          },
        });
        assertActive();
        if (result) {
          setReservation(result);
          for (const key of ['event-wizard', 'events', 'reservations', 'rooms', 'availability', 'dashboard'])
            void queryClient.invalidateQueries({ queryKey: [key] });
        }
      });
    }
  }

  if (reservation && savedEvent)
    return (
      <div className="mx-auto max-w-3xl space-y-5">
        <PageHeader title="Akce a rezervace jsou uložené" />
        <Card>
          <h2 className="text-xl font-semibold">{savedEvent.title}</h2>
          <p className="mt-2">
            {formatPrague(reservation.startsAt)} až {formatPrague(reservation.endsAt)}
          </p>
          <p className="mt-2" role="status">
            {reservation.status === 'PENDING'
              ? 'Rezervace čeká na rozhodnutí správce prostor.'
              : 'Rezervace je potvrzená.'}
          </p>
          <p className="mt-2 text-sm text-slate-600">
            Akce je uložená jako koncept. Přihlašování je zavřené.
            {reservation.status === 'PENDING'
              ? ' Publikace je možná až po schválení rezervace.'
              : ' Koncept lze následně publikovat.'}
          </p>
          <Link className="mt-4 inline-block text-brand-700 underline" to={`/events/${savedEvent.id}`}>
            Zobrazit koncept
          </Link>
        </Card>
      </div>
    );

  return (
    <div className="mx-auto max-w-3xl space-y-5 pb-12">
      <PageHeader
        title={existing ? 'Naplánovat uložený koncept' : 'Nová akce'}
        description="Připravte koncept akce a rezervujte místnost."
      />
      {import.meta.env.VITE_USE_MOCKS === 'true' && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          Ukázkový režim: akce a rezervace se ukládají pouze do mock dat.
        </p>
      )}
      <ol aria-label="Kroky vytvoření akce" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {steps.map((label, index) => (
          <li
            key={label}
            aria-current={index === step ? 'step' : undefined}
            className={`rounded-lg border px-3 py-2 text-sm ${index === step ? 'border-brand-600 bg-brand-50 font-semibold text-brand-700' : 'border-slate-200 text-slate-500'}`}
          >
            {index + 1}. {label}
          </li>
        ))}
      </ol>
      {savedEvent && (
        <Card>
          <p>
            Koncept „{savedEvent.title}“ je uložený. Dokončení rezervace zatím nebylo potvrzeno. Při opakování
            použijeme stejnou akci.
          </p>
          <Link to={`/events/${savedEvent.id}`} className="text-brand-700 underline">
            Zobrazit uložený koncept
          </Link>
        </Card>
      )}
      {uncertainCreate && (
        <p role="alert" className="rounded-lg bg-amber-50 p-3 text-amber-900">
          Není jisté, zda se koncept uložil. Před novým pokusem zkontrolujte{' '}
          <Link to="/events?mine=true" className="underline">
            své akce
          </Link>
          , aby nevznikl duplicitní koncept.
        </p>
      )}
      <form noValidate onSubmit={handleSubmit(advance)}>
        <fieldset disabled={busy || uncertainCreate} className="space-y-5">
          <Card>
            <h2 ref={heading} className="mb-4 text-lg font-semibold" tabIndex={-1}>
              {steps[step]}
            </h2>
            {step === 0 && (
              <div className="space-y-4">
                {useSelection && (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg bg-brand-50 p-3 text-sm">
                    <span>Použije se termín a místnost z vyhledávání.</span>
                    <Button type="button" variant="outline" size="sm" onClick={() => setUseSelection(false)}>
                      Změnit termín nebo místnost
                    </Button>
                  </div>
                )}
                <Field label="Název akce" id="event-title" error={errors.title?.message}>
                  <Input
                    id="event-title"
                    {...register('title')}
                    aria-invalid={!!errors.title}
                    aria-describedby={errors.title ? 'event-title-error' : undefined}
                    maxLength={200}
                  />
                </Field>
                <Field label="Popis" id="event-description" error={errors.description?.message}>
                  <textarea
                    id="event-description"
                    {...register('description')}
                    autoComplete="off"
                    spellCheck={false}
                    rows={4}
                    maxLength={5000}
                    className="w-full rounded-lg border border-slate-300 p-3 text-sm"
                  />
                </Field>
                <Field label="Viditelnost" id="event-visibility">
                  <select
                    id="event-visibility"
                    {...register('visibility')}
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
                  >
                    <option value="PUBLIC">{visibilityLabels.PUBLIC}</option>
                    <option value="INTERNAL">{visibilityLabels.INTERNAL}</option>
                  </select>
                </Field>
                {visibility === 'INTERNAL' && (
                  <Field label="Omezit na skupinu" id="event-group" error={errors.audienceGroupId?.message}>
                    <select
                      id="event-group"
                      {...register('audienceGroupId')}
                      className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                    >
                      <option value="">Běžná interní viditelnost</option>
                      {existing?.audienceGroupId &&
                        !groups.data?.some(({ id }) => id === existing.audienceGroupId) && (
                          <option value={existing.audienceGroupId}>Dříve vybraná skupina</option>
                        )}
                      {groups.data?.map((group) => (
                        <option key={group.id} value={group.id}>
                          {group.name}
                        </option>
                      ))}
                    </select>
                    {groups.isError && (
                      <p role="alert" className="text-sm text-rose-800">
                        Seznam skupin se nepodařilo načíst.
                      </p>
                    )}
                  </Field>
                )}
                <p className="text-sm text-slate-500">
                  {visibility === 'INTERNAL'
                    ? 'Skupinovou akci po zveřejnění uvidí členové vybrané skupiny, pořadatel a administrátor.'
                    : 'Zveřejněná akce bude dostupná všem přihlášeným členům.'}
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field
                    label="Očekávaný počet účastníků"
                    id="event-attendees"
                    error={errors.expectedAttendees?.message}
                  >
                    <Input
                      id="event-attendees"
                      type="number"
                      min={1}
                      step={1}
                      {...register('expectedAttendees', { valueAsNumber: true })}
                      aria-invalid={!!errors.expectedAttendees}
                      aria-describedby={errors.expectedAttendees ? 'event-attendees-error' : undefined}
                    />
                  </Field>
                  <Field
                    label="Limit přihlášek (volitelný)"
                    id="event-limit"
                    error={errors.capacityLimit?.message}
                  >
                    <Input
                      id="event-limit"
                      type="number"
                      min={1}
                      step={1}
                      {...register('capacityLimit', {
                        setValueAs: (value) => (value === '' ? undefined : Number(value)),
                      })}
                      aria-invalid={!!errors.capacityLimit}
                      aria-describedby={errors.capacityLimit ? 'event-limit-error' : undefined}
                    />
                  </Field>
                </div>
                <p className="text-sm text-slate-500">
                  Bez vlastního limitu platí očekávaný počet. Limit může být vyšší než odhad. Místnost musí
                  pojmout vyšší z obou hodnot. Po naplnění limitu se další zájemci řadí na čekací listinu.
                </p>
                {savedEvent?.capacityLimit != null && (
                  <p className="text-sm text-slate-500">
                    Limit uloženého konceptu lze změnit na jiné číslo, ale nelze jej vymazat.
                  </p>
                )}
              </div>
            )}
            {step === 1 && (
              <div className="space-y-4">
                <Field label="Datum" id="event-date">
                  <Input id="event-date" type="date" {...register('date')} />
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Od" id="event-from">
                    <Input id="event-from" type="time" {...register('from')} />
                  </Field>
                  <Field label="Do" id="event-to" error={errors.to?.message}>
                    <Input
                      id="event-to"
                      type="time"
                      {...register('to')}
                      aria-invalid={!!errors.to}
                      aria-describedby={errors.to ? 'event-to-error' : undefined}
                    />
                  </Field>
                </div>
                <p className="text-sm text-slate-500">
                  Vyberte budoucí termín v jednom dni. Neexistující nebo dvojznačný čas při změně letního času
                  je potřeba upřesnit.
                </p>
              </div>
            )}
            {step === 2 && (
              <div className="space-y-4">
                <Field label="Budova" id="event-building">
                  <select
                    id="event-building"
                    value={building}
                    onChange={(event) => {
                      setBuilding(event.target.value);
                      setCheck(null);
                    }}
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
                  >
                    <option value="">Všechny budovy</option>
                    {orderBuildings(buildings.data ?? []).map((item) => (
                      <option key={item.id} value={item.code}>
                        {buildingLabel(item)}
                      </option>
                    ))}
                  </select>
                </Field>
                {buildings.error && (
                  <p role="alert">Budovy se nepodařilo načíst. Hledání lze použít i bez filtru.</p>
                )}
                {searching && <p role="status">Hledám místnosti s ověřeným volnem…</p>}
                {handoff.error && (
                  <p role="alert">
                    Předvybranou místnost se nepodařilo ověřit. Vyberte některou z dostupných možností.
                  </p>
                )}
                {search.error && (
                  <div role="alert">
                    <p>Hledání selhalo: {search.error.message}</p>
                    <Button type="button" variant="outline" onClick={() => void search.refetch()}>
                      Zkusit hledání znovu
                    </Button>
                  </div>
                )}
                {!searching && search.data && (
                  <>
                    <p className="text-sm text-slate-600">
                      Ověřeno {search.data.summary.verifiedRooms} z {search.data.summary.matchingRooms}{' '}
                      místností odpovídajících požadavkům.
                    </p>
                    {search.data.summary.unverifiedRooms > 0 && (
                      <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                        U {search.data.summary.unverifiedRooms} místností chybí ověřený rozvrh. Nelze je
                        nabídnout jako volné.
                      </p>
                    )}
                    {candidates.length === 0 && (
                      <p role="status">
                        {search.data.summary.matchingRooms === 0
                          ? 'Žádná aktivní místnost nesplňuje požadovanou kapacitu a filtry.'
                          : search.data.summary.verifiedRooms === 0
                            ? 'Pro tento termín chybí ověřený rozvrh. Zvolte jiný čas nebo budovu.'
                            : 'V ověřených místnostech není celý termín volný. Zvolte jiný čas nebo budovu.'}
                      </p>
                    )}
                    {candidates.map((item) => (
                      <label
                        key={item.room.id}
                        className={`block cursor-pointer rounded-lg border p-4 ${roomId === item.room.id ? 'border-brand-600 bg-brand-50' : 'border-slate-200'}`}
                      >
                        <span className="flex items-center gap-3">
                          <input type="radio" value={item.room.id} {...register('roomId')} />
                          <span className="font-semibold">
                            {item.room.buildingCode} / {item.room.code}
                          </span>
                          <Badge>{item.room.capacity} míst</Badge>
                        </span>
                        <span className="mt-2 block text-sm text-slate-600">
                          {item.room.type} · {item.room.features.join(', ') || 'Bez evidovaného vybavení'} ·{' '}
                          {item.room.requiresApproval
                            ? 'Vyžaduje schválení správce'
                            : 'Automatické potvrzení po kontrole'}
                        </span>
                      </label>
                    ))}
                    {search.data.summary.availableRooms > search.data.items.length && (
                      <p className="text-sm text-slate-500">
                        Zobrazeno {candidates.length} možností. Pro další místnosti upřesněte budovu.
                      </p>
                    )}
                  </>
                )}
              </div>
            )}
            {step === 3 && selected && eventInput && searchInput && (
              <div className="space-y-4">
                <dl className="grid gap-2 text-sm sm:grid-cols-[10rem_1fr]">
                  <dt className="text-slate-500">Název</dt>
                  <dd>{eventInput.title}</dd>
                  <dt className="text-slate-500">Popis</dt>
                  <dd className="whitespace-pre-wrap">{eventInput.description || 'Bez popisu'}</dd>
                  <dt className="text-slate-500">Viditelnost</dt>
                  <dd>
                    {eventInput.audienceGroupId
                      ? (groups.data?.find(({ id }) => id === eventInput.audienceGroupId)?.name ??
                        'Vybraná skupina')
                      : visibilityLabels[eventInput.visibility]}
                  </dd>
                  <dt className="text-slate-500">Termín</dt>
                  <dd>
                    {formatPrague(searchInput.windowStart)} až {formatPrague(searchInput.windowEnd)}
                  </dd>
                  <dt className="text-slate-500">Místnost</dt>
                  <dd>
                    {selected.room.buildingCode} / {selected.room.code} · {selected.room.capacity} míst
                  </dd>
                  <dt className="text-slate-500">Účastníci / limit</dt>
                  <dd>
                    {eventInput.expectedAttendees} /{' '}
                    {eventInput.capacityLimit ?? eventInput.expectedAttendees}
                  </dd>
                  <dt className="text-slate-500">Schválení</dt>
                  <dd>
                    {selected.room.requiresApproval
                      ? 'Čeká na správce (PENDING)'
                      : 'Automatické potvrzení po kontrole (CONFIRMED)'}
                  </dd>
                </dl>
                <CoverageNotice coverage={selected.coverage} />
                <OccupancyTimeline
                  items={selected.occupancy}
                  from={searchInput.windowStart}
                  to={searchInput.windowEnd}
                  verified={selected.coverage.verified}
                />
                <p className="text-sm text-slate-600">
                  Vznikne koncept akce. Dostupnost se znovu ověří při rezervaci; tento souhrn místnost
                  neblokuje.
                </p>
                {check &&
                  (check.ok && check.conflicts.length === 0 ? (
                    <p role="status" className="text-emerald-800">
                      Kontrola konfliktů prošla.
                    </p>
                  ) : (
                    <div role="alert" className="rounded-lg bg-rose-50 p-3 text-rose-800">
                      <p className="font-medium">Termín nelze rezervovat.</p>
                      <ul>
                        {check.conflicts.map((item, index) => (
                          <li key={index}>{item.message}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    void run(async (assertActive) => {
                      await recheck(assertActive);
                    })
                  }
                >
                  Znovu ověřit konflikty
                </Button>
              </div>
            )}
          </Card>
          {message && (
            <p role="alert" className="rounded-lg bg-rose-50 p-3 text-rose-800">
              {message}
            </p>
          )}
          <div className="flex items-center justify-between gap-3">
            <Button
              type="button"
              variant="outline"
              disabled={step === 0}
              onClick={() => {
                setStep(useSelection && step === 3 ? 0 : step - 1);
                setCheck(null);
                setMessage(null);
              }}
            >
              Zpět
            </Button>
            <Button
              type="submit"
              disabled={
                step === 2
                  ? searching || !selected
                  : step === 3
                    ? !check?.ok || check.conflicts.length > 0
                    : false
              }
            >
              {busy
                ? progress
                : step === 3
                  ? savedEvent
                    ? 'Dokončit rezervaci konceptu'
                    : 'Vytvořit akci a rezervaci'
                  : 'Pokračovat'}
            </Button>
          </div>
        </fieldset>
      </form>
      {busy && (
        <p role="status" aria-live="polite">
          {progress}
        </p>
      )}
    </div>
  );
}

function Field({
  label,
  id,
  error,
  children,
}: {
  label: string;
  id: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">
        {label}
      </label>
      {children}
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1 text-sm text-rose-700">
          {error}
        </p>
      )}
    </div>
  );
}
