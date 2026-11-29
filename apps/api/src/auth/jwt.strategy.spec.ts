import { ConfigService } from '@nestjs/config';
import { JwtStrategy } from './jwt.strategy';
import { JwtPayload } from './types';

describe('JwtStrategy', () => {
  it('maps a JWT payload to the request user shape', async () => {
    const configService = {
      getOrThrow: jest.fn().mockReturnValue('test-only-secret'),
    } as unknown as ConfigService;
    const strategy = new JwtStrategy(configService);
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
    expect(configService.getOrThrow).toHaveBeenCalledWith('JWT_SECRET');
  });
});
