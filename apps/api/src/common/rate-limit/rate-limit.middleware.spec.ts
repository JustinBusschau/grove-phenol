import { ConfigService } from '@nestjs/config';
import { NextFunction, Request, Response } from 'express';
import { RateLimitMiddleware } from './rate-limit.middleware';

const defaultConfig: Record<string, string> = {
  RATE_LIMIT_WINDOW_MS: '60000',
  RATE_LIMIT_MAX: '100',
  LOGIN_RATE_LIMIT_WINDOW_MS: '900000',
  LOGIN_RATE_LIMIT_MAX: '10',
  RATE_LIMIT_MAX_KEYS: '10000',
};

function createMiddleware(
  overrides: Record<string, string> = {}
): RateLimitMiddleware {
  const values = { ...defaultConfig, ...overrides };
  const configService = {
    get: jest.fn((key: string) => values[key]),
  } as unknown as ConfigService;

  return new RateLimitMiddleware(configService);
}

function createRequest(path: string, ip?: string): Request {
  return {
    path,
    ip,
    socket: { remoteAddress: ip },
  } as unknown as Request;
}

function createResponse() {
  const response = {
    setHeader: jest.fn(),
    status: jest.fn(),
    json: jest.fn(),
  };
  response.status.mockReturnValue(response);
  return response;
}

function createNext(): NextFunction {
  return jest.fn() as unknown as NextFunction;
}

