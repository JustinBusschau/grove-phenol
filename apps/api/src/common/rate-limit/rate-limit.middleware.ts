import { Injectable, NestMiddleware } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NextFunction, Request, Response } from 'express';
import {
  DEFAULT_LOGIN_RATE_LIMIT_MAX,
  DEFAULT_LOGIN_RATE_LIMIT_WINDOW_MS,
  DEFAULT_RATE_LIMIT_MAX,
  DEFAULT_RATE_LIMIT_MAX_KEYS,
  DEFAULT_RATE_LIMIT_WINDOW_MS,
  parsePositiveInteger,
} from '../../config/environment';

interface WindowEntry {
  count: number;
  resetAt: number;
}

interface RateLimitBucket {
  limit: number;
  windowMs: number;
}

const LOGIN_PATH = '/auth/login';
const LIVENESS_PATHS = new Set(['/health', '/health/live']);
const TOO_MANY_REQUESTS_MESSAGE = 'Too many requests, please try again later';

/**
 * Small fixed-window limiter for the single-instance MVP. It uses the
 * proxy-resolved req.ip and excludes only liveness probes so platform health
 * checks are never throttled. Readiness and warm-up calls wake Neon, so they
 * are rate-limited like other API requests.
 */
@Injectable()
export class RateLimitMiddleware implements NestMiddleware {
  private readonly windows = new Map<string, WindowEntry>();
  private readonly apiBucket: RateLimitBucket;
  private readonly loginBucket: RateLimitBucket;
  private readonly maxKeys: number;

  constructor(configService: ConfigService) {
    this.apiBucket = {
      windowMs: parsePositiveInteger(
        { RATE_LIMIT_WINDOW_MS: configService.get('RATE_LIMIT_WINDOW_MS') },
        'RATE_LIMIT_WINDOW_MS',
        DEFAULT_RATE_LIMIT_WINDOW_MS,
        86_400_000
      ),
      limit: parsePositiveInteger(
        { RATE_LIMIT_MAX: configService.get('RATE_LIMIT_MAX') },
        'RATE_LIMIT_MAX',
        DEFAULT_RATE_LIMIT_MAX,
        10_000
      ),
    };
    this.loginBucket = {
      windowMs: parsePositiveInteger(
        {
          LOGIN_RATE_LIMIT_WINDOW_MS: configService.get(
            'LOGIN_RATE_LIMIT_WINDOW_MS'
          ),
        },
        'LOGIN_RATE_LIMIT_WINDOW_MS',
        DEFAULT_LOGIN_RATE_LIMIT_WINDOW_MS,
        86_400_000
      ),
      limit: parsePositiveInteger(
        {
          LOGIN_RATE_LIMIT_MAX: configService.get('LOGIN_RATE_LIMIT_MAX'),
        },
        'LOGIN_RATE_LIMIT_MAX',
        DEFAULT_LOGIN_RATE_LIMIT_MAX,
        10_000
      ),
    };
    this.maxKeys = parsePositiveInteger(
      {
        RATE_LIMIT_MAX_KEYS: configService.get('RATE_LIMIT_MAX_KEYS'),
      },
      'RATE_LIMIT_MAX_KEYS',
      DEFAULT_RATE_LIMIT_MAX_KEYS,
      100_000
    );
  }

  use(req: Request, res: Response, next: NextFunction): void {
    if (LIVENESS_PATHS.has(req.path)) {
      next();
      return;
    }

    const isLogin = req.path === LOGIN_PATH;
    const bucket = isLogin ? this.loginBucket : this.apiBucket;
    const key = `${isLogin ? 'login' : 'api'}:${this.clientIp(req)}`;
    const now = Date.now();

    this.pruneExpired(now);

    const existing = this.windows.get(key);
    if (!existing || existing.resetAt <= now) {
      if (!existing && this.windows.size >= this.maxKeys) {
        this.evictOldest();
      }
      const created = { count: 1, resetAt: now + bucket.windowMs };
      this.windows.set(key, created);
      this.setHeaders(
        res,
        bucket.limit,
        bucket.limit - 1,
        created.resetAt,
        now
      );
      next();
      return;
    }

    existing.count += 1;
    const remaining = Math.max(0, bucket.limit - existing.count);
    this.setHeaders(res, bucket.limit, remaining, existing.resetAt, now);

    if (existing.count > bucket.limit) {
      res.status(429).json({
        statusCode: 429,
        message: TOO_MANY_REQUESTS_MESSAGE,
      });
      return;
    }

    next();
  }

  private clientIp(req: Request): string {
    return req.ip || req.socket?.remoteAddress || 'unknown';
  }

  private pruneExpired(now: number): void {
    for (const [key, entry] of this.windows) {
      if (entry.resetAt <= now) {
        this.windows.delete(key);
      }
    }
  }

  private evictOldest(): void {
    const oldest = this.windows.keys().next().value;
    if (oldest !== undefined) {
      this.windows.delete(oldest);
    }
  }

  private setHeaders(
    res: Response,
    limit: number,
    remaining: number,
    resetAt: number,
    now: number
  ): void {
    res.setHeader('RateLimit-Limit', String(limit));
    res.setHeader('RateLimit-Remaining', String(remaining));
    res.setHeader(
      'RateLimit-Reset',
      String(Math.max(0, Math.ceil((resetAt - now) / 1000)))
    );
  }
}
