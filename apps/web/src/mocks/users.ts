import { UpdateUserRoleSchema, UserSchema } from '@eventos/shared';
import { http, HttpResponse } from 'msw';
import { unauthorized } from './auth';
import { mockUser, users } from './data';

function authorize(request: Request) {
  const user = mockUser(request);
  if (!user) return unauthorized();
  if (user.role !== 'ADMIN')
    return HttpResponse.json({ statusCode: 403, message: 'Na tuto akci nemáte oprávnění' }, { status: 403 });
}

export const userHandlers = [
  http.get('*/api/users', ({ request }) => {
    const error = authorize(request);
    if (error) return error;
    return HttpResponse.json(
      UserSchema.array().parse(
        [...users].sort((a, b) => (a.email < b.email ? -1 : a.email > b.email ? 1 : 0)),
      ),
    );
  }),
  http.patch('*/api/users/:id', async ({ request, params }) => {
    const error = authorize(request);
    if (error) return error;
    const body = UpdateUserRoleSchema.safeParse(await request.json().catch(() => null));
    if (!body.success)
      return HttpResponse.json({ statusCode: 400, message: 'Neplatný vstup' }, { status: 400 });
    const currentError = authorize(request);
    if (currentError) return currentError;
    if (mockUser(request)?.id === params.id && body.data.role !== 'ADMIN')
      return HttpResponse.json(
        { statusCode: 403, message: 'Vlastní roli ADMIN nelze odebrat' },
        { status: 403 },
      );
    const user = users.find((item) => item.id === params.id);
    if (!user) return HttpResponse.json({ statusCode: 404, message: 'Uživatel nenalezen' }, { status: 404 });
    user.role = body.data.role;
    return HttpResponse.json(UserSchema.parse(user));
  }),
];
