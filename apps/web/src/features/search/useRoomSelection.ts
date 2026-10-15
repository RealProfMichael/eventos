import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { ConflictCheckResultSchema, type RoomSelection } from '@eventos/shared';
import { api } from '@/lib/api';

/** Recheck a selection without reserving it; abandoning the page cancels the handoff. */
export function useRoomSelection() {
  const navigate = useNavigate();
  const mounted = useRef(true),
    inFlight = useRef(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState<string | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  async function submit(build: () => RoomSelection) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      const selection = build();
      const check = ConflictCheckResultSchema.parse(await api.post('/availability/check', selection));
      if (!check.ok) throw new Error(check.conflicts.map((conflict) => conflict.message).join(' '));
      if (mounted.current) navigate('/events/new', { state: { selection } });
    } catch (problem) {
      if (mounted.current) setError(problem instanceof Error ? problem.message : 'Ověření termínu selhalo.');
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  return { submit, busy, error, clearError: () => setError(null) };
}
