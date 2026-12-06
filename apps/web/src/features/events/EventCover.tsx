import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DEFAULT_IMAGE_POSITION,
  EVENT_IMAGE_MAX_BYTES,
  EventImageSchema,
  type EventImage,
  type EventImagePosition,
} from '@eventos/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/primitives';
import { api } from '@/lib/api';

const coverKey = (eventId: string) => ['events', 'cover', eventId];
const coverPath = (eventId: string) => `/events/${encodeURIComponent(eventId)}/image`;

function useCover(eventId: string, enabled = true) {
  return useQuery({
    queryKey: coverKey(eventId),
    queryFn: async () => EventImageSchema.parse(await api.get(coverPath(eventId))),
    staleTime: 60_000,
    retry: false,
    enabled,
  });
}
const coverSrc = ({ contentType, base64 }: EventImage) => `data:${contentType};base64,${base64}`;
const objectPosition = ({ x, y }: EventImagePosition) => `${x}% ${y}%`;

export function EventCover({ eventId, className }: { eventId: string; className: string }) {
  const { data } = useCover(eventId);
  if (!data) return null;
  return (
    <img
      alt=""
      loading="lazy"
      decoding="async"
      className={className}
      style={{ objectPosition: objectPosition(data.position) }}
      src={coverSrc(data)}
    />
  );
}

type ImageChange = { file?: File; position: EventImagePosition } | 'remove';
const clamp = (value: number) => Math.min(100, Math.max(0, Math.round(value)));

export function ManageEventCover({ eventId, hasImage }: { eventId: string; hasImage: boolean }) {
  const queryClient = useQueryClient();
  const cover = useCover(eventId, hasImage);
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState('');
  const [draft, setDraft] = useState<EventImagePosition>();
  const [error, setError] = useState('');
  const form = useRef<HTMLFormElement>(null);
  const drag = useRef<{ pointer: number; x: number; y: number; position: EventImagePosition }>(null);
  const position = draft ?? cover.data?.position ?? DEFAULT_IMAGE_POSITION;
  const src = file ? preview : hasImage && cover.data ? coverSrc(cover.data) : '';
  const positionEdited = draft && (draft.x !== cover.data?.position.x || draft.y !== cover.data?.position.y);
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const change = useMutation({
    mutationFn: async (input: ImageChange) => {
      const path = coverPath(eventId);
      if (input === 'remove') return api.delete(path);
      if (!input.file) return api.patch(path, input.position);
      const data = new FormData();
      data.set('image', input.file);
      data.set('x', String(input.position.x));
      data.set('y', String(input.position.y));
      return api.post(path, data);
    },
    onSuccess: async (_result, input) => {
      if (input !== 'remove' && !input.file) {
        queryClient.setQueryData<EventImage>(
          coverKey(eventId),
          (data) => data && { ...data, position: input.position },
        );
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['events'] }),
        queryClient.invalidateQueries({ queryKey: ['audit'] }),
      ]);
      setFile(undefined);
      setPreview('');
      setDraft(undefined);
      form.current?.reset();
    },
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (change.isPending || (!file && !positionEdited)) return;
    setError('');
    change.mutate({ file, position });
  }
  return (
    <details className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
      <summary className="cursor-pointer font-medium">
        {hasImage ? 'Upravit náhledový obrázek' : 'Přidat náhledový obrázek'}
      </summary>
      <form ref={form} onSubmit={submit} autoComplete="off" className="space-y-3">
        <label className="block text-sm font-medium">
          Náhledový obrázek
          <Input
            className="mt-1 max-w-full py-2"
            name="image"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(event) => {
              change.reset();
              setError('');
              const picked = event.currentTarget.files?.[0];
              if (picked && (!picked.size || picked.size > EVENT_IMAGE_MAX_BYTES)) {
                event.currentTarget.value = '';
                setError('Vyberte obrázek JPG, PNG nebo WebP do 1 MB.');
                return;
              }
              setPreview('');
              setFile(picked);
              setDraft(picked ? DEFAULT_IMAGE_POSITION : undefined);
            }}
          />
        </label>
        {src && (
          <fieldset className="space-y-3" disabled={change.isPending}>
            <legend className="text-sm font-medium">Výřez náhledu</legend>
            <img
              src={src}
              alt="Ukázka výřezu"
              draggable={false}
              className="aspect-video w-full max-w-lg cursor-grab touch-none rounded-lg object-cover active:cursor-grabbing"
              style={{ objectPosition: objectPosition(position) }}
              onPointerDown={(event) => {
                if (change.isPending || event.button !== 0) return;
                event.currentTarget.setPointerCapture(event.pointerId);
                drag.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, position };
              }}
              onPointerMove={(event) => {
                const state = drag.current;
                if (!state || state.pointer !== event.pointerId) return;
                const { width, height } = event.currentTarget.getBoundingClientRect();
                setDraft({
                  x: clamp(state.position.x - ((event.clientX - state.x) / width) * 100),
                  y: clamp(state.position.y - ((event.clientY - state.y) / height) * 100),
                });
              }}
              onLostPointerCapture={() => {
                drag.current = null;
              }}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm">
                Vodorovně
                <input
                  className="block w-full"
                  type="range"
                  min={0}
                  max={100}
                  value={position.x}
                  onChange={(event) => setDraft({ ...position, x: event.currentTarget.valueAsNumber })}
                />
              </label>
              <label className="text-sm">
                Svisle
                <input
                  className="block w-full"
                  type="range"
                  min={0}
                  max={100}
                  value={position.y}
                  onChange={(event) => setDraft({ ...position, y: event.currentTarget.valueAsNumber })}
                />
              </label>
            </div>
            <Button type="button" size="sm" variant="ghost" onClick={() => setDraft(DEFAULT_IMAGE_POSITION)}>
              Vycentrovat
            </Button>
          </fieldset>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={change.isPending || (!file && !positionEdited)}>
            {file ? 'Uložit obrázek' : hasImage ? 'Uložit výřez' : 'Nahrát obrázek'}
          </Button>
          {hasImage && (
            <Button
              type="button"
              variant="outline"
              disabled={change.isPending}
              onClick={() => {
                setError('');
                change.mutate('remove');
              }}
            >
              Odebrat obrázek
            </Button>
          )}
        </div>
      </form>
      <p className="text-xs text-slate-500">JPG, PNG nebo WebP do 1 MB.</p>
      {(error || change.error || cover.error) && (
        <p role="alert" className="text-sm text-rose-800">
          {error || change.error?.message || 'Náhled se nepodařilo načíst.'}
        </p>
      )}
      {change.isSuccess && (
        <p role="status" className="text-sm">
          Náhled byl upraven.
        </p>
      )}
    </details>
  );
}
