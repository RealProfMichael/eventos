import { lazy, Suspense } from 'react';
const Content = lazy(() =>
  import('./RoomDetailContent').then((module) => ({ default: module.RoomDetailContent })),
);
export function RoomDetailPage() {
  return (
    <Suspense fallback={<p role="status">Načítám detail místnosti…</p>}>
      <Content />
    </Suspense>
  );
}
