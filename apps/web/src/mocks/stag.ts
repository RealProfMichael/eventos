import { http, HttpResponse } from 'msw';
import {
  StagSyncAcceptedSchema,
  StagSyncRequestSchema,
  StagSyncRunSchema,
  StagSyncRunsQuerySchema,
  type StagSyncRun,
} from '@eventos/shared';
import { mockUser } from './data';
import { unauthorized } from './auth';

const runs: StagSyncRun[] = [];
const invalid = () => HttpResponse.json({ statusCode: 400, message: 'Neplatný vstup' }, { status: 400 });
function access(request: Request) {
  const user = mockUser(request);
  if (!user) return unauthorized();
  if (user.role !== 'ADMIN')
    return HttpResponse.json({ statusCode: 403, message: 'Pouze ADMIN' }, { status: 403 });
}
/** Contract-backed failure simulation; a frontend mock never imports real data or creates LIVE coverage. */
export const stagHandlers = [
  http.post('*/api/admin/stag/sync', async ({ request }) => {
    const denied = access(request);
    if (denied) return denied;
    let body;
    try {
      body = StagSyncRequestSchema.safeParse(await request.json());
    } catch {
      return invalid();
    }
    if (!body.success) return invalid();
    if (runs.some((run) => run.status === 'running'))
      return HttpResponse.json({ statusCode: 409, message: 'Synchronizace již běží.' }, { status: 409 });
    const run = StagSyncRunSchema.parse({
      id: crypto.randomUUID(),
      kind: body.data.kind,
      status: 'running',
      startedAt: new Date().toISOString(),
      finishedAt: null,
      error: null,
      stats: { mock: true, input: body.data },
    });
    runs.unshift(run);
    runs.splice(100);
    setTimeout(() => {
      run.status = 'failed';
      run.finishedAt = new Date().toISOString();
      run.error = 'MOCK_NO_LIVE_IMPORT';
    }, 25);
    return HttpResponse.json(StagSyncAcceptedSchema.parse({ runId: run.id }), { status: 202 });
  }),
  http.get('*/api/admin/stag/runs', ({ request }) => {
    const denied = access(request);
    if (denied) return denied;
    const query = StagSyncRunsQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!query.success) return invalid();
    return HttpResponse.json(StagSyncRunSchema.array().parse(runs.slice(0, query.data.limit)));
  }),
];
