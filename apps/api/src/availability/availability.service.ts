import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../common/prisma/prisma.module';
import {
  DEFAULT_WORK_SESSION_HEARTBEAT_MS,
  DEFAULT_WORK_SESSION_KEEPALIVE_MS,
  DEFAULT_WORK_SESSION_SLEEP_AFTER_MS,
  parsePositiveInteger,
} from '../config/environment';

export interface AvailabilityResponse {
  status: 'active' | 'inactive';
  startedAt: string | null;
  keepAliveUntil: string | null;
  lastActivityAt: string | null;
  keepAliveWindowMs: number;
  heartbeatEveryMs: number;
  sleepAfterMs: number;
}

interface WorkSessionState {
  startedAt: number;
  keepAliveUntil: number;
  lastActivityAt: number;
}

/**
 * Tracks one shared work window for the single API process. The window keeps
 * Render and Neon warm while clinicians work. Render's own idle timeout then
 * spins the service down after the window ends, so this service never calls a
 * platform pause or scale API.
 */
@Injectable()
export class AvailabilityService {
  private state: WorkSessionState | null = null;
  private readonly keepAliveWindowMs: number;
  private readonly heartbeatEveryMs: number;
  private readonly sleepAfterMs: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService
  ) {
    this.keepAliveWindowMs = this.duration(
      'WORK_SESSION_KEEPALIVE_MS',
      DEFAULT_WORK_SESSION_KEEPALIVE_MS,
      86_400_000
    );
    this.heartbeatEveryMs = this.duration(
      'WORK_SESSION_HEARTBEAT_MS',
      DEFAULT_WORK_SESSION_HEARTBEAT_MS,
      3_600_000
    );
    this.sleepAfterMs = this.duration(
      'WORK_SESSION_SLEEP_AFTER_MS',
      DEFAULT_WORK_SESSION_SLEEP_AFTER_MS,
      3_600_000
    );
  }

  async wake(): Promise<AvailabilityResponse> {
    await this.warmDatabase();

    const now = Date.now();
    const wasActive = this.isActive(now);
    this.state = {
      startedAt: wasActive ? this.state!.startedAt : now,
      keepAliveUntil: now + this.keepAliveWindowMs,
      lastActivityAt: now,
    };

    return this.toResponse(now);
  }

  async keepalive(): Promise<AvailabilityResponse> {
    const now = Date.now();
    if (!this.isActive(now)) {
      this.state = null;
      return this.toResponse(now);
    }

    await this.warmDatabase();

    return this.toResponse(now);
  }

  async noteActivity(): Promise<AvailabilityResponse> {
    const now = Date.now();
    if (!this.isActive(now)) {
      return this.wake();
    }

    this.state = { ...this.state!, lastActivityAt: now };
    return this.toResponse(now);
  }

  getStatus(): AvailabilityResponse {
    const now = Date.now();
    if (!this.isActive(now)) {
      this.state = null;
    }

    return this.toResponse(now);
  }

  private duration(name: string, fallback: number, max: number): number {
    return parsePositiveInteger(
      { [name]: this.configService.get(name) },
      name,
      fallback,
      max
    );
  }

  private isActive(now: number): boolean {
    return this.state !== null && this.state.keepAliveUntil > now;
  }

  private async warmDatabase(): Promise<void> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException({
        status: 'not_warmed',
        timestamp: new Date().toISOString(),
        checks: {
          api: true,
          database: false,
        },
      });
    }
  }

  private toResponse(now: number): AvailabilityResponse {
    const base: AvailabilityResponse = {
      status: 'inactive',
      startedAt: null,
      keepAliveUntil: null,
      lastActivityAt: null,
      keepAliveWindowMs: this.keepAliveWindowMs,
      heartbeatEveryMs: this.heartbeatEveryMs,
      sleepAfterMs: this.sleepAfterMs,
    };

    if (!this.isActive(now) || !this.state) {
      return base;
    }

    return {
      ...base,
      status: 'active',
      startedAt: new Date(this.state.startedAt).toISOString(),
      keepAliveUntil: new Date(this.state.keepAliveUntil).toISOString(),
      lastActivityAt: new Date(this.state.lastActivityAt).toISOString(),
    };
  }
}
