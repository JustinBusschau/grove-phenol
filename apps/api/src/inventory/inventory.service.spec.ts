import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../common/prisma/prisma.module';
import { InventoryService } from './inventory.service';

interface PrismaMocks {
  consumable: {
    findMany: jest.Mock;
  };
  medication: {
    findMany: jest.Mock;
  };
}

describe('InventoryService', () => {
  let service: InventoryService;
  let prismaMocks: PrismaMocks;

  const consumables = [
    {
      id: 'consumable-1',
      name: 'Alcohol swab',
      description: 'Single-use wipe',
      stockCount: 100,
      isActive: true,
      trackingMode: 'DISCRETE',
      isInUse: false,
    },
    {
      id: 'consumable-2',
      name: 'Glucose gel',
      description: null,
      stockCount: 1,
      isActive: true,
      trackingMode: 'CONTINUOUS',
      isInUse: true,
    },
  ];

  const medication = {
    id: 'medication-1',
    name: 'Immunoglobulin',
    description: 'SCIG infusion',
    concentration: '10g',
    unit: 'vial',
    variants: [
      { id: 'variant-1', label: '10 mL vial', packSize: '10mL', isActive: true },
      { id: 'variant-2', label: '20 mL vial', packSize: '20mL', isActive: true },
    ],
    stockDeliveries: [
      {
        id: 'delivery-1',
        receivedAt: new Date('2026-01-15T00:00:00.000Z'),
        supplierReference: 'DEL-1',
        vials: [
          {
            id: 'vial-1',
            variantId: 'variant-1',
            lotNumber: 'PH-123Q',
            expiry: '04/2027',
            expiresAt: new Date('2027-04-01T00:00:00.000Z'),
            isAvailable: true,
            administeredAt: null,
            variant: {
              id: 'variant-1',
              label: '10 mL vial',
              packSize: '10mL',
            },
          },
          {
            id: 'vial-2',
            variantId: 'variant-2',
            lotNumber: 'PH-156K',
            expiry: '06/2027',
            expiresAt: new Date('2027-06-01T00:00:00.000Z'),
            isAvailable: false,
            administeredAt: null,
            variant: {
              id: 'variant-2',
              label: '20 mL vial',
              packSize: '20mL',
            },
          },
        ],
      },
    ],
  };

  beforeEach(async () => {
    prismaMocks = {
      consumable: {
        findMany: jest.fn().mockResolvedValue(consumables),
      },
      medication: {
        findMany: jest.fn().mockResolvedValue([medication]),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InventoryService,
        { provide: PrismaService, useValue: prismaMocks },
      ],
    }).compile();

    service = module.get<InventoryService>(InventoryService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('returns active consumables and medication vials with available counts', async () => {
    const result = await service.getInventory();

    expect(result).toEqual({
      consumables,
      medications: [
        {
          id: 'medication-1',
          name: 'Immunoglobulin',
          description: 'SCIG infusion',
          concentration: '10g',
          unit: 'vial',
          variants: medication.variants,
          availableVialCount: 1,
          vials: [
            {
              id: 'vial-1',
              variantId: 'variant-1',
              variantLabel: '10 mL vial',
              packSize: '10mL',
              lotNumber: 'PH-123Q',
              expiry: '04/2027',
              expiresAt: medication.stockDeliveries[0].vials[0].expiresAt,
              isAvailable: true,
              deliveryId: 'delivery-1',
              receivedAt: medication.stockDeliveries[0].receivedAt,
              supplierReference: 'DEL-1',
            },
            {
              id: 'vial-2',
              variantId: 'variant-2',
              variantLabel: '20 mL vial',
              packSize: '20mL',
              lotNumber: 'PH-156K',
              expiry: '06/2027',
              expiresAt: medication.stockDeliveries[0].vials[1].expiresAt,
              isAvailable: false,
              deliveryId: 'delivery-1',
              receivedAt: medication.stockDeliveries[0].receivedAt,
              supplierReference: 'DEL-1',
            },
          ],
        },
      ],
    });

    expect(prismaMocks.consumable.findMany).toHaveBeenCalledWith({
      where: { isActive: true },
      orderBy: { name: 'asc' },
    });
    expect(prismaMocks.medication.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { isActive: true },
        orderBy: { name: 'asc' },
        include: expect.objectContaining({
          variants: {
            where: { isActive: true },
            orderBy: { createdAt: 'asc' },
          },
          stockDeliveries: expect.objectContaining({
            orderBy: { receivedAt: 'desc' },
            include: {
              vials: expect.objectContaining({
                where: { administeredAt: null },
              }),
            },
          }),
        }),
      })
    );
  });

  it('returns an empty vial list for a medication without stock', async () => {
    prismaMocks.medication.findMany.mockResolvedValue([
      {
        ...medication,
        stockDeliveries: [],
      },
    ]);

    const result = await service.getInventory();

    expect(result.medications[0].availableVialCount).toBe(0);
    expect(result.medications[0].vials).toEqual([]);
  });
});
