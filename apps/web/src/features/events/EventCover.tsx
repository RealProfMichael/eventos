import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { EVENT_IMAGE_MAX_BYTES, EventImageSchema } from '@eventos/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/primitives';
import { api } from '@/lib/api';

const coverKey = (eventId: string) => ['events', 'cover', eventId];
const coverPath = (eventId: string) => `/events/${encodeURIComponent(eventId)}/image`;

export function EventCover({ eventId, className }: { eventId: string; className: string }) {
  const cover = useQuery({
    queryKey: coverKey(eventId),
    queryFn: async () => EventImageSchema.parse(await api.get(coverPath(eventId))),
    staleTime: 60_000,
    retry: false,
  });
  if (!cover.data) return null;
  return (
    <img
      alt=""
      loading="lazy"
      decoding="async"
      className={className}
      src={`data:${cover.data.contentType};base64,${cover.data.base64}`}
    />
  );
}

export function ManageEventCover({ eventId, hasImage }: { eventId: string; hasImage: boolean }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState('');
  const change = useMutation({
    mutationFn: async (file: File | null) => {
      const path = coverPath(eventId);
      if (!file) return api.delete(path);
      const data = new FormData();
      data.set('image', file);
      return api.post(path, data);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['events'] }),
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const file = new FormData(form).get('image');
    change.reset();
    setError('');
    if (!(file instanceof File) || !file.size || file.size > EVENT_IMAGE_MAX_BYTES) {
      setError('Vyberte obrázek ve formátu JPG, PNG nebo WebP do 1 MB.');
      return;
    }
    change.mutate(file, { onSuccess: () => form.reset() });
  }
  return (
    <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-4">
      <form onSubmit={submit} autoComplete="off" className="flex flex-wrap items-end gap-3">
        <label className="block text-sm font-medium">
          Náhledový obrázek
          <Input
            className="mt-1 max-w-full py-2"
            name="image"
            type="file"
            accept="image/jpeg,image/png,image/webp"
          />
        </label>
        <Button type="submit" disabled={change.isPending}>
          {hasImage ? 'Nahradit obrázek' : 'Nahrát obrázek'}
        </Button>
        {hasImage && (
          <Button
            type="button"
            variant="outline"
            disabled={change.isPending}
            onClick={() => {
              setError('');
              change.mutate(null);
            }}
          >
            Odebrat obrázek
          </Button>
        )}
      </form>
      <p className="text-xs text-slate-500">JPG, PNG nebo WebP do 1 MB.</p>
      {(error || change.error) && (
        <p role="alert" className="text-sm text-rose-800">
          {error || change.error?.message}
        </p>
      )}
      {change.isSuccess && (
        <p role="status" className="text-sm">
          Náhled byl upraven.
        </p>
      )}
    </div>
  );
}
