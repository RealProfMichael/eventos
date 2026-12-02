import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { CreateEventSchema, EventSchema, type Event, type UpdateEvent } from '@eventos/shared';
import { Button } from '@/components/ui/button';
import { Card, Input } from '@/components/ui/primitives';
import { api, tokenStorage } from '@/lib/api';

const DetailsSchema = CreateEventSchema.pick({ title: true, description: true }).partial();
type Details = Pick<UpdateEvent, 'title' | 'description'>;

export function EventAbout({
  event,
  canEdit,
  onSaved,
}: {
  event: Event;
  canEdit: boolean;
  onSaved: (event: Event) => void;
}) {
  const [original, setOriginal] = useState<{ title: string; description: string }>();
  const [validationError, setValidationError] = useState<{ field: string; message: string }>();
  const [saved, setSaved] = useState(false);
  const update = useMutation({
    mutationFn: async ({ changes, session }: { changes: Details; session: string | null }) => {
      if (tokenStorage.get() !== session) throw new Error('Přihlášený účet se mezitím změnil.');
      return EventSchema.parse(await api.patch(`/events/${encodeURIComponent(event.id)}`, changes));
    },
    onSuccess: (updated, { session }) => {
      if (tokenStorage.get() !== session) return;
      onSaved(updated);
      setOriginal(undefined);
      setSaved(true);
    },
  });

  function submit(form: FormEvent<HTMLFormElement>) {
    form.preventDefault();
    if (!original || !canEdit || update.isPending) return;
    const values = new FormData(form.currentTarget);
    const title = String(values.get('title') ?? '');
    const description = String(values.get('description') ?? '');
    // Send only edited fields so a simultaneous change to the other field is preserved.
    const parsed = DetailsSchema.safeParse({
      ...(title !== original.title && title.trim() !== original.title ? { title } : {}),
      ...(description !== original.description ? { description } : {}),
    });
    update.reset();
    setValidationError(undefined);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      setValidationError({ field: String(issue.path[0]), message: issue.message });
      return;
    }
    if (!Object.keys(parsed.data).length) {
      setOriginal(undefined);
      return;
    }
    update.mutate({ changes: parsed.data, session: tokenStorage.get() });
  }

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">O akci</h2>
        {canEdit && !original && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setSaved(false);
              setOriginal({ title: event.title, description: event.description ?? '' });
            }}
          >
            Upravit akci
          </Button>
        )}
      </div>
      {canEdit && original ? (
        <form
          aria-label="Úprava akce"
          onSubmit={submit}
          autoComplete="off"
          noValidate
          className="mt-3 space-y-3"
        >
          <fieldset disabled={update.isPending} className="space-y-3">
            <label className="block text-sm font-medium">
              Název akce
              <Input
                name="title"
                defaultValue={original.title}
                required
                maxLength={200}
                autoFocus
                aria-invalid={validationError?.field === 'title' || undefined}
              />
            </label>
            <label className="block text-sm font-medium">
              Popis akce
              <textarea
                name="description"
                defaultValue={original.description}
                rows={5}
                maxLength={5000}
                spellCheck={false}
                aria-invalid={validationError?.field === 'description' || undefined}
                className="block w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <Button type="submit">Uložit změny</Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  update.reset();
                  setValidationError(undefined);
                  setOriginal(undefined);
                }}
              >
                Zrušit úpravy
              </Button>
            </div>
          </fieldset>
          {(validationError || update.error) && (
            <p role="alert" className="text-sm text-rose-800">
              {validationError?.message ?? update.error?.message}
            </p>
          )}
        </form>
      ) : (
        <p className="mt-3 whitespace-pre-wrap break-words">
          {event.description || 'Pořadatel zatím nepřidal popis.'}
        </p>
      )}
      {saved && (
        <p role="status" className="mt-3 text-sm text-emerald-800">
          Změny akce byly uloženy.
        </p>
      )}
      <p className="mt-2 text-sm">Plánovaný počet účastníků: {event.expectedAttendees}</p>
    </Card>
  );
}
