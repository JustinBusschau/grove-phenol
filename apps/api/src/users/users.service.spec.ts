import { UsersService } from './users.service';

describe('UsersService', () => {
  it('returns an empty user list while the endpoint is a stub', async () => {
    await expect(new UsersService().findAll()).resolves.toEqual([]);
  });
});
