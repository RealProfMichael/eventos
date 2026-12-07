import { Module } from '@nestjs/common';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';
import { AuditModule } from '../audit/audit.module';
import { EventGroupsController } from './event-groups.controller';

@Module({
  imports: [AuditModule],
  controllers: [UsersController, EventGroupsController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
