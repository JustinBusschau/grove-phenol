import { ROLES_KEY } from '../auth/roles.decorator';
import { AvailabilityController } from './availability.controller';

describe('AvailabilityController', () => {
  const service = {
    wake: jest.fn(),
    keepalive: jest.fn(),
    getStatus: jest.fn(),
  };
  const controller = new AvailabilityController(service as never);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('delegates wake, keepalive and status calls to the service', async () => {
    await controller.wake();
    await controller.keepalive();
    await controller.status();

    expect(service.wake).toHaveBeenCalledTimes(1);
    expect(service.keepalive).toHaveBeenCalledTimes(1);
    expect(service.getStatus).toHaveBeenCalledTimes(1);
  });

  it('keeps the wake and keepalive routes public', () => {
    expect(
      Reflect.getMetadata(ROLES_KEY, AvailabilityController.prototype.wake)
    ).toBeUndefined();
    expect(
      Reflect.getMetadata(
        ROLES_KEY,
        AvailabilityController.prototype.keepalive
      )
    ).toBeUndefined();
  });
});
