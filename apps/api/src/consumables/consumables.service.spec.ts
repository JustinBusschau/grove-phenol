import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AuthenticatedUser } from '../auth/types';
import { AuditContext } from '../common/audit/audit-context';
import { PrismaService } from '../common/prisma/prisma.module';
import { ConsumablesService } from './consumables.service';

interface PrismaMocks {
  $transaction: jest.Mock;
  consumable: {
    findMany: jest.Mock;
    findUnique: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
  };
  processTemplateConsumable: {
    count: jest.Mock;
  };
  auditEvent: {
    create: jest.Mock;
  };
}

describe('ConsumablesService', () => {
  let service: ConsumablesService;
  let prismaMocks: PrismaMocks;

  const admin: AuthenticatedUser = {
    id: 'admin-1',
    email: 'admin@phenol.local',
    role: 'ADMIN',
  };
  const clinician: AuthenticatedUser = {
    id: 'clinician-1',
    email: 'clinician@phenol.local',
    role: 'CLINICIAN',
  };
  const audit: AuditContext = {
    ipAddress: '198.51.100.20',
    userAgent: 'Phenol web/1.0',
  };

  beforeEach(async () => {
    prismaMocks = {
      $transaction: jest.fn(),
      consumable: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      processTemplateConsumable: {
        count: jest.fn().mockResolvedValue(0),
      },
      auditEvent: {
        create: jest.fn(),
      },
    };
    prismaMocks.$transaction.mockImplementation(
      async (callback: (tx: PrismaMocks) => unknown) => callback(prismaMocks)
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ConsumablesService,
        { provide: PrismaService, useValue: prismaMocks },
      ],
    }).compile();

    service = module.get<ConsumablesService>(ConsumablesService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('lists active consumables by name', async () => {
    prismaMocks.consumable.findMany.mockResolvedValue([]);

    await expect(service.findAll()).resolves.toEqual([]);
    expect(prismaMocks.consumable.findMany).toHaveBeenCalledWith({
      where: { isActive: true },
      orderBy: { name: 'asc' },
    });
  });

  it('creates a consumable and audits it', async () => {
    const consumable = {
      id: 'consumable-1',
      name: 'Alcohol swab',
      description: 'Single-use wipe',
      stockCount: 100,
      isActive: true,
      trackingMode: 'DISCRETE',
      isInUse: false,
    };
    prismaMocks.consumable.findUnique.mockResolvedValue(null);
    prismaMocks.consumable.create.mockResolvedValue(consumable);

    await expect(
      service.create(
        {
          name: 'Alcohol swab',
          description: 'Single-use wipe',
          stockCount: 100,
        },
        admin,
        audit
      )
    ).resolves.toEqual(consumable);

    expect(prismaMocks.consumable.create).toHaveBeenCalledWith({
      data: {
        name: 'Alcohol swab',
        description: 'Single-use wipe',
        stockCount: 100,
        trackingMode: 'DISCRETE',
        isInUse: false,
      },
    });
    expect(prismaMocks.auditEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: admin.id,
        action: 'CREATE_CONSUMABLE',
        resourceType: 'Consumable',
        resourceId: 'consumable-1',
        newValues: {
          id: 'consumable-1',
          name: 'Alcohol swab',
          stockCount: 100,
          isActive: true,
          trackingMode: 'DISCRETE',
          isInUse: false,
        },
        ipAddress: audit.ipAddress,
        userAgent: audit.userAgent,
      }),
    });
  });

  it('refuses a duplicate consumable name', async () => {
    prismaMocks.consumable.findUnique.mockResolvedValue({ id: 'existing' });

    await expect(
      service.create({ name: 'Alcohol swab', stockCount: 1 }, admin, audit)
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prismaMocks.consumable.create).not.toHaveBeenCalled();
  });

  it('updates a consumable and records old and new values', async () => {
    const existing = {
      id: 'consumable-1',
      name: 'Alcohol swab',
      description: null,
      stockCount: 100,
      isActive: true,
    };
    prismaMocks.consumable.findUnique
      .mockResolvedValueOnce(existing)
      .mockResolvedValueOnce(null);
    prismaMocks.consumable.update.mockResolvedValue({
      ...existing,
      name: 'Alcohol wipe',
      stockCount: 90,
    });

    await service.update(
      'consumable-1',
      { name: 'Alcohol wipe', stockCount: 90 },
      admin,
      audit
    );

    expect(prismaMocks.auditEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'UPDATE_CONSUMABLE',
        oldValues: expect.objectContaining({
          name: 'Alcohol swab',
          stockCount: 100,
        }),
        newValues: expect.objectContaining({
          name: 'Alcohol wipe',
          stockCount: 90,
        }),
      }),
    });
  });

  it('lets a clinician set the stock count and audits the change', async () => {
    const existing = {
      id: 'consumable-1',
      name: 'Alcohol swab',
      description: null,
      stockCount: 100,
      isActive: true,
    };
    prismaMocks.consumable.findUnique.mockResolvedValue(existing);
    prismaMocks.consumable.update.mockResolvedValue({
      ...existing,
      stockCount: 72,
    });

    await expect(
      service.adjustStock(
        'consumable-1',
        { stockCount: 72, reason: 'Physical count' },
        clinician,
        audit
      )
    ).resolves.toEqual({ ...existing, stockCount: 72 });

    expect(prismaMocks.auditEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: clinician.id,
        action: 'ADJUST_CONSUMABLE_STOCK',
        oldValues: { stockCount: 100 },
        newValues: { stockCount: 72, reason: 'Physical count' },
      }),
    });
  });

  it('records the correction reason when a clinician adjusts stock', async () => {
    const existing = {
      id: 'consumable-1',
      name: 'Alcohol swab',
      description: null,
      stockCount: 100,
      isActive: true,
    };
    prismaMocks.consumable.findUnique.mockResolvedValue(existing);
    prismaMocks.consumable.update.mockResolvedValue({
      ...existing,
      stockCount: 72,
    });

    await service.adjustStock(
      'consumable-1',
      { stockCount: 72, reason: 'Physical count in the stock cupboard' },
      clinician,
      audit
    );

    expect(prismaMocks.auditEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'ADJUST_CONSUMABLE_STOCK',
        newValues: {
          stockCount: 72,
          reason: 'Physical count in the stock cupboard',
        },
      }),
    });
  });

  it('deactivates a consumable without deleting it', async () => {
    const existing = {
      id: 'consumable-1',
      name: 'Alcohol swab',
      isActive: true,
      stockCount: 4,
      description: null,
    };
    prismaMocks.consumable.findUnique.mockResolvedValue(existing);
    prismaMocks.consumable.update.mockResolvedValue({
      ...existing,
      isActive: false,
    });

    await service.deactivate('consumable-1', admin, audit);

    expect(prismaMocks.consumable.update).toHaveBeenCalledWith({
      where: { id: 'consumable-1' },
      data: { isActive: false },
    });
  });

  it('refuses to deactivate a consumable used by an active template', async () => {
    prismaMocks.consumable.findUnique.mockResolvedValue({
      id: 'consumable-1',
      name: 'Alcohol swab',
      isActive: true,
      stockCount: 4,
      description: null,
    });
    prismaMocks.processTemplateConsumable.count.mockResolvedValue(1);

    await expect(
      service.deactivate('consumable-1', admin, audit)
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prismaMocks.consumable.update).not.toHaveBeenCalled();
  });

  it('returns a consumable by ID', async () => {
    const consumable = {
      id: 'consumable-1',
      name: 'Alcohol swab',
      stockCount: 100,
      isActive: true,
    };
    prismaMocks.consumable.findUnique.mockResolvedValue(consumable);

    await expect(service.findById('consumable-1')).resolves.toEqual(consumable);
  });

  it('throws when a consumable is missing', async () => {
    prismaMocks.consumable.findUnique.mockResolvedValue(null);

    await expect(service.findById('missing')).rejects.toBeInstanceOf(
      NotFoundException
    );
  });

  it('refuses to update a missing consumable', async () => {
    prismaMocks.consumable.findUnique.mockResolvedValue(null);

    await expect(
      service.update('missing', { stockCount: 1 }, admin, audit)
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prismaMocks.consumable.update).not.toHaveBeenCalled();
  });

  it('refuses to rename a consumable to an existing name', async () => {
    prismaMocks.consumable.findUnique
      .mockResolvedValueOnce({
        id: 'consumable-1',
        name: 'Alcohol swab',
        stockCount: 100,
        isActive: true,
      })
      .mockResolvedValueOnce({ id: 'consumable-2' });

    await expect(
      service.update('consumable-1', { name: 'Alcohol wipe' }, admin, audit)
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prismaMocks.consumable.update).not.toHaveBeenCalled();
  });

  it('refuses to deactivate a missing consumable', async () => {
    prismaMocks.consumable.findUnique.mockResolvedValue(null);

    await expect(
      service.deactivate('missing', admin, audit)
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prismaMocks.consumable.update).not.toHaveBeenCalled();
  });

  it('refuses to adjust stock for a missing consumable', async () => {
    prismaMocks.consumable.findUnique.mockResolvedValue(null);

    await expect(
      service.adjustStock(
        'missing',
        { stockCount: 1, reason: 'Physical count' },
        clinician,
        audit
      )
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
