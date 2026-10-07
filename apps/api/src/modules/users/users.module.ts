import { Controller, Get, Injectable, Module, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/auth/decorators';
import { notImplemented } from '../../common/zod';

/** Správa uživatelů a rolí (admin). TODO(WP-B-25) */
@Injectable()
export class UsersService {}

@ApiTags('users')
@ApiBearerAuth()
@Roles('ADMIN')
@Controller('users')
class UsersController {
  @Get()
  list() {
    return notImplemented('WP-B-25');
  }

  @Patch(':id')
  update() {
    return notImplemented('WP-B-25');
  }
}

@Module({
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
