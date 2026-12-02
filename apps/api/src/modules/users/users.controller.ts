import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import {
  AdminCreateUserSchema,
  AdminResetPasswordSchema,
  AdminUpdateUserStatusSchema,
  AdminUpdateUserEmailSchema,
  type AdminUpdateUserEmail,
  UpdateUserRoleSchema,
  type AdminCreateUser,
  type AdminResetPassword,
  type AdminUpdateUserStatus,
  type UpdateUserRole,
} from '@eventos/shared';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles, type AuthUser } from '../../common/auth/decorators';
import { ZodValidationPipe } from '../../common/zod';
import { UsersService } from './users.service';

@ApiTags('users')
@ApiBearerAuth()
@Roles('ADMIN')
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  list() {
    return this.users.list();
  }

  @Post()
  create(
    @Body(new ZodValidationPipe(AdminCreateUserSchema)) body: AdminCreateUser,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.users.create(body, actor);
  }

  @Patch(':id/email')
  updateEmail(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(AdminUpdateUserEmailSchema)) body: AdminUpdateUserEmail,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.users.updateEmail(id, body.email, actor);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    return this.users.remove(id, actor);
  }

  @Patch(':id/status')
  setStatus(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(AdminUpdateUserStatusSchema)) body: AdminUpdateUserStatus,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.users.setActive(id, body.active, actor);
  }

  @Patch(':id/password')
  resetPassword(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(AdminResetPasswordSchema)) body: AdminResetPassword,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.users.resetPassword(id, body.newPassword, actor);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateUserRoleSchema)) body: UpdateUserRole,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.users.updateRole(id, body, actor);
  }
}
