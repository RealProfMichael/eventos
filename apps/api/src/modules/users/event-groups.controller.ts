import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CreateEventGroupSchema, type CreateEventGroup } from '@eventos/shared';
import { CurrentUser, Roles, type AuthUser } from '../../common/auth/decorators';
import { ZodValidationPipe } from '../../common/zod';
import { UsersService } from './users.service';

@ApiTags('event-groups')
@ApiBearerAuth()
@Controller('event-groups')
export class EventGroupsController {
  constructor(private readonly users: UsersService) {}

  @Get()
  list(@CurrentUser() actor: AuthUser) {
    return this.users.listEventGroups(actor);
  }

  @Post()
  @Roles('ADMIN')
  create(
    @Body(new ZodValidationPipe(CreateEventGroupSchema)) body: CreateEventGroup,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.users.createEventGroup(body, actor);
  }

  @Patch(':id')
  @Roles('ADMIN')
  rename(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(CreateEventGroupSchema)) body: CreateEventGroup,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.users.renameEventGroup(id, body, actor);
  }

  @Delete(':id')
  @Roles('ADMIN')
  remove(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    return this.users.removeEventGroup(id, actor);
  }
}
