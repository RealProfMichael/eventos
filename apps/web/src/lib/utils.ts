import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Spojí Tailwind třídy a vyřeší konflikty (vzor shadcn/ui). */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const dateTimeFmt = new Intl.DateTimeFormat('cs-CZ', {
  timeZone: 'Europe/Prague',
  dateStyle: 'medium',
  timeStyle: 'short',
});

/** ISO (UTC) → "18. 11. 2026 13:00" v pražském čase. */
export function formatDateTime(iso: string) {
  return dateTimeFmt.format(new Date(iso));
}
