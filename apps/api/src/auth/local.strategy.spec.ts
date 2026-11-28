import { LocalStrategy } from './local.strategy';
import { AuthService } from './auth.service';
import { UserWithoutPassword } from './types';

describe('LocalStrategy', () => {
  const user: UserWithoutPassword = {
    id: 'user-1',
    email: 'clinician@phenol.local',
    firstName: 'Test',
    lastName: 'Clinician',
    role: { id: 'role-1', name: 'CLINICIAN' },
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  it('returns the validated user', async () => {
    const authService = {
      validateUser: jest.fn().mockResolvedValue(user),
    } as unknown as AuthService;
    const strategy = new LocalStrategy(authService);

    await expect(strategy.validate(user.email, 'password')).resolves.toEqual(user);
    expect(authService.validateUser).toHaveBeenCalledWith(user.email, 'password');
  });

  it('rejects invalid credentials', async () => {
    const authService = {
      validateUser: jest.fn().mockResolvedValue(null),
    } as unknown as AuthService;
    const strategy = new LocalStrategy(authService);

    await expect(strategy.validate(user.email, 'wrong')).rejects.toThrow('Invalid credentials');
  });
});
