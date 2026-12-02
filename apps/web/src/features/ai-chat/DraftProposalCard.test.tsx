// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { AiActionSchema } from '@eventos/shared';
import { DraftProposalCard } from './DraftProposalCard';

afterEach(cleanup);
function show(operation: unknown) {
  const proposal = AiActionSchema.parse({
    id: 'proposal',
    status: 'PROPOSED',
    operation,
    expiresAt: '2027-01-03T12:00:00Z',
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <DraftProposalCard proposal={proposal} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
describe('shared confirmation capability in the chat card', () => {
  it('keeps the existing concept confirmation controls', () => {
    show({ kind: 'CREATE_EVENT', input: { title: 'Koncept', expectedAttendees: 20 } });
    expect(screen.getByRole('button', { name: 'Potvrdit koncept' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Zrušit návrh' })).toBeDefined();
  });
  it('explains a proposal-only operation without exposing confirmation controls', () => {
    show({ kind: 'REGISTER_FOR_EVENT', eventId: 'event' });
    expect(screen.getByRole('status').textContent).toContain('zatím nelze potvrdit');
    expect(screen.queryAllByRole('button')).toEqual([]);
  });
});
