import { Module } from '@nestjs/common';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';

/**
 * Katalog budov a místností.
 * REFERENČNÍ MODUL: ukazuje vzor controller → service → Prisma → DTO ze @eventos/shared.
 * Při psaní nových modulů se drž stejné struktury.
 */
@Module({
  controllers: [CatalogController],
  providers: [CatalogService],
  exports: [CatalogService],
})
export class CatalogModule {}
