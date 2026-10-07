import { Controller, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/auth/decorators';
import { notImplemented } from '../../common/zod';

@ApiTags('admin / stag')
@ApiBearerAuth()
@Roles('ADMIN')
@Controller('admin/stag')
export class StagSyncController {
  @Post('sync')
  sync() {
    return notImplemented('WP-I-04');
  }

  @Get('runs')
  runs() {
    return notImplemented('WP-I-04');
  }
}
