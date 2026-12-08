import {
  AdminCreateUserSchema,
  AdminResetPasswordSchema,
  AdminUpdateUserStatusSchema,
  AdminUpdateUserEmailSchema,
  AdminUserSchema,
  AdminUserSearchSchema,
  AdminUserSearchResultSchema,
  CreateEventGroupSchema,
  EventGroupSchema,
  UpdateEventGroupMembershipSchema,
  UpdateUserRoleSchema,
} from '@eventos/shared';
import { http, HttpResponse } from 'msw';
import { mockPasswords, unauthorized } from './auth';
import { expireMockSessions, mockEventGroups, mockUser, users } from './data';
import { recordMockAudit } from './audit-data';
import { mockEvents } from './event-data';

function authorize(request: Request) {
  const user = mockUser(request);
  if (!user) return unauthorized();
  if (user.role !== 'ADMIN')
    return HttpResponse.json({ statusCode: 403, message: 'Na tuto akci nemáte oprávnění' }, { status: 403 });
}

const message = (status: number, message: string) =>
  HttpResponse.json({ statusCode: status, message }, { status });

export const userHandlers = [
  http.get('*/api/event-groups', ({ request }) => {
    const user = mockUser(request);
    if (!user) return unauthorized();
    return HttpResponse.json(
      mockEventGroups.filter(({ id }) => user.role === 'ADMIN' || user.groupIds?.includes(id)),
    );
  }),
  http.post('*/api/event-groups', async ({ request }) => {
    const denied = authorize(request);
    if (denied) return denied;
    const parsed = CreateEventGroupSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return message(400, 'Neplatný název.');
    if (mockEventGroups.some(({ name }) => name.toLowerCase() === parsed.data.name.toLowerCase()))
      return message(409, 'Skupina s tímto názvem už existuje.');
    const group = EventGroupSchema.parse({ ...parsed.data, id: crypto.randomUUID() });
    mockEventGroups.push(group);
    return HttpResponse.json(group, { status: 201 });
  }),
  http.patch('*/api/event-groups/:id', async ({ params, request }) => {
    const denied = authorize(request);
    if (denied) return denied;
    const input = CreateEventGroupSchema.safeParse(await request.json().catch(() => null));
    if (!input.success) return message(400, 'Neplatný název.');
    const group = mockEventGroups.find(({ id }) => id === params.id);
    if (!group) return message(404, 'Skupina nenalezena.');
    const { name } = input.data;
    if (
      mockEventGroups.some(
        (other) => other.id !== group.id && other.name.toLowerCase() === name.toLowerCase(),
      )
    )
      return message(409, 'Skupina s tímto názvem už existuje.');
    group.name = name;
    return HttpResponse.json(group);
  }),
  http.delete('*/api/event-groups/:id', ({ params, request }) => {
    const denied = authorize(request);
    if (denied) return denied;
    const index = mockEventGroups.findIndex(({ id }) => id === params.id);
    if (index < 0) return message(404, 'Skupina nenalezena.');
    if (mockEvents.some(({ audienceGroupId }) => audienceGroupId === params.id))
      return message(409, 'Skupinu používá některá akce nebo její historie. Skupinu můžete přejmenovat.');
    mockEventGroups.splice(index, 1);
    for (const user of users) {
      if (user.groupIds?.includes(String(params.id)))
        user.groupIds = user.groupIds.filter((id) => id !== params.id);
    }
    return HttpResponse.json({ removed: true });
  }),
  http.patch('*/api/users/:id/groups', async ({ params, request }) => {
    const denied = authorize(request);
    if (denied) return denied;
    const user = users.find(({ id }) => id === params.id);
    if (!user) return message(404, 'Uživatel nenalezen.');
    const parsed = UpdateEventGroupMembershipSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return message(400, 'Neplatný vstup.');
    const { groupId, member } = parsed.data;
    if (!mockEventGroups.some(({ id }) => id === groupId)) return message(404, 'Skupina nenalezena.');
    const groups = new Set(user.groupIds);
    if (member) groups.add(groupId);
    else groups.delete(groupId);
    user.groupIds = [...groups];
    return HttpResponse.json(AdminUserSchema.parse(user));
  }),
  http.get('*/api/users/search', ({ request }) => {
    const error = authorize(request);
    if (error) return error;
    const query = AdminUserSearchSchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!query.success) return message(400, 'Neplatný vstup.');
    const { q = '', page, pageSize } = query.data;
    const term = q.toLowerCase();
    const found = users
      .filter((user) => user.name.toLowerCase().includes(term) || user.email.toLowerCase().includes(term))
      .sort((a, b) => a.email.localeCompare(b.email));
    const current = Math.min(page, Math.max(1, Math.ceil(found.length / pageSize)));
    const start = (current - 1) * pageSize;
    return HttpResponse.json(
      AdminUserSearchResultSchema.parse({
        items: found.slice(start, start + pageSize),
        total: found.length,
        page: current,
        pageSize,
      }),
    );
  }),
  http.get('*/api/users', ({ request }) => {
    const error = authorize(request);
    if (error) return error;
    return HttpResponse.json(
      AdminUserSchema.array().parse(
        [...users].sort((a, b) => (a.email < b.email ? -1 : a.email > b.email ? 1 : 0)),
      ),
    );
  }),
  http.post('*/api/users', async ({ request }) => {
    const denied = authorize(request);
    if (denied) return denied;
    const body = AdminCreateUserSchema.safeParse(await request.json().catch(() => null));
    if (!body.success) return message(400, 'Neplatný vstup.');
    const email = body.data.email.toLowerCase();
    if (users.some((user) => user.email === email)) return message(409, 'Účet s tímto e-mailem už existuje.');
    const { name, role, password, groupId } = body.data;
    if (groupId && !mockEventGroups.some(({ id }) => id === groupId))
      return message(404, 'Skupina nenalezena.');
    const user = {
      id: 'admin-created-' + users.length,
      email,
      name,
      role,
      disabledAt: null,
      ...(groupId ? { groupIds: [groupId] } : {}),
    };
    users.push(user);
    mockPasswords.set(email, password);
    return HttpResponse.json(user, { status: 201 });
  }),
  http.patch('*/api/users/:id/email', async ({ request, params }) => {
    const denied = authorize(request);
    if (denied) return denied;
    const user = users.find((item) => item.id === params.id);
    if (!user) return message(404, 'Uživatel nenalezen.');
    const input = AdminUpdateUserEmailSchema.safeParse(await request.json().catch(() => null));
    if (!input.success) return message(400, 'Neplatný vstup.');
    const { email } = input.data;
    if (users.some((item) => item.id !== user.id && item.email === email))
      return message(409, 'Účet s tímto e-mailem už existuje.');
    if (email !== user.email) {
      const password = mockPasswords.get(user.email);
      mockPasswords.delete(user.email);
      if (password) mockPasswords.set(email, password);
      user.email = email;
      expireMockSessions(user.id);
    }
    return HttpResponse.json(AdminUserSchema.parse(user));
  }),
  http.delete('*/api/users/:id', ({ request, params }) => {
    const denied = authorize(request);
    if (denied) return denied;
    const index = users.findIndex((item) => item.id === params.id);
    if (index < 0) return message(404, 'Uživatel nenalezen.');
    if (users[index].id === mockUser(request)?.id) return message(409, 'Vlastní účet zde nelze zrušit.');
    mockPasswords.delete(users[index].email);
    expireMockSessions(users[index].id);
    users.splice(index, 1);
    return HttpResponse.json({ removed: true });
  }),
  http.patch('*/api/users/:id/status', async ({ request, params }) => {
    const denied = authorize(request);
    if (denied) return denied;
    const user = users.find((entry) => entry.id === params.id);
    if (!user) return message(404, 'Uživatel nenalezen.');
    if (user.id === mockUser(request)?.id)
      return message(409, 'Tuto operaci musí provést jiný administrátor.');
    const input = AdminUpdateUserStatusSchema.safeParse(await request.json().catch(() => null));
    if (!input.success) return message(400, 'Neplatný vstup.');
    if (input.data.active === !!user.disabledAt) {
      user.disabledAt = input.data.active ? null : new Date().toISOString();
      expireMockSessions(user.id);
    }
    return HttpResponse.json(AdminUserSchema.parse(user));
  }),
  http.patch('*/api/users/:id/password', async ({ request, params }) => {
    const denied = authorize(request);
    if (denied) return denied;
    const user = users.find((entry) => entry.id === params.id);
    if (!user) return message(404, 'Uživatel nenalezen.');
    if (user.id === mockUser(request)?.id)
      return message(409, 'Tuto operaci musí provést jiný administrátor.');
    const input = AdminResetPasswordSchema.safeParse(await request.json().catch(() => null));
    if (!input.success) return message(400, 'Neplatný vstup.');
    mockPasswords.set(user.email, input.data.newPassword);
    expireMockSessions(user.id);
    return HttpResponse.json(AdminUserSchema.parse(user));
  }),
  http.patch('*/api/users/:id', async ({ request, params }) => {
    const error = authorize(request);
    if (error) return error;
    const body = UpdateUserRoleSchema.safeParse(await request.json().catch(() => null));
    if (!body.success)
      return HttpResponse.json({ statusCode: 400, message: 'Neplatný vstup' }, { status: 400 });
    const user = users.find((item) => item.id === params.id);
    if (!user) return HttpResponse.json({ statusCode: 404, message: 'Uživatel nenalezen' }, { status: 404 });
    const actor = mockUser(request);
    if (!actor || actor.role !== 'ADMIN')
      return HttpResponse.json(
        { statusCode: 403, message: 'Na tuto akci nemáte oprávnění' },
        { status: 403 },
      );
    if (user.role === body.data.role) return HttpResponse.json(AdminUserSchema.parse(user));
    if (actor.id === user.id)
      return HttpResponse.json(
        { statusCode: 409, message: 'Roli vlastního účtu může změnit jiný administrátor.' },
        { status: 409 },
      );
    const before = user.role;
    user.role = body.data.role;
    recordMockAudit(actor, 'User', user.id, 'role_changed', { role: { before, after: user.role } });
    return HttpResponse.json(AdminUserSchema.parse(user));
  }),
];
