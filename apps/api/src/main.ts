import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { config } from './config.js';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // The web app proxies /api/* to this server, so requests arrive same-origin.
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(cookieParser());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useStaticAssets(config.uploadDir, {
    prefix: '/uploads/',
    maxAge: '30d',
    setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff'),
  });
  app.enableShutdownHooks();

  // On Vercel, PORT is provided and listen() is wired to the function runtime.
  await app.listen(process.env.PORT ?? config.port);
  Logger.log(`NFSEE API listening on port ${process.env.PORT ?? config.port}`, 'Bootstrap');
}

// No top-level await: the serverless runtime must be able to finish loading this module
// while the server starts (matches Vercel's NestJS entrypoint convention).
bootstrap().catch((err) => {
  Logger.error(err instanceof Error ? (err.stack ?? err.message) : String(err), 'Bootstrap');
  process.exit(1);
});
