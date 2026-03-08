import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { AppModule } from './app.module';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule, {
    logger: ['error', 'warn', 'log', 'debug'],
  });

  // ── Global prefix
  app.setGlobalPrefix('v1');

  // ── CORS
  app.enableCors({
    origin: process.env.CORS_ORIGIN || 'http://localhost:4000',
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  });

  // ── Validation pipe (class-validator)
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,          // strip unknown fields
      forbidNonWhitelisted: true,
      transform: true,          // auto-transform DTOs
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // ── WebSocket adapter (Socket.IO)
  app.useWebSocketAdapter(new IoAdapter(app));

  // ── Swagger (dev only)
  if (process.env.NODE_ENV !== 'production') {
    const config = new DocumentBuilder()
      .setTitle('E2EE Chat API')
      .setDescription('End-to-End Encrypted Chat — Technical Spec v1.0')
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('docs', app, document);
    logger.log('Swagger docs: http://localhost:3000/docs');
  }

  const port = process.env.PORT || 3000;
  await app.listen(port);
  logger.log(`API running on: http://localhost:${port}/v1`);
}

bootstrap();
