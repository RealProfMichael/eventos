import { Injectable, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnApplicationShutdown {
  async onModuleInit() {
    await this.$connect();
  }

  // Workers finish their onModuleDestroy hooks before the database disconnects.
  async onApplicationShutdown() {
    await this.$disconnect();
  }
}
