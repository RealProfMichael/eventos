import 'reflect-metadata';
import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import { Roles, type Role } from '@eventos/shared';
import { EventsController } from '../../modules/events/events.controller';
import { ReservationsController } from '../../modules/reservations/reservations.controller';
import type { AuthUser } from './decorators';
import { RolesGuard } from './roles.guard';

const guard = new RolesGuard(new Reflector());
const actor = (role: Role): AuthUser => ({ id: 'owner', email: 'a@example.test', name: 'A', role });

function context(
  controller: typeof EventsController | typeof ReservationsController,
  method: string,
  user?: AuthUser,
) {
  return {
    getClass: () => controller,
    getHandler: () => Object.getOwnPropertyDescriptor(controller.prototype, method)!.value,
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}

describe('role restrictions on actual write endpoints', () => {
  for (const [controller, methods, allowed] of [
    [EventsController, ['create', 'update', 'publish', 'cancel'], ['ADMIN', 'ORGANIZER', 'SPACE_MANAGER']],
    [ReservationsController, ['create', 'change', 'cancel'], ['ADMIN', 'ORGANIZER', 'SPACE_MANAGER']],
    [ReservationsController, ['approve', 'reject', 'createBlock', 'deleteBlock'], ['ADMIN', 'SPACE_MANAGER']],
  ] as const) {
    describe(controller.name + ': ' + methods.join(', '), () => {
      it.each(Roles)('%s has the expected endpoint access', (role) => {
        for (const method of methods) {
          const run = () => guard.canActivate(context(controller, method, actor(role)));
          if ((allowed as readonly Role[]).includes(role)) expect(run()).toBe(true);
          else expect(run).toThrow(ForbiddenException);
        }
      });

      it('does not authorize a write without an authenticated actor', () => {
        for (const method of methods) {
          expect(() => guard.canActivate(context(controller, method))).toThrow(ForbiddenException);
        }
      });
    });
  }
});
