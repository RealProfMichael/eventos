import {
  ChangePasswordSchema,
  LoginRequestSchema,
  LoginResponseSchema,
  RegisterRequestSchema,
  UserSchema,
} from '@eventos/shared';
import { http, HttpResponse } from 'msw';
import { expireMockSessions, mockToken, mockUser, users } from './data';

export const mockPasswords = new Map(users.map((user) => [user.email, 'eventos123']));
const invalidInput = () => HttpResponse.json({ statusCode: 400, message: 'Neplatný vstup' }, { status: 400 });

export const unauthorized = () =>
  HttpResponse.json({ statusCode: 401, message: 'Nesprávný účet nebo přihlašovací token' }, { status: 401 });
export const authHandlers = [
  http.post('*/api/auth/password/forgot', () =>
    HttpResponse.json(
      { statusCode: 503, message: 'Obnova hesla e-mailem je dostupná po připojení k API.' },
      { status: 503 },
    ),
  ),
  http.post('*/api/auth/password/reset', () =>
    HttpResponse.json(
      { statusCode: 503, message: 'Obnova hesla e-mailem je dostupná po připojení k API.' },
      { status: 503 },
    ),
  ),
  http.post('*/api/auth/login', async ({ request }) => {
    const body = LoginRequestSchema.safeParse(await request.json());
    if (!body.success) return invalidInput();
    const email = body.data.email.toLowerCase();
    const user = users.find((item) => item.email === email);
    if (!user || user.disabledAt || body.data.password !== mockPasswords.get(email)) return unauthorized();
    return HttpResponse.json(LoginResponseSchema.parse({ accessToken: mockToken(user.id), user }), {
      status: 201,
    });
  }),
  http.post('*/api/auth/register', async ({ request }) => {
    const body = RegisterRequestSchema.safeParse(await request.json());
    if (!body.success) return invalidInput();
    const email = body.data.email.toLowerCase();
    if (users.some((item) => item.email === email)) {
      return HttpResponse.json(
        { statusCode: 409, message: 'Účet s tímto e-mailem už existuje' },
        { status: 409 },
      );
    }
    const user = { id: `reg-${users.length + 1}`, email, name: body.data.name, role: 'MEMBER' as const };
    users.push(user);
    mockPasswords.set(email, body.data.password);
    return HttpResponse.json(LoginResponseSchema.parse({ accessToken: mockToken(user.id), user }), {
      status: 201,
    });
  }),
  http.get('*/api/auth/me', ({ request }) => {
    const user = mockUser(request);
    return user ? HttpResponse.json(user) : unauthorized();
  }),
  http.post('*/api/auth/password', async ({ request }) => {
    const user = mockUser(request);
    if (!user) return unauthorized();
    const body = ChangePasswordSchema.safeParse(await request.json());
    if (!body.success) return invalidInput();
    if (body.data.currentPassword !== mockPasswords.get(user.email)) {
      return HttpResponse.json({ statusCode: 400, message: 'Současné heslo není správné' }, { status: 400 });
    }
    mockPasswords.set(user.email, body.data.newPassword);
    expireMockSessions(user.id);
    return HttpResponse.json(UserSchema.parse(user), { status: 200 });
  }),
];
