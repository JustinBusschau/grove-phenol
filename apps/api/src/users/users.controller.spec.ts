import { ROLES_KEY } from '../auth/roles.decorator';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

describe('UsersController', () => {
  it('restricts the stubbed users route to admins', async () => {
    const usersService = {
      findAll: jest.fn().mockResolvedValue([]),
    } as unknown as UsersService;
    const controller = new UsersController(usersService);

    expect(Reflect.getMetadata(ROLES_KEY, controller.findAll)).toEqual([
      'ADMIN',
    ]);
    await expect(controller.findAll()).resolves.toEqual([]);
  });
});
