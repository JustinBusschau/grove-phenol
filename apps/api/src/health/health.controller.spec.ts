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

  it('reports error and the reason when the database check fails', async () => {
    prisma.$queryRaw.mockRejectedValue(new Error('connection refused'));

    const result = await controller.getHealth();

    expect(result.status).toBe('error');
    expect(result.database.connected).toBe(false);
    expect(result.database.error).toBe('connection refused');
  });

  it('reports readiness from the database check', async () => {
    prisma.$queryRaw.mockResolvedValue([{ '?column?': 1 }]);

    const result = await controller.getReadiness();

    expect(result).toMatchObject({
      status: 'ready',
      checks: { database: true },
    });
  });

  it('reports not_ready when the database check fails', async () => {
    prisma.$queryRaw.mockRejectedValue(new Error('down'));

    const result = await controller.getReadiness();

    expect(result).toMatchObject({
      status: 'not_ready',
      checks: { database: false },
    });
  });

  it('reports liveness without checking the database', () => {
    const result = controller.getLiveness();

    expect(result.status).toBe('alive');
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });
});
