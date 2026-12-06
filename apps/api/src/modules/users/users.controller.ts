import { Body, Controller, Get, Param, Patch } from '@nestjs/common';
import { UpdateUserRoleSchema, type UpdateUserRole } from '@eventos/shared';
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

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateUserRoleSchema)) body: UpdateUserRole,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.users.updateRole(actor.id, id, body);
  }
}
