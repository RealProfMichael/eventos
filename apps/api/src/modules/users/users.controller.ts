import { Body, Controller, Get, Param, Patch } from '@nestjs/common';
import { UpdateUserRoleSchema } from '@eventos/shared';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/auth/decorators';
import { notImplemented, ZodValidationPipe } from '../../common/zod';

@ApiTags('users')
@ApiBearerAuth()
@Roles('ADMIN')
@Controller('users')
export class UsersController {
  @Get()
  list() {
    return notImplemented('WP-B-25');
  }

  @Patch(':id')
  update(@Param('id') _id: string, @Body(new ZodValidationPipe(UpdateUserRoleSchema)) _body: unknown) {
    return notImplemented('WP-B-25');
  }
}
