import { PrismaService } from './prisma.module';

describe('PrismaService', () => {
  it('connects on module init and disconnects on module destroy', async () => {
    const service = Object.create(PrismaService.prototype) as PrismaService;
    const connect = jest.fn().mockResolvedValue(undefined);
    const disconnect = jest.fn().mockResolvedValue(undefined);

    service.$connect = connect as unknown as PrismaService['$connect'];
    service.$disconnect = disconnect as unknown as PrismaService['$disconnect'];

    await service.onModuleInit();
    expect(connect).toHaveBeenCalledTimes(1);

    await service.onModuleDestroy();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });
});
