import { Construction } from 'lucide-react';
import { Card, PageHeader } from './ui/primitives';

interface PlaceholderProps {
  title: string;
  useCase?: string;
  workPackages: string[];
  description: string;
  todo?: string[];
}

/**
 * Zástupná stránka – ukazuje, který pracovní balíček (WP) ji má dokončit.
 * Kdo si WP vezme, nahradí obsah souboru skutečnou implementací.
 */
export function Placeholder({ title, useCase, workPackages, description, todo }: PlaceholderProps) {
  return (
    <div>
      <PageHeader title={title} description={description} />
      <Card className="border-dashed">
        <div className="flex items-start gap-4">
          <Construction className="mt-1 h-6 w-6 shrink-0 text-amber-500" />
          <div className="space-y-2 text-sm">
            <p className="font-medium">
              Zatím neimplementováno{useCase ? ` (${useCase})` : ''} – pracovní balíčky:{' '}
              {workPackages.map((wp) => (
                <code key={wp} className="mr-1 rounded bg-amber-50 px-1.5 py-0.5 text-amber-800">
                  {wp}
                </code>
              ))}
            </p>
            {todo && (
              <ul className="list-disc space-y-1 pl-5 text-slate-600">
                {todo.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            )}
            <p className="text-slate-500">Detaily viz docs/ROADMAP.md a GitHub Issues.</p>
          </div>
        </div>
      </Card>
    </div>
  );
}
