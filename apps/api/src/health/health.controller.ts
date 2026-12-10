import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { PrismaService } from '../common/prisma/prisma.module';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({ summary: 'Health check endpoint' })
  async getHealth() {
    const dbStatus = await this.checkDatabase();

    return {
      status: dbStatus.connected ? 'ok' : 'error',
      timestamp: new Date().toISOString(),
      service: 'phenol-api',
      version: '1.0.0',
      database: dbStatus,
    };
  }

  @Get('ready')
  @ApiOperation({ summary: 'Readiness check endpoint' })
  async getReadiness() {
    const dbStatus = await this.checkDatabase();

    if (!dbStatus.connected) {
      throw new ServiceUnavailableException({
        status: 'not_ready',
        timestamp: new Date().toISOString(),
        checks: {
          database: false,
        },
      });
    }

    return {
      status: 'ready',
      timestamp: new Date().toISOString(),
      checks: {
        database: true,
      },
    };
  }

  @Get('warm')
  @ApiOperation({
    summary: 'Wake the API process and database before a planned work period',
  })
  async getWarm() {
    const dbStatus = await this.checkDatabase();

    if (!dbStatus.connected) {
      throw new ServiceUnavailableException({
        status: 'not_warmed',
        timestamp: new Date().toISOString(),
        checks: {
          api: true,
          database: false,
        },
      });
    }

    return {
      status: 'warmed',
      timestamp: new Date().toISOString(),
      service: 'phenol-api',
      checks: {
        api: true,
        database: true,
      },
    };
  }

  @Get('live')
  @ApiOperation({ summary: 'Liveness check endpoint' })
  getLiveness() {
    return {
      status: 'alive',
      timestamp: new Date().toISOString(),
    };
  }

  private async checkDatabase(): Promise<{ connected: boolean }> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { connected: true };
    } catch {
      return { connected: false };
    }
  }
}
