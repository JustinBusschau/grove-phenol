import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Request } from 'express';
import { isIP } from 'net';

export interface AuditContext {
  ipAddress: string;
  userAgent: string;
}

const UNKNOWN = 'unknown';
const MAX_USER_AGENT_LENGTH = 300;

function firstHeaderValue(
  value: string | string[] | undefined
): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function validIpOr(value: string | undefined, fallback: string): string {
  const candidate = value?.trim().slice(0, 45);
  return candidate && isIP(candidate) ? candidate : fallback;
}

function cleanUserAgent(value: string | undefined): string {
  const cleaned = value
    ?.replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, MAX_USER_AGENT_LENGTH);
  return cleaned || UNKNOWN;
}

/**
 * Audit metadata is derived only from values Express has resolved using the
 * explicitly configured trust proxy hop count.
 *
 * Client-supplied X-Forwarded-For and CF-Connecting-IP headers are not read
 * directly: the API is served by Render, so either header could be forged by
 * a caller. With TRUST_PROXY_HOPS=1, req.ip is the client address recorded by
 * Render's proxy, with any client-supplied forwarding chain ignored.
 */
export function buildAuditContext(req: Request): AuditContext {
  return {
    ipAddress: validIpOr(req.ip, UNKNOWN),
    userAgent: cleanUserAgent(firstHeaderValue(req.headers['user-agent'])),
  };
}

export const Audit = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuditContext =>
    buildAuditContext(ctx.switchToHttp().getRequest<Request>())
);
