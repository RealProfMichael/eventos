import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ScheduleModule } from '@nestjs/schedule';
import { JwtAuthGuard } from './common/auth/jwt-auth.guard';
import { RolesGuard } from './common/auth/roles.guard';
import { PrismaModule } from './common/prisma/prisma.module';
import { AiModule } from './modules/ai/ai.module';
import { AuditModule } from './modules/audit/audit.module';
import { AuthModule } from './modules/auth/auth.module';
import { AvailabilityModule } from './modules/availability/availability.module';
import { CatalogModule } from './modules/catalog/catalog.module';
import { EventsModule } from './modules/events/events.module';
import { HealthModule } from './modules/health/health.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { RegistrationsModule } from './modules/registrations/registrations.module';
import { ReservationsModule } from './modules/reservations/reservations.module';
import { StagSyncModule } from './modules/stag-sync/stag-sync.module';
import { UsersModule } from './modules/users/users.module';

/**
 * Kořenový modul – jen skládá moduly dohromady.
 * Každý business modul žije v src/modules/<nazev> a ostatní moduly používají jen jeho exportované služby.
 * Notifikace reagují po commitu na DomainEvents. Audit se zapisuje v transakci s hlavní změnou.
 */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    EventEmitterModule.forRoot(),
    ScheduleModule.forRoot(),
    PrismaModule,
    HealthModule,
    AuthModule,
    UsersModule,
    CatalogModule,
    StagSyncModule,
    AvailabilityModule,
    EventsModule,
    ReservationsModule,
    RegistrationsModule,
    NotificationsModule,
    AuditModule,
    AiModule,
  ],
  providers: [
    // Pořadí: nejdřív ověř token (JwtAuthGuard), pak roli (RolesGuard).
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
