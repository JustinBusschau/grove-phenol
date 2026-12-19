const PLACEHOLDER_SECRETS = new Set([
  'your-secret-key',
  'your-super-secret-jwt-key-change-in-production',
  'replace-with-a-long-random-secret',
]);

const MAX_TRUST_PROXY_HOPS = 10;

export const DEFAULT_RATE_LIMIT_WINDOW_MS = 60_000;
export const DEFAULT_RATE_LIMIT_MAX = 100;
export const DEFAULT_LOGIN_RATE_LIMIT_WINDOW_MS = 900_000;
export const DEFAULT_LOGIN_RATE_LIMIT_MAX = 10;
export const DEFAULT_RATE_LIMIT_MAX_KEYS = 10_000;
export const DEFAULT_WORK_SESSION_KEEPALIVE_MS = 90 * 60 * 1000;
export const DEFAULT_WORK_SESSION_HEARTBEAT_MS = 5 * 60 * 1000;
export const DEFAULT_WORK_SESSION_SLEEP_AFTER_MS = 15 * 60 * 1000;
const MAX_WORK_SESSION_KEEPALIVE_MS = 86_400_000;
const MAX_WORK_SESSION_HEARTBEAT_MS = 3_600_000;
const MAX_WORK_SESSION_SLEEP_AFTER_MS = 3_600_000;

/** Number of reverse proxies Express may trust when resolving req.ip. */
export function parseTrustProxyHops(
  config: Record<string, unknown> = process.env
): number {
  const raw = config.TRUST_PROXY_HOPS;
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return 0;
  }

  const value = String(raw).trim();
  if (!/^\d+$/.test(value)) {
    throw new Error('TRUST_PROXY_HOPS must be a non-negative integer');
  }

  const hops = Number(value);
  if (hops > MAX_TRUST_PROXY_HOPS) {
    throw new Error(`TRUST_PROXY_HOPS must not exceed ${MAX_TRUST_PROXY_HOPS}`);
  }

  return hops;
}

export function parsePositiveInteger(
  config: Record<string, unknown>,
  name: string,
  fallback: number,
  max: number
): number {
  const raw = config[name];
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return fallback;
  }

  const value = String(raw).trim();
  if (!/^\d+$/.test(value) || Number(value) < 1) {
    throw new Error(`${name} must be a positive integer`);
  }

  const parsed = Number(value);
  if (parsed > max) {
    throw new Error(`${name} must not exceed ${max}`);
  }

  return parsed;
}

export function isProduction(
  config: Record<string, unknown> = process.env
): boolean {
  return config.NODE_ENV === 'production';
}

function isExplicitlyEnabled(
  config: Record<string, unknown>,
  name: string
): boolean {
  const value = String(config[name] ?? '')
    .trim()
    .toLowerCase();
  return value === 'true' || value === '1';
}

export function isSwaggerEnabled(
  config: Record<string, unknown> = process.env
): boolean {
  if (!isProduction(config)) {
    return true;
  }

  return isExplicitlyEnabled(config, 'ENABLE_SWAGGER_IN_PRODUCTION');
}

/**
 * Workflow routes stay available locally. Production requires an explicit
 * opt-in so clinical routes cannot be exposed by an ordinary deployment.
 */
export function areWorkflowRoutesEnabled(
  config: Record<string, unknown> = process.env
): boolean {
  if (!isProduction(config)) {
    return true;
  }

  return isExplicitlyEnabled(config, 'ENABLE_WORKFLOW_ROUTES');
}

export function validateEnvironment(
  config: Record<string, unknown>
): Record<string, unknown> {
  const required = ['DATABASE_URL', 'JWT_SECRET'];
  const missing = required.filter(
    (name) =>
      typeof config[name] !== 'string' || config[name].trim().length === 0
  );

  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables: ${missing.join(', ')}`
    );
  }

  parseTrustProxyHops(config);
  parsePositiveInteger(
    config,
    'RATE_LIMIT_WINDOW_MS',
    DEFAULT_RATE_LIMIT_WINDOW_MS,
    86_400_000
  );
  parsePositiveInteger(
    config,
    'RATE_LIMIT_MAX',
    DEFAULT_RATE_LIMIT_MAX,
    10_000
  );
  parsePositiveInteger(
    config,
    'LOGIN_RATE_LIMIT_WINDOW_MS',
    DEFAULT_LOGIN_RATE_LIMIT_WINDOW_MS,
    86_400_000
  );
  parsePositiveInteger(
    config,
    'LOGIN_RATE_LIMIT_MAX',
    DEFAULT_LOGIN_RATE_LIMIT_MAX,
    10_000
  );
  parsePositiveInteger(
    config,
    'RATE_LIMIT_MAX_KEYS',
    DEFAULT_RATE_LIMIT_MAX_KEYS,
    100_000
  );
  parsePositiveInteger(
    config,
    'WORK_SESSION_KEEPALIVE_MS',
    DEFAULT_WORK_SESSION_KEEPALIVE_MS,
    MAX_WORK_SESSION_KEEPALIVE_MS
  );
  parsePositiveInteger(
    config,
    'WORK_SESSION_HEARTBEAT_MS',
    DEFAULT_WORK_SESSION_HEARTBEAT_MS,
    MAX_WORK_SESSION_HEARTBEAT_MS
  );
  parsePositiveInteger(
    config,
    'WORK_SESSION_SLEEP_AFTER_MS',
    DEFAULT_WORK_SESSION_SLEEP_AFTER_MS,
    MAX_WORK_SESSION_SLEEP_AFTER_MS
  );

  const jwtSecret = String(config.JWT_SECRET);
  if (PLACEHOLDER_SECRETS.has(jwtSecret)) {
    throw new Error('JWT_SECRET must be replaced with a real secret');
  }

  if (isProduction(config)) {
    if (jwtSecret.length < 32) {
      throw new Error(
        'JWT_SECRET must be at least 32 characters in production'
      );
    }

    const webUrl = config.WEB_URL;
    if (typeof webUrl !== 'string' || !/^https?:\/\/[^\s]+$/.test(webUrl)) {
      throw new Error('WEB_URL must be an absolute URL in production');
    }
  }

  return config;
}
