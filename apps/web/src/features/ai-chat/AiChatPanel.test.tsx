// @vitest-environment jsdom
import { StrictMode } from 'react';
import { MemoryRouter } from 'react-router';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tokenStorage } from '@/lib/api';
import { AiChatPanel } from './AiChatPanel';
import { AppLayout } from '@/app/AppLayout';

vi.mock('@/lib/notifications', () => ({ useNotificationInbox: () => ({ data: [] }) }));

const session = vi.hoisted(() => ({ user: { id: 'A' } as { id: string } | null }));
vi.mock('@/lib/auth', () => ({
  useAuth: () => ({
    user: session.user ? { ...session.user, name: 'Tester', role: 'ORGANIZER' } : null,
    loading: false,
    notice: null,
    hasRole: () => true,
    logout: () => undefined,
  }),
}));
const id = '11111111-1111-4111-8111-111111111111';
const frame = (event: unknown) => `data: ${JSON.stringify(event)}\n\n`;
function reply(events: unknown[]) {
  return new Response(events.map(frame).join(''), { headers: { 'Content-Type': 'text/event-stream' } });
}
function panel(onClose = vi.fn()) {
  return (
    <StrictMode>
      <MemoryRouter>
        <AiChatPanel onClose={onClose} />
      </MemoryRouter>
    </StrictMode>
  );
}
function send(message: string) {
  fireEvent.change(screen.getByLabelText('Zpráva asistentovi'), { target: { value: message } });
  fireEvent.click(screen.getByRole('button', { name: 'Odeslat' }));
}
beforeEach(() => {
  session.user = { id: 'A' };
  tokenStorage.set('user-A-token');
});
afterEach(() => {
  cleanup();
  tokenStorage.clear();
  vi.unstubAllGlobals();
});

describe('AI chat panel', () => {
  it('restores keyboard focus to the layout launcher after closing in StrictMode', async () => {
    render(
      <StrictMode>
        <MemoryRouter>
          <AppLayout />
        </MemoryRouter>
      </StrictMode>,
    );
    const launcher = screen.getByRole('button', { name: 'AI asistent' });
    launcher.focus();
    fireEvent.click(launcher);
    expect(document.activeElement).toBe(screen.getByLabelText('Zpráva asistentovi'));
    fireEvent.click(screen.getByRole('button', { name: 'Zavřít AI asistenta' }));
    await waitFor(() => expect(document.activeElement).toBe(launcher));
  });
  it('sends keyboard input and renders model text safely with tool results', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        reply([
          {
            type: 'tool',
            name: 'list_buildings',
            result: [
              { id: 'J', code: 'J', name: 'Budova J', address: null, lat: null, lng: null, source: 'STAG' },
            ],
          },
          { type: 'text', delta: '<img src=x onerror=alert(1)>' },
          { type: 'done', conversationId: id },
        ]),
      ),
    );
    const { container } = render(panel());
    expect((screen.getByRole('button', { name: 'Odeslat' }) as HTMLButtonElement).disabled).toBe(true);
    const input = screen.getByLabelText('Zpráva asistentovi');
    expect(document.activeElement).toBe(input);
    fireEvent.change(input, { target: { value: 'Budovy?' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await screen.findByText('<img src=x onerror=alert(1)>');
    expect(container.querySelector('img')).toBeNull();
    fireEvent.click(screen.getByText('Přehled budov'));
    expect(screen.getByText('J – Fakulta informatiky a managementu')).toBeTruthy();
    await waitFor(() => expect(screen.queryByText('Asistent odpovídá…')).toBeNull());
  });

  it('stops a partial response and starts a new conversation without stale history', async () => {
    const cancelled = vi.fn();
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(frame({ type: 'text', delta: 'Rozpracovaná odpověď' })));
      },
      cancel: cancelled,
    });
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(new Response(body, { headers: { 'content-type': 'text/event-stream' } }))
      .mockResolvedValueOnce(
        reply([
          { type: 'text', delta: 'Nová odpověď' },
          { type: 'done', conversationId: id },
        ]),
      );
    vi.stubGlobal('fetch', fetcher);
    render(panel());
    send('První zpráva');
    await screen.findByText('Rozpracovaná odpověď');
    fireEvent.click(screen.getByRole('button', { name: 'Zastavit' }));
    await screen.findByText('Odpověď byla přerušena a není úplná.');
    expect(cancelled).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Nový rozhovor' }));
    expect(screen.queryByText('Rozpracovaná odpověď')).toBeNull();
    send('Nová zpráva');
    await screen.findByText('Nová odpověď');
    expect(JSON.parse(fetcher.mock.calls[1][1].body)).toEqual({ message: 'Nová zpráva' });
  });

  it('shows an HTTP configuration error and enables another attempt', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('secret upstream details', { status: 503 })),
    );
    render(panel());
    send('Budovy?');
    expect((await screen.findByRole('alert')).textContent).toContain('AI zatím není dostupná');
    expect(document.body.textContent).not.toContain('secret upstream');
    fireEvent.change(screen.getByLabelText('Zpráva asistentovi'), { target: { value: 'Znovu' } });
    expect((screen.getByRole('button', { name: 'Odeslat' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('clears the transcript and aborts work on account change', async () => {
    const cancelled = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(
                new TextEncoder().encode(frame({ type: 'text', delta: 'Soukromá odpověď A' })),
              );
            },
            cancel: cancelled,
          }),
          { headers: { 'content-type': 'text/event-stream' } },
        ),
      ),
    );
    const { rerender } = render(panel());
    send('Soukromý dotaz A');
    await screen.findByText('Soukromá odpověď A');
    session.user = { id: 'B' };
    tokenStorage.set('user-B-token');
    rerender(panel());
    expect(screen.queryByText('Soukromá odpověď A')).toBeNull();
    expect(screen.queryByText('Soukromý dotaz A')).toBeNull();
    await waitFor(() => expect(cancelled).toHaveBeenCalledOnce());
  });

  it('closes with Escape and does not send Shift+Enter', () => {
    const onClose = vi.fn();
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    render(panel(onClose));
    const input = screen.getByLabelText('Zpráva asistentovi');
    fireEvent.change(input, { target: { value: 'Dotaz' } });
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: true });
    expect(fetcher).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledOnce();
  });
});
