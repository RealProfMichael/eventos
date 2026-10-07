import { LoginRequestSchema, LoginResponseSchema } from '@eventos/shared';
import { http, HttpResponse } from 'msw';
import { mockUser, users } from './data';

export const unauthorized = () =>
  HttpResponse.json({ statusCode: 401, message: 'Nesprávný účet nebo přihlašovací token' }, { status: 401 });
export const authHandlers = [
  http.post('*/api/auth/login', async ({ request }) => {
    const body = LoginRequestSchema.safeParse(await request.json());
    if (!body.success)
      return HttpResponse.json({ statusCode: 400, message: 'Neplatný vstup' }, { status: 400 });
    const user = users.find((item) => item.email === body.data.email.toLowerCase());
    if (!user || body.data.password !== 'eventos123') return unauthorized();
    return HttpResponse.json(LoginResponseSchema.parse({ accessToken: `mock.${user.id}`, user }), {
      status: 201,
    });
  }),
  http.get('*/api/auth/me', ({ request }) => {
    const user = mockUser(request);
    return user ? HttpResponse.json(user) : unauthorized();
  }),
];