describe('RateLimitMiddleware', () => {
  beforeEach(() => {
    jest.spyOn(Date, 'now').mockReturnValue(1_000);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('does not rate limit health checks', () => {
    const middleware = createMiddleware({ RATE_LIMIT_MAX: '1' });
    const response = createResponse();
    const next = createNext();

    middleware.use(
      createRequest('/health/live', '203.0.113.1'),
      response as unknown as Response,
      next
    );
    middleware.use(
      createRequest('/health', '203.0.113.1'),
      response as unknown as Response,
      next
    );

    expect(next).toHaveBeenCalledTimes(2);
    expect(response.setHeader).not.toHaveBeenCalled();
  });

  it('rate limits warm-up and readiness calls that wake the database', () => {
    const middleware = createMiddleware({ RATE_LIMIT_MAX: '1' });
    const response = createResponse();
    const next = createNext();

    middleware.use(
      createRequest('/health/warm', '203.0.113.20'),
      response as unknown as Response,
      next
    );
    const blockedWarm = createResponse();
    middleware.use(
      createRequest('/health/warm', '203.0.113.20'),
      blockedWarm as unknown as Response,
      next
    );
    const blockedReadiness = createResponse();
    middleware.use(
      createRequest('/health/ready', '203.0.113.20'),
      blockedReadiness as unknown as Response,
      next
    );

    expect(response.setHeader).toHaveBeenCalledWith('RateLimit-Limit', '1');
    expect(blockedWarm.status).toHaveBeenCalledWith(429);
    expect(blockedReadiness.status).toHaveBeenCalledWith(429);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('allows requests up to the limit and returns 429 afterwards', () => {
    const middleware = createMiddleware({ RATE_LIMIT_MAX: '2' });
    const first = createResponse();
    const second = createResponse();
    const third = createResponse();
    const next = createNext();

    middleware.use(
      createRequest('/medications', '203.0.113.2'),
      first as unknown as Response,
      next
    );
    middleware.use(
      createRequest('/medications', '203.0.113.2'),
      second as unknown as Response,
      next
    );
    middleware.use(
      createRequest('/medications', '203.0.113.2'),
      third as unknown as Response,
      next
    );

    expect(next).toHaveBeenCalledTimes(2);
    expect(first.setHeader).toHaveBeenCalledWith('RateLimit-Limit', '2');
    expect(first.setHeader).toHaveBeenCalledWith('RateLimit-Remaining', '1');
    expect(first.setHeader).toHaveBeenCalledWith('RateLimit-Reset', '60');
    expect(second.setHeader).toHaveBeenCalledWith('RateLimit-Remaining', '0');
    expect(third.status).toHaveBeenCalledWith(429);
    expect(third.json).toHaveBeenCalledWith({
      statusCode: 429,
      message: 'Too many requests, please try again later',
    });
  });

  it('uses a stricter bucket for login without blocking other routes', () => {
    const middleware = createMiddleware({ LOGIN_RATE_LIMIT_MAX: '2' });
    const next = createNext();

    middleware.use(
      createRequest('/auth/login', '203.0.113.3'),
      createResponse() as unknown as Response,
      next
    );
    middleware.use(
      createRequest('/auth/login', '203.0.113.3'),
      createResponse() as unknown as Response,
      next
    );

    const blocked = createResponse();
    middleware.use(
      createRequest('/auth/login', '203.0.113.3'),
      blocked as unknown as Response,
      next
    );
    expect(blocked.status).toHaveBeenCalledWith(429);
    expect(next).toHaveBeenCalledTimes(2);

    middleware.use(
      createRequest('/medications', '203.0.113.3'),
      createResponse() as unknown as Response,
      next
    );
    expect(next).toHaveBeenCalledTimes(3);
  });

  it('counts clients separately', () => {
    const middleware = createMiddleware({ LOGIN_RATE_LIMIT_MAX: '1' });
    const next = createNext();

    middleware.use(
      createRequest('/auth/login', '203.0.113.4'),
      createResponse() as unknown as Response,
      next
    );
    const blocked = createResponse();
    middleware.use(
      createRequest('/auth/login', '203.0.113.4'),
      blocked as unknown as Response,
      next
    );
    middleware.use(
      createRequest('/auth/login', '203.0.113.5'),
      createResponse() as unknown as Response,
      next
    );

    expect(blocked.status).toHaveBeenCalledWith(429);
    expect(next).toHaveBeenCalledTimes(2);
  });

  it('starts a fresh window after the reset time', () => {
    const now = Date.now as jest.Mock;
    now.mockReturnValue(0);
    const middleware = createMiddleware({ RATE_LIMIT_MAX: '1' });
    const next = createNext();

    middleware.use(
      createRequest('/medications', '203.0.113.6'),
      createResponse() as unknown as Response,
      next
    );
    const blocked = createResponse();
    middleware.use(
      createRequest('/medications', '203.0.113.6'),
      blocked as unknown as Response,
      next
    );
    expect(blocked.status).toHaveBeenCalledWith(429);

    now.mockReturnValue(60_001);
    const fresh = createResponse();
    middleware.use(
      createRequest('/medications', '203.0.113.6'),
      fresh as unknown as Response,
      next
    );

    expect(fresh.status).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(2);
  });

  it('evicts the oldest key when the map limit is reached', () => {
    const middleware = createMiddleware({
      RATE_LIMIT_MAX: '1',
      RATE_LIMIT_MAX_KEYS: '2',
    });
    const next = createNext();

    middleware.use(
      createRequest('/medications', '203.0.113.7'),
      createResponse() as unknown as Response,
      next
    );
    middleware.use(
      createRequest('/medications', '203.0.113.8'),
      createResponse() as unknown as Response,
      next
    );
    middleware.use(
      createRequest('/medications', '203.0.113.9'),
      createResponse() as unknown as Response,
      next
    );
    const evictedClient = createResponse();
    middleware.use(
      createRequest('/medications', '203.0.113.7'),
      evictedClient as unknown as Response,
      next
    );

    expect(evictedClient.status).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(4);
  });

  it('falls back to the socket address when req.ip is unavailable', () => {
    const middleware = createMiddleware({ RATE_LIMIT_MAX: '1' });
    const next = createNext();

    middleware.use(
      {
        path: '/medications',
        socket: { remoteAddress: '203.0.113.10' },
      } as unknown as Request,
      createResponse() as unknown as Response,
      next
    );
    const blocked = createResponse();
    middleware.use(
      {
        path: '/medications',
        socket: { remoteAddress: '203.0.113.10' },
      } as unknown as Request,
      blocked as unknown as Response,
      next
    );

    expect(blocked.status).toHaveBeenCalledWith(429);
    expect(next).toHaveBeenCalledTimes(1);
  });
});
