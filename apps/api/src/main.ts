import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';
import { Logger } from '@nestjs/common';
import {
  areWorkflowRoutesEnabled,
  isSwaggerEnabled,
  parseTrustProxyHops,
} from './config/environment';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const configService = app.get(ConfigService);
  const logger = new Logger('Bootstrap');

  // Audit IP addresses are only as trustworthy as this proxy configuration.
  const trustProxyHops = parseTrustProxyHops({
    TRUST_PROXY_HOPS: configService.get('TRUST_PROXY_HOPS'),
  });
  app.getHttpAdapter().getInstance().set('trust proxy', trustProxyHops);

  // Global validation pipe
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    })
  );

  // CORS configuration
  const webUrl = configService.get<string>('WEB_URL');
  const isProduction = configService.get<string>('NODE_ENV') === 'production';
  const corsOrigins = isProduction
    ? [webUrl as string]
    : [webUrl, 'http://localhost:23000', 'http://localhost:3000'].filter(
        (origin): origin is string => Boolean(origin)
      );

  app.enableCors({
    origin: corsOrigins,
    credentials: true,
  });

  // Swagger is a development convenience; production must opt in explicitly.
  const swaggerEnabled = isSwaggerEnabled({
    NODE_ENV: configService.get<string>('NODE_ENV'),
    ENABLE_SWAGGER_IN_PRODUCTION: configService.get<string>(
      'ENABLE_SWAGGER_IN_PRODUCTION'
    ),
  });

  const workflowRoutesEnabled = areWorkflowRoutesEnabled({
    NODE_ENV: configService.get<string>('NODE_ENV'),
    ENABLE_WORKFLOW_ROUTES: configService.get<string>('ENABLE_WORKFLOW_ROUTES'),
  });

  if (swaggerEnabled) {
    const config = new DocumentBuilder()
      .setTitle('Phenol API')
      .setDescription('Medication management and infusion process checklists')
      .setVersion('1.0.0')
      .addTag('auth')
      .addTag('users')
      .addTag('medications')
      .addTag('checklists')
      .addBearerAuth()
      .build();

    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api/docs', app, document);
  }

  const port = Number(
    configService.get('API_PORT') || configService.get('PORT') || 3001
  );
  await app.listen(port);

  logger.log(`Application is running on: http://localhost:${port}`);
  logger.log(`Trust proxy hops: ${trustProxyHops}`);
  logger.log(
    swaggerEnabled
      ? `API documentation available at: http://localhost:${port}/api/docs`
      : 'API documentation is disabled'
  );
  logger.log(
    workflowRoutesEnabled
      ? 'Workflow routes enabled'
      : 'Workflow routes disabled'
  );
}

bootstrap();
