import { lazy, Suspense } from 'react';
const Content = lazy(() =>
  import('./SearchPageContent').then((module) => ({ default: module.SearchPageContent })),
);
export function SearchPage() {
  return (
    <Suspense fallback={<p role="status">Načítám vyhledávání…</p>}>
      <Content />
    </Suspense>
  );
}
