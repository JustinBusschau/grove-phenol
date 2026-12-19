import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Request } from 'express';
import { Observable } from 'rxjs';
import { AvailabilityService } from './availability.service';

const INTERNAL_PATH_PREFIXES = ['/availability', '/health', '/auth'];

/**
 * Authenticated clinical and administrative requests count as user activity.
 * Wake, heartbeat, health and login calls do not, so a stale browser tab cannot
 * keep the system awake after the work window has passed.
 */
@Injectable()
export class AvailabilityActivityInterceptor implements NestInterceptor {
  constructor(private readonly availability: AvailabilityService) {}

  async intercept(
    context: ExecutionContext,
    next: CallHandler
  ): Promise<Observable<unknown>> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const request = context.switchToHttp().getRequest<
      Request & { user?: { id: string } }
    >();

    if (!request.user || this.isInternalPath(request.path)) {
      return next.handle();
    }

    await this.availability.noteActivity();
    return next.handle();
  }

  private isInternalPath(path: string): boolean {
    return INTERNAL_PATH_PREFIXES.some(
      (prefix) => path === prefix || path.startsWith(`${prefix}/`)
    );
  }
}
