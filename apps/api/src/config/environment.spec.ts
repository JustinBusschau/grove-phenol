import {
  DEFAULT_LOGIN_RATE_LIMIT_MAX,
  DEFAULT_LOGIN_RATE_LIMIT_WINDOW_MS,
  DEFAULT_RATE_LIMIT_MAX,
  DEFAULT_RATE_LIMIT_MAX_KEYS,
  DEFAULT_RATE_LIMIT_WINDOW_MS,
  DEFAULT_WORK_SESSION_HEARTBEAT_MS,
  DEFAULT_WORK_SESSION_KEEPALIVE_MS,
  DEFAULT_WORK_SESSION_SLEEP_AFTER_MS,
  areWorkflowRoutesEnabled,
  isProduction,
  isSwaggerEnabled,
  parsePositiveInteger,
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

describe('parsePositiveInteger', () => {
  it('returns the fallback for missing, null or blank values', () => {
    expect(parsePositiveInteger({}, 'RATE_LIMIT_MAX', 100, 1000)).toBe(100);
    expect(
      parsePositiveInteger(
        { RATE_LIMIT_MAX: null },
        'RATE_LIMIT_MAX',
        100,
        1000
      )
    ).toBe(100);
    expect(
      parsePositiveInteger(
        { RATE_LIMIT_MAX: '  ' },
        'RATE_LIMIT_MAX',
        100,
        1000
      )
    ).toBe(100);
  });

  it('accepts a positive integer', () => {
    expect(
      parsePositiveInteger(
        { RATE_LIMIT_MAX: ' 25 ' },
        'RATE_LIMIT_MAX',
        100,
        1000
      )
    ).toBe(25);
  });

  it('rejects non-positive and non-integer values', () => {
    expect(() =>
      parsePositiveInteger({ RATE_LIMIT_MAX: '0' }, 'RATE_LIMIT_MAX', 100, 1000)
    ).toThrow('RATE_LIMIT_MAX must be a positive integer');
    expect(() =>
      parsePositiveInteger(
        { RATE_LIMIT_MAX: '-1' },
        'RATE_LIMIT_MAX',
        100,
        1000
      )
    ).toThrow('RATE_LIMIT_MAX must be a positive integer');
    expect(() =>
      parsePositiveInteger(
        { RATE_LIMIT_MAX: '1.5' },
        'RATE_LIMIT_MAX',
        100,
        1000
      )
    ).toThrow('RATE_LIMIT_MAX must be a positive integer');
  });

  it('rejects values above the configured maximum', () => {
    expect(() =>
      parsePositiveInteger(
        { RATE_LIMIT_MAX: '1001' },
        'RATE_LIMIT_MAX',
        100,
        1000
      )
    ).toThrow('RATE_LIMIT_MAX must not exceed 1000');
  });
});

describe('isSwaggerEnabled', () => {
  it('enables Swagger outside production by default', () => {
    expect(isSwaggerEnabled({ NODE_ENV: 'development' })).toBe(true);
    expect(isSwaggerEnabled({})).toBe(true);
  });

  it('disables Swagger in production by default', () => {
    expect(isSwaggerEnabled({ NODE_ENV: 'production' })).toBe(false);
  });

  it('allows an explicit production opt-in', () => {
    expect(
      isSwaggerEnabled({
        NODE_ENV: 'production',
        ENABLE_SWAGGER_IN_PRODUCTION: 'true',
      })
    ).toBe(true);
    expect(
      isSwaggerEnabled({
        NODE_ENV: 'production',
        ENABLE_SWAGGER_IN_PRODUCTION: ' 1 ',
      })
    ).toBe(true);
  });

  it('does not enable Swagger for an unrecognised opt-in', () => {
    expect(
      isSwaggerEnabled({
        NODE_ENV: 'production',
        ENABLE_SWAGGER_IN_PRODUCTION: 'yes',
      })
    ).toBe(false);
  });
});

describe('areWorkflowRoutesEnabled', () => {
  it('enables workflow routes outside production by default', () => {
    expect(areWorkflowRoutesEnabled({ NODE_ENV: 'development' })).toBe(true);
    expect(areWorkflowRoutesEnabled({})).toBe(true);
  });

  it('disables workflow routes in production by default', () => {
    expect(areWorkflowRoutesEnabled({ NODE_ENV: 'production' })).toBe(false);
    expect(
      areWorkflowRoutesEnabled({
        NODE_ENV: 'production',
        ENABLE_WORKFLOW_ROUTES: 'false',
      })
    ).toBe(false);
  });

  it('allows an explicit production opt-in', () => {
    expect(
      areWorkflowRoutesEnabled({
        NODE_ENV: 'production',
        ENABLE_WORKFLOW_ROUTES: 'true',
      })
    ).toBe(true);
    expect(
      areWorkflowRoutesEnabled({
        NODE_ENV: 'production',
        ENABLE_WORKFLOW_ROUTES: ' 1 ',
      })
    ).toBe(true);
  });

  it('does not enable workflow routes for an unrecognised opt-in', () => {
    expect(
      areWorkflowRoutesEnabled({
        NODE_ENV: 'production',
        ENABLE_WORKFLOW_ROUTES: 'yes',
      })
    ).toBe(false);
  });
});

describe('validateEnvironment', () => {
  it('returns the configuration when required values are present', () => {
    expect(validateEnvironment(validBase)).toBe(validBase);
  });

  it('uses safe rate-limit defaults when no values are configured', () => {
    expect(
      parsePositiveInteger({}, 'RATE_LIMIT_MAX', DEFAULT_RATE_LIMIT_MAX, 10_000)
    ).toBe(DEFAULT_RATE_LIMIT_MAX);
    expect(
      parsePositiveInteger(
        {},
        'RATE_LIMIT_WINDOW_MS',
        DEFAULT_RATE_LIMIT_WINDOW_MS,
        86_400_000
      )
    ).toBe(DEFAULT_RATE_LIMIT_WINDOW_MS);
    expect(
      parsePositiveInteger(
        {},
        'LOGIN_RATE_LIMIT_MAX',
        DEFAULT_LOGIN_RATE_LIMIT_MAX,
        10_000
      )
    ).toBe(DEFAULT_LOGIN_RATE_LIMIT_MAX);
    expect(
      parsePositiveInteger(
        {},
        'LOGIN_RATE_LIMIT_WINDOW_MS',
        DEFAULT_LOGIN_RATE_LIMIT_WINDOW_MS,
        86_400_000
      )
    ).toBe(DEFAULT_LOGIN_RATE_LIMIT_WINDOW_MS);
    expect(
      parsePositiveInteger(
        {},
        'RATE_LIMIT_MAX_KEYS',
        DEFAULT_RATE_LIMIT_MAX_KEYS,
        100_000
      )
    ).toBe(DEFAULT_RATE_LIMIT_MAX_KEYS);
    expect(
      parsePositiveInteger(
        {},
        'WORK_SESSION_KEEPALIVE_MS',
        DEFAULT_WORK_SESSION_KEEPALIVE_MS,
        86_400_000
      )
    ).toBe(DEFAULT_WORK_SESSION_KEEPALIVE_MS);
    expect(
      parsePositiveInteger(
        {},
        'WORK_SESSION_HEARTBEAT_MS',
        DEFAULT_WORK_SESSION_HEARTBEAT_MS,
        3_600_000
      )
    ).toBe(DEFAULT_WORK_SESSION_HEARTBEAT_MS);
    expect(
      parsePositiveInteger(
        {},
        'WORK_SESSION_SLEEP_AFTER_MS',
        DEFAULT_WORK_SESSION_SLEEP_AFTER_MS,
        3_600_000
      )
    ).toBe(DEFAULT_WORK_SESSION_SLEEP_AFTER_MS);
  });

  it('accepts valid rate-limit configuration', () => {
    const config = {
      ...validBase,
      RATE_LIMIT_WINDOW_MS: '1000',
      RATE_LIMIT_MAX: '5',
      LOGIN_RATE_LIMIT_WINDOW_MS: '60000',
      LOGIN_RATE_LIMIT_MAX: '2',
      RATE_LIMIT_MAX_KEYS: '50',
      WORK_SESSION_KEEPALIVE_MS: '1000',
      WORK_SESSION_HEARTBEAT_MS: '500',
      WORK_SESSION_SLEEP_AFTER_MS: '2000',
    };

    expect(validateEnvironment(config)).toBe(config);
  });

  it.each([
    ['RATE_LIMIT_MAX', '0', 'RATE_LIMIT_MAX must be a positive integer'],
    [
      'LOGIN_RATE_LIMIT_WINDOW_MS',
      '1.5',
      'LOGIN_RATE_LIMIT_WINDOW_MS must be a positive integer',
    ],
    [
      'RATE_LIMIT_MAX_KEYS',
      '100001',
      'RATE_LIMIT_MAX_KEYS must not exceed 100000',
    ],
    [
      'WORK_SESSION_KEEPALIVE_MS',
      '0',
      'WORK_SESSION_KEEPALIVE_MS must be a positive integer',
    ],
    [
      'WORK_SESSION_HEARTBEAT_MS',
      '3600001',
      'WORK_SESSION_HEARTBEAT_MS must not exceed 3600000',
    ],
    [
      'WORK_SESSION_SLEEP_AFTER_MS',
      '1.5',
      'WORK_SESSION_SLEEP_AFTER_MS must be a positive integer',
    ],
  ])('rejects invalid %s', (name, value, message) => {
    expect(() => validateEnvironment({ ...validBase, [name]: value })).toThrow(
      message
    );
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
