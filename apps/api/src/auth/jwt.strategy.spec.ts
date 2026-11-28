import { JwtStrategy } from './jwt.strategy';
import { JwtPayload } from './types';

describe('JwtStrategy', () => {
  const originalSecret = process.env.JWT_SECRET;

  beforeAll(() => {
    process.env.JWT_SECRET = 'test-only-secret';
  });

  afterAll(() => {
    if (originalSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = originalSecret;
    }
  });

  it('maps a JWT payload to the request user shape', async () => {
    const strategy = new JwtStrategy();
    const payload: JwtPayload = {
      sub: 'user-1',
      email: 'clinician@phenol.local',
      role: 'CLINICIAN',
      iat: 1,
      exp: 2,
    };

    await expect(strategy.validate(payload)).resolves.toEqual({
      userId: 'user-1',
      email: 'clinician@phenol.local',
      role: 'CLINICIAN',
    });
  });
});
