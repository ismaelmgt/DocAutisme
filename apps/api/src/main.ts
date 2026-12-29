import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import helmet from '@fastify/helmet';
import { AppModule } from './app.module';
import { ApiExceptionFilter } from './common/api-exception.filter';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter({ trustProxy: true }),
  );

  await app.register(helmet, { contentSecurityPolicy: false });

  // L'app mobile n'est pas soumise au CORS, mais la future console web l'est.
  app.enableCors({
    origin: process.env.NODE_ENV === 'production' ? [/\.paps\.fr$/] : true,
    credentials: true,
  });

  app.setGlobalPrefix('api');
  app.useGlobalFilters(new ApiExceptionFilter());
  app.enableShutdownHooks();

  const port = Number(process.env.PORT ?? 4000);
  await app.listen({ port, host: '0.0.0.0' });

  new Logger('Bootstrap').log(`API PAP's à l'écoute sur http://localhost:${port}/api`);
}

void bootstrap();
