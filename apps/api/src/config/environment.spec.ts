import {
  isProduction,
  parseTrustProxyHops,
  validateEnvironment,
} from './environment';

const validBase = {
  DATABASE_URL: 'postgresql://user:password@localhost:5432/phenol',
  JWT_SECRET: 'a-development-only-secret',
};

describe('isProduction', () => {
  it('only treats an explicit production NODE_ENV as production', () => {
    expect(isProduction({ NODE_ENV: 'production' })).toBe(true);
    expect(isProduction({ NODE_ENV: 'development' })).toBe(false);
    expect(isProduction({})).toBe(false);
  });
});

describe('parseTrustProxyHops', () => {
  it('defaults to no trusted proxies', () => {
    expect(parseTrustProxyHops({})).toBe(0);
    expect(parseTrustProxyHops({ TRUST_PROXY_HOPS: '  ' })).toBe(0);
  });

  it('accepts a non-negative integer', () => {
    expect(parseTrustProxyHops({ TRUST_PROXY_HOPS: '0' })).toBe(0);
    expect(parseTrustProxyHops({ TRUST_PROXY_HOPS: '1' })).toBe(1);
  });

  it('rejects invalid hop counts', () => {
    expect(() => parseTrustProxyHops({ TRUST_PROXY_HOPS: '-1' })).toThrow(
      'TRUST_PROXY_HOPS must be a non-negative integer'
    );
    expect(() => parseTrustProxyHops({ TRUST_PROXY_HOPS: '1.5' })).toThrow(
      'TRUST_PROXY_HOPS must be a non-negative integer'
    );
    expect(() => parseTrustProxyHops({ TRUST_PROXY_HOPS: '11' })).toThrow(
      'TRUST_PROXY_HOPS must not exceed 10'
    );
  });
});

describe('validateEnvironment', () => {
  it('returns the configuration when required values are present', () => {
    expect(validateEnvironment(validBase)).toBe(validBase);
  });

  it('rejects missing required values', () => {
    expect(() => validateEnvironment({ JWT_SECRET: 'secret' })).toThrow(
      'Missing required environment variables: DATABASE_URL'
    );
  });

  it('rejects blank required values', () => {
    expect(() =>
      validateEnvironment({ ...validBase, DATABASE_URL: '  ' })
    ).toThrow('Missing required environment variables: DATABASE_URL');
  });

  it('rejects an invalid trust proxy hop count', () => {
    expect(() =>
      validateEnvironment({ ...validBase, TRUST_PROXY_HOPS: 'many' })
    ).toThrow('TRUST_PROXY_HOPS must be a non-negative integer');
  });

  it('rejects known placeholder JWT secrets', () => {
    expect(() =>
      validateEnvironment({ ...validBase, JWT_SECRET: 'your-secret-key' })
    ).toThrow('JWT_SECRET must be replaced with a real secret');
    expect(() =>
      validateEnvironment({
        ...validBase,
        JWT_SECRET: 'replace-with-a-long-random-secret',
      })
    ).toThrow('JWT_SECRET must be replaced with a real secret');
  });

  it('requires a long JWT secret in production', () => {
    expect(() =>
      validateEnvironment({
        ...validBase,
        NODE_ENV: 'production',
        JWT_SECRET: 'short',
        WEB_URL: 'https://grove-phenol.pages.dev',
      })
    ).toThrow('JWT_SECRET must be at least 32 characters in production');
  });

  it('requires an absolute WEB_URL in production', () => {
    expect(() =>
      validateEnvironment({
        ...validBase,
        NODE_ENV: 'production',
        JWT_SECRET: 'x'.repeat(32),
        WEB_URL: 'grove-phenol.pages.dev',
      })
    ).toThrow('WEB_URL must be an absolute URL in production');
  });

  it('accepts a valid production configuration', () => {
    const config = {
      ...validBase,
      NODE_ENV: 'production',
      JWT_SECRET: 'x'.repeat(32),
      WEB_URL: 'https://grove-phenol.pages.dev',
    };

    expect(validateEnvironment(config)).toBe(config);
  });
});
