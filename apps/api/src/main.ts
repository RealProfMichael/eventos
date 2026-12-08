import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { applyContracts } from './common/swagger';
import { HttpErrorFilter } from './common/http-error.filter';

async function bootstrap() {
  assertProductionConfig();
  const app = await NestFactory.create(AppModule);
  const trustedProxy = process.env.TRUST_PROXY?.trim();
  if (trustedProxy) app.getHttpAdapter().getInstance().set('trust proxy', trustedProxy);
  app.setGlobalPrefix('api');
  app.useGlobalFilters(new HttpErrorFilter());
  app.enableCors({ origin: process.env.WEB_ORIGIN ?? 'http://localhost:5173', credentials: true });
  app.enableShutdownHooks();

  const swagger = new DocumentBuilder()
    .setTitle('EventOS API')
    .setDescription('Chytrý univerzitní systém pro plánování a správu akcí (UHK)')
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();
  SwaggerModule.setup('api/docs', app, applyContracts(SwaggerModule.createDocument(app, swagger)));

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  Logger.log(`API běží na http://localhost:${port}/api  (Swagger: /api/docs)`, 'Bootstrap');
}

function assertProductionConfig() {
  if (process.env.NODE_ENV !== 'production') return;
  const secret = process.env.JWT_SECRET;
  if (!secret || secret === 'dev-secret-change-me' || Buffer.byteLength(secret, 'utf8') < 32) {
    throw new Error('Production requires a unique JWT_SECRET with at least 32 UTF-8 bytes.');
  }
}

void bootstrap();
