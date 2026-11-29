import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from './common/prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { MedicationsModule } from './medications/medications.module';
import { ChecklistsModule } from './checklists/checklists.module';
import { HealthModule } from './health/health.module';
import { isProduction, validateEnvironment } from './config/environment';
import { RateLimitMiddleware } from './common/rate-limit/rate-limit.middleware';

// The first live slice exposes only health and authentication. Workflow modules
// stay available locally, but production must inject NODE_ENV at process start.
const workflowModules = isProduction()
  ? []
  : [UsersModule, MedicationsModule, ChecklistsModule];

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.local', '.env'],
      validate: validateEnvironment,
    }),
    PrismaModule,
    AuthModule,
    HealthModule,
    ...workflowModules,
  ],
  controllers: [],
  providers: [],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RateLimitMiddleware).forRoutes('*');
  }
}
