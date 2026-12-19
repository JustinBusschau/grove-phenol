import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { PrismaModule } from '../common/prisma/prisma.module';
import { AvailabilityActivityInterceptor } from './availability-activity.interceptor';
import { AvailabilityController } from './availability.controller';
import { AvailabilityService } from './availability.service';

@Module({
  imports: [PrismaModule],
  controllers: [AvailabilityController],
  providers: [
    AvailabilityService,
    {
      provide: APP_INTERCEPTOR,
      useClass: AvailabilityActivityInterceptor,
    },
  ],
  exports: [AvailabilityService],
})
export class AvailabilityModule {}
