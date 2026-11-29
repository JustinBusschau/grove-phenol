const PLACEHOLDER_SECRETS = new Set([
  'your-secret-key',
  'your-super-secret-jwt-key-change-in-production',
  'replace-with-a-long-random-secret',
]);

const MAX_TRUST_PROXY_HOPS = 10;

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

export function isProduction(
  config: Record<string, unknown> = process.env
): boolean {
  return config.NODE_ENV === 'production';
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
