import { Bot, X } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * UC7 – AI asistent (postranní panel).
 * TODO(WP-A-12): streaming chat přes POST /api/ai/chat (useChat z @ai-sdk/react), zobrazení volaných nástrojů
 * TODO(WP-A-21): potvrzovací karty pro zápisové akce (vytvořit/změnit rezervaci)
 */
export function AiChatPanel({ onClose }: { onClose: () => void }) {
  return (
    <aside
      aria-label="AI asistent"
      className="fixed inset-y-0 right-0 z-20 flex w-full max-w-96 flex-col border-l border-slate-200 bg-white shadow-lg xl:static xl:shrink-0 xl:shadow-none"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <div className="flex items-center gap-2 font-medium">
          <Bot className="h-5 w-5 text-brand-600" /> AI asistent
        </div>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label="Zavřít">
          <X className="h-4 w-4" />
        </Button>
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto p-4 text-sm">
        <div className="rounded-lg bg-slate-100 p-3">
          Ahoj! Zkus třeba: <em>„Potřebuji ve středu mezi 13:00 a 16:00 místnost pro 50 lidí.“</em>
        </div>
        <div className="rounded-lg border border-dashed border-amber-300 bg-amber-50 p-3 text-amber-800">
          Chat zatím není napojený – <code>WP-A-11</code>, <code>WP-A-12</code>.
        </div>
      </div>
      <div className="border-t border-slate-200 p-3">
        <input
          disabled
          placeholder="Napiš zprávu…"
          className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm disabled:bg-slate-50"
        />
      </div>
    </aside>
  );
}
