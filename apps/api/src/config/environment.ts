const PLACEHOLDER_SECRETS = new Set([
  'your-secret-key',
  'your-super-secret-jwt-key-change-in-production',
  'replace-with-a-long-random-secret',
]);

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
