import { Module } from '@nestjs/common';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';
import { AdminRoomsService } from './admin-rooms.service';
import { AuditModule } from '../audit/audit.module';

/**
 * Katalog budov a místností.
 * REFERENČNÍ MODUL: ukazuje vzor controller → service → Prisma → DTO ze @eventos/shared.
 * Při psaní nových modulů se drž stejné struktury.
 */
@Module({
  imports: [AuditModule],
  controllers: [CatalogController],
  providers: [CatalogService, AdminRoomsService],
  exports: [CatalogService],
})
export class CatalogModule {}
