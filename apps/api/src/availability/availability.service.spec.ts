import { ServiceUnavailableException } from '@nestjs/common';
import { AvailabilityService } from './availability.service';

describe('AvailabilityService', () => {
  const startedAt = new Date('2026-12-19T09:00:00.000Z');
  let prisma: { $queryRaw: jest.Mock };
  let configService: { get: jest.Mock };
  let service: AvailabilityService;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(startedAt);
    prisma = { $queryRaw: jest.fn().mockResolvedValue([{ ok: 1 }]) };
    configService = { get: jest.fn().mockReturnValue(undefined) };
    service = new AvailabilityService(prisma as never, configService as never);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('warms the database and opens a 90 minute shared window', async () => {
    const result = await service.wake();

    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({
      status: 'active',
      keepAliveWindowMs: 90 * 60 * 1000,
      heartbeatEveryMs: 5 * 60 * 1000,
      sleepAfterMs: 15 * 60 * 1000,
    });
    expect(result.keepAliveUntil).toBe(
      new Date(startedAt.getTime() + 90 * 60 * 1000).toISOString()
    );
  });

  it('keeps the database warm without extending the window on a heartbeat', async () => {
    await service.wake();
    jest.setSystemTime(startedAt.getTime() + 10 * 60 * 1000);

    const result = await service.keepalive();

    expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);
    expect(result.status).toBe('active');
    expect(result.keepAliveUntil).toBe(
      new Date(startedAt.getTime() + 90 * 60 * 1000).toISOString()
    );
  });

  it('does not count a heartbeat as user activity', async () => {
    await service.wake();
    jest.setSystemTime(startedAt.getTime() + 10 * 60 * 1000);

    const result = await service.keepalive();

    expect(result.lastActivityAt).toBe(startedAt.toISOString());
  });

  it('does not warm the database once the window has expired', async () => {
    await service.wake();
    jest.setSystemTime(startedAt.getTime() + 91 * 60 * 1000);

    const result = await service.keepalive();

    expect(result.status).toBe('inactive');
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('starts a new window when authenticated activity follows an expired one', async () => {
    await service.wake();
    const activityAt = startedAt.getTime() + 91 * 60 * 1000;
    jest.setSystemTime(activityAt);

    const result = await service.noteActivity();

    expect(result.status).toBe('active');
    expect(result.keepAliveUntil).toBe(
      new Date(activityAt + 90 * 60 * 1000).toISOString()
    );
  });

  it('records activity without extending an active window', async () => {
    await service.wake();
    const activityAt = startedAt.getTime() + 80 * 60 * 1000;
    jest.setSystemTime(activityAt);

    const result = await service.noteActivity();

    expect(result.status).toBe('active');
    expect(result.lastActivityAt).toBe(new Date(activityAt).toISOString());
    expect(result.keepAliveUntil).toBe(
      new Date(startedAt.getTime() + 90 * 60 * 1000).toISOString()
    );
  });

  it('reports a failed warm-up as unavailable and leaves no active window', async () => {
    prisma.$queryRaw.mockRejectedValueOnce(new Error('database unavailable'));

    await expect(service.wake()).rejects.toBeInstanceOf(
      ServiceUnavailableException
    );
    expect((await service.getStatus()).status).toBe('inactive');
  });
});
