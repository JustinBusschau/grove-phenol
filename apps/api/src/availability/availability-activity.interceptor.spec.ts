import { CallHandler, ExecutionContext } from '@nestjs/common';
import { lastValueFrom, of } from 'rxjs';
import { AvailabilityActivityInterceptor } from './availability-activity.interceptor';

function httpContext(path: string, user?: { id: string }): ExecutionContext {
  const request = { path, user };
  return {
    getType: () => 'http',
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe('AvailabilityActivityInterceptor', () => {
  const availability = { noteActivity: jest.fn().mockResolvedValue(undefined) };
  const interceptor = new AvailabilityActivityInterceptor(
    availability as never
  );

  beforeEach(() => {
    jest.clearAllMocks();
    availability.noteActivity.mockResolvedValue(undefined);
  });

  it('records activity for an authenticated clinical request', async () => {
    const next: CallHandler = { handle: jest.fn().mockReturnValue(of('ok')) };

    await expect(
      lastValueFrom(
        (await interceptor.intercept(
          httpContext('/medications', { id: 'user-1' }),
          next
        )) as ReturnType<typeof of>
      )
    ).resolves.toBe('ok');

    expect(availability.noteActivity).toHaveBeenCalledTimes(1);
    expect(next.handle).toHaveBeenCalledTimes(1);
  });

  it('ignores unauthenticated requests', async () => {
    const next: CallHandler = { handle: jest.fn().mockReturnValue(of('ok')) };

    await interceptor.intercept(httpContext('/medications'), next);

    expect(availability.noteActivity).not.toHaveBeenCalled();
  });

  it('does not let heartbeats or health probes count as user activity', async () => {
    const next: CallHandler = { handle: jest.fn().mockReturnValue(of('ok')) };

    await interceptor.intercept(
      httpContext('/availability/keepalive', { id: 'user-1' }),
      next
    );
    await interceptor.intercept(
      httpContext('/health/live', { id: 'user-1' }),
      next
    );
    await interceptor.intercept(
      httpContext('/auth/login', { id: 'user-1' }),
      next
    );

    expect(availability.noteActivity).not.toHaveBeenCalled();
  });
});
