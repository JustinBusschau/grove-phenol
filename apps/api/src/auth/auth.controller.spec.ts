import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';

describe('AuthController', () => {
  it('delegates login to the auth service without changing the payload', async () => {
    const dto: LoginDto = { email: 'admin@phenol.local', password: 'password' };
    const result = { access_token: 'token', user: { id: '1', email: dto.email, role: 'ADMIN' } };
    const authService = { login: jest.fn().mockResolvedValue(result) } as unknown as AuthService;
    const controller = new AuthController(authService);

    await expect(controller.login(dto)).resolves.toEqual(result);
    expect(authService.login).toHaveBeenCalledWith(dto);
  });
});
