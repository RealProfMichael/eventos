import { Bot, Plus, Send, Square, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/auth';
import { useAiChat } from './useAiChat';
import { ChatToolResultView } from './ChatToolResult';
import { DraftProposalCard } from './DraftProposalCard';

/** Keyed by the authenticated owner: switching accounts cannot retain another user's transcript. */
export function AiChatPanel({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  return user ? <ChatSession key={user.id} account={user.id} onClose={onClose} /> : null;
}

function ChatSession({ onClose, account }: { onClose: () => void; account: string }) {
  const chat = useAiChat();
  const [draft, setDraft] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  useEffect(() => {
    input.current?.focus();
  }, []);
  useEffect(() => {
    if (follow.current && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [chat.messages, chat.busy]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (chat.busy || !draft.trim()) return;
    follow.current = true;
    void chat.send(draft);
    setDraft('');
    input.current?.focus();
  }
  function reset() {
    chat.reset();
    setDraft('');
    follow.current = true;
    input.current?.focus();
  }
  function close() {
    chat.stop();
    onClose();
  }

  return (
    <aside
      aria-label="AI asistent"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          close();
        }
      }}
      className="fixed inset-y-0 right-0 z-20 flex w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-lg xl:static xl:w-112 xl:shrink-0 xl:shadow-none"
    >
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
        <h2 className="flex items-center gap-2 font-medium">
          <Bot className="h-5 w-5 text-brand-600" /> AI asistent
        </h2>
        <div className="flex gap-1">
          <Button
            variant="ghost"
            size="icon"
            onClick={reset}
            aria-label="Nový rozhovor"
            title="Nový rozhovor"
          >
            <Plus className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="icon" onClick={close} aria-label="Zavřít AI asistenta">
            <X className="h-4 w-4" />
          </Button>
        </div>
      </header>
      {import.meta.env.VITE_USE_MOCKS === 'true' && (
        <p className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
          Ukázkový režim: odpovědi používají testovací data.
        </p>
      )}
      <div
        ref={log}
        role="log"
        aria-label="Zprávy rozhovoru"
        aria-live="polite"
        aria-busy={chat.busy}
        onScroll={() => {
          const node = log.current;
          if (node) follow.current = node.scrollHeight - node.scrollTop - node.clientHeight < 80;
        }}
        className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 text-sm"
      >
        {chat.messages.length === 0 && (
          <div className="rounded-lg bg-slate-100 p-3">
            <p>Pomohu vyhledat akce, najít volný prostor a připravit rezervaci k potvrzení.</p>
            <p className="mt-2 text-slate-600">
              Napište mi, co plánujete. Místnost, termín a počet lidí můžete upřesnit v další zprávě.
            </p>
          </div>
        )}
        {chat.messages.map((message) => (
          <article
            key={message.id}
            aria-label={message.role === 'user' ? 'Tvoje zpráva' : 'Odpověď asistenta'}
            className={`min-w-0 space-y-2 rounded-xl p-3 ${message.role === 'user' ? 'ml-6 bg-brand-50' : 'bg-slate-50'}`}
          >
            <p className="text-xs font-medium text-slate-500">
              {message.role === 'user' ? 'Ty' : 'Asistent'}
            </p>
            {message.text && (
              <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{message.text}</p>
            )}
            {message.tools.map((tool, i) => (
              <ChatToolResultView key={`${tool.name}/${i}`} tool={tool} />
            ))}
            {message.action && (
              <DraftProposalCard key={message.action.id} proposal={message.action} account={account} />
            )}
            {message.error && (
              <p role="alert" className="break-words text-red-700">
                {message.error}
              </p>
            )}
            {message.outcome === 'cancelled' && (
              <p className="text-xs text-slate-600">Odpověď byla přerušena a není úplná.</p>
            )}
            {message.outcome === 'streaming' && !message.text && (
              <p className="text-slate-500">Zjišťuji odpověď…</p>
            )}
          </article>
        ))}
      </div>
      <form onSubmit={submit} className="shrink-0 space-y-2 border-t border-slate-200 p-3">
        {chat.busy && (
          <p role="status" className="text-xs text-slate-500">
            Asistent odpovídá…
          </p>
        )}
        {chat.error && (
          <p role="alert" className="text-sm text-red-700">
            {chat.error}
          </p>
        )}
        <label htmlFor="ai-chat-message" className="text-sm font-medium">
          Zpráva asistentovi
        </label>
        <textarea
          autoComplete="off"
          spellCheck={false}
          ref={input}
          id="ai-chat-message"
          rows={3}
          maxLength={4000}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Napiš zprávu…"
          aria-describedby="ai-chat-help"
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
          className="block w-full resize-none rounded-lg border border-slate-300 p-3 text-sm focus-visible:outline-brand-500"
        />
        <div className="flex items-center justify-between gap-2">
          <span id="ai-chat-help" className="text-xs text-slate-500">
            Enter odešle · Shift+Enter nový řádek
          </span>
          {chat.busy ? (
            <Button type="button" size="sm" variant="outline" onClick={chat.stop}>
              <Square className="h-3 w-3" /> Zastavit
            </Button>
          ) : (
            <Button type="submit" size="sm" disabled={!draft.trim()}>
              <Send className="h-3 w-3" /> Odeslat
            </Button>
          )}
        </div>
        <p className="text-xs text-slate-500">
          Odpovědi AI mohou obsahovat chyby. Rozhodující jsou ověřené výsledky nástrojů.
        </p>
      </form>
    </aside>
  );
}
