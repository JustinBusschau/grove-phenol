import { ServiceUnavailableException } from '@nestjs/common';
import { HealthController } from './health.controller';
import { PrismaService } from '../common/prisma/prisma.module';

describe('HealthController', () => {
  let prisma: { $queryRaw: jest.Mock };
  let controller: HealthController;

  beforeEach(() => {
    prisma = { $queryRaw: jest.fn() };
    controller = new HealthController(prisma as unknown as PrismaService);
  });

  it('reports ok when the database check succeeds', async () => {
    prisma.$queryRaw.mockResolvedValue([{ '?column?': 1 }]);

    const result = await controller.getHealth();

    expect(result.status).toBe('ok');
    expect(result.service).toBe('phenol-api');
    expect(result.database).toEqual({ connected: true });
  });

  it('reports error without leaking the database error when the check fails', async () => {
    prisma.$queryRaw.mockRejectedValue(new Error('connection refused'));

    const result = await controller.getHealth();

    expect(result.status).toBe('error');
    expect(result.database).toEqual({ connected: false });
  });

  it('reports readiness from the database check', async () => {
    prisma.$queryRaw.mockResolvedValue([{ '?column?': 1 }]);

    const result = await controller.getReadiness();

    expect(result).toMatchObject({
      status: 'ready',
      checks: { database: true },
    });
  });

  it('returns 503 when the database check fails', async () => {
    prisma.$queryRaw.mockRejectedValue(new Error('down'));

    await expect(controller.getReadiness()).rejects.toMatchObject({
      response: {
        status: 'not_ready',
        checks: { database: false },
      },
    });
    await expect(controller.getReadiness()).rejects.toBeInstanceOf(
      ServiceUnavailableException
    );
  });

  it('warms the API and database when the database check succeeds', async () => {
    prisma.$queryRaw.mockResolvedValue([{ '?column?': 1 }]);

    const result = await controller.getWarm();

    expect(result).toMatchObject({
      status: 'warmed',
      service: 'phenol-api',
      checks: { api: true, database: true },
    });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('returns 503 from warm-up without leaking the database error', async () => {
    prisma.$queryRaw.mockRejectedValue(new Error('connection refused'));

    await expect(controller.getWarm()).rejects.toMatchObject({
      response: {
        status: 'not_warmed',
        checks: { api: true, database: false },
      },
    });
    await expect(controller.getWarm()).rejects.toBeInstanceOf(
      ServiceUnavailableException
    );
  });

  it('reports liveness without checking the database', () => {
    const result = controller.getLiveness();

    expect(result.status).toBe('alive');
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });
});
