import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AuthenticatedUser } from '../auth/types';
import { AuditContext } from '../common/audit/audit-context';
import { PrismaService } from '../common/prisma/prisma.module';
import { MedicationsService } from './medications.service';

interface PrismaMocks {
  $transaction: jest.Mock;
  medication: {
    findMany: jest.Mock;
    findUnique: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
  };
  medicationVariant: {
    findFirst: jest.Mock;
    findMany: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
  };
  medicationStockDelivery: {
    create: jest.Mock;
  };
  medicationStockVial: {
    findMany: jest.Mock;
    findFirst: jest.Mock;
    count: jest.Mock;
    update: jest.Mock;
  };
  auditEvent: {
    create: jest.Mock;
  };
}

describe('MedicationsService', () => {
  let service: MedicationsService;
  let prismaMocks: PrismaMocks;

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
      medication: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      medicationVariant: {
        findFirst: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      medicationStockDelivery: {
        create: jest.fn(),
      },
      medicationStockVial: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        count: jest.fn(),
        update: jest.fn(),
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
        MedicationsService,
        { provide: PrismaService, useValue: prismaMocks },
      ],
    }).compile();

    service = module.get<MedicationsService>(MedicationsService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('findAll', () => {
    it('returns active medications ordered by name', async () => {
      prismaMocks.medication.findMany.mockResolvedValue([]);
      await expect(service.findAll()).resolves.toEqual([]);
      expect(prismaMocks.medication.findMany).toHaveBeenCalledWith({
        where: { isActive: true },
        orderBy: { name: 'asc' },
        include: {
          _count: {
            select: { processTemplates: { where: { isActive: true } } },
          },
        },
      });
    });
  });

  describe('findById', () => {
    it('returns a medication with variants, deliveries and expiry-ordered available vials', async () => {
      const med = { id: 'med-1', name: 'Preparation H' };
      const vials = [{ id: 'vial-1', expiry: '04/2027' }];
      prismaMocks.medication.findUnique.mockResolvedValue(med);
      prismaMocks.medicationStockVial.findMany.mockResolvedValue(vials);

      await expect(service.findById('med-1')).resolves.toEqual({
        ...med,
        availableVials: vials,
      });
      expect(prismaMocks.medication.findUnique).toHaveBeenCalledWith({
        where: { id: 'med-1' },
        include: expect.objectContaining({
          variants: {
            where: { isActive: true },
            orderBy: { createdAt: 'asc' },
          },
          stockDeliveries: expect.any(Object),
          processTemplates: expect.any(Object),
          _count: expect.any(Object),
        }),
      });
      expect(prismaMocks.medicationStockVial.findMany).toHaveBeenCalledWith({
        where: {
          isAvailable: true,
          delivery: { medicationId: 'med-1' },
          variant: { isActive: true },
        },
        include: expect.any(Object),
        orderBy: [
          { expiresAt: 'asc' },
          { delivery: { receivedAt: 'desc' } },
          { id: 'asc' },
        ],
      });
    });

    it('throws when not found', async () => {
      prismaMocks.medication.findUnique.mockResolvedValue(null);
      await expect(service.findById('999')).rejects.toBeInstanceOf(
        NotFoundException
      );
    });
  });

  describe('create', () => {
    it('creates a medication and audits the action', async () => {
      const data = {
        name: 'Immunoglobulin',
        description: 'IV infusion',
        concentration: '10g',
        unit: 'vial',
      };
      const created = { id: 'med-1', ...data, isActive: true };
      prismaMocks.medication.create.mockResolvedValue(created);

      await expect(service.create(data, clinician, audit)).resolves.toEqual(
        created
      );
      expect(prismaMocks.auditEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: clinician.id,
          action: 'CREATE_MEDICATION',
          resourceType: 'Medication',
          resourceId: 'med-1',
        }),
      });
    });
  });

  describe('update', () => {
    it('updates a medication and audits the change', async () => {
      prismaMocks.medication.findUnique.mockResolvedValue({
        id: 'med-1',
        name: 'Old',
        description: null,
        concentration: '1g',
        unit: 'vial',
        isActive: true,
      });
      const updated = {
        id: 'med-1',
        name: 'New',
        description: null,
        concentration: '1g',
        unit: 'vial',
        isActive: true,
      };
      prismaMocks.medication.update.mockResolvedValue(updated);

      await expect(
        service.update('med-1', { name: 'New' }, clinician, audit)
      ).resolves.toEqual(updated);
      expect(prismaMocks.auditEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: 'UPDATE_MEDICATION',
          resourceId: 'med-1',
        }),
      });
    });

    it('throws when updating missing medication', async () => {
      prismaMocks.medication.findUnique.mockResolvedValue(null);
      await expect(
        service.update('missing', { name: 'x' }, clinician, audit)
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('deactivate', () => {
    it('deactivates and audits', async () => {
      prismaMocks.medication.findUnique.mockResolvedValue({
        id: 'med-1',
        isActive: true,
      });
      prismaMocks.medication.update.mockResolvedValue({
        id: 'med-1',
        isActive: false,
      });
      await expect(
        service.deactivate('med-1', clinician, audit)
      ).resolves.toEqual({
        id: 'med-1',
        isActive: false,
      });
      expect(prismaMocks.auditEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: 'DEACTIVATE_MEDICATION',
          resourceId: 'med-1',
        }),
      });
    });

    it('throws when missing', async () => {
      prismaMocks.medication.findUnique.mockResolvedValue(null);
      await expect(
        service.deactivate('missing', clinician, audit)
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('variants', () => {
    it('creates a pack-size variant and audits it', async () => {
      prismaMocks.medication.findUnique.mockResolvedValue({ id: 'med-1' });
      prismaMocks.medicationVariant.create.mockResolvedValue({
        id: 'var-1',
        medicationId: 'med-1',
        label: '10 mL vial',
        packSize: '10mL',
        isActive: true,
      });

      await expect(
        service.createVariant(
          'med-1',
          { label: '10 mL vial', packSize: '10mL' },
          clinician,
          audit
        )
      ).resolves.toMatchObject({ id: 'var-1', packSize: '10mL' });
      expect(prismaMocks.medicationVariant.create).toHaveBeenCalledWith({
        data: {
          medicationId: 'med-1',
          label: '10 mL vial',
          packSize: '10mL',
          isActive: true,
        },
      });
      expect(prismaMocks.auditEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: 'CREATE_MEDICATION_VARIANT',
          resourceId: 'var-1',
        }),
      });
    });

    it('refuses a duplicate pack size for the same medication', async () => {
      prismaMocks.medication.findUnique.mockResolvedValue({ id: 'med-1' });
      prismaMocks.medicationVariant.findFirst.mockResolvedValue({
        id: 'var-1',
      });

      await expect(
        service.createVariant(
          'med-1',
          { label: '10 mL vial', packSize: '10mL' },
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prismaMocks.medicationVariant.create).not.toHaveBeenCalled();
    });

    it('updates a pack-size variant and audits it', async () => {
      prismaMocks.medicationVariant.findFirst.mockResolvedValue({
        id: 'var-1',
        medicationId: 'med-1',
        label: 'Old',
        packSize: '5mL',
        isActive: true,
      });
      prismaMocks.medicationVariant.update.mockResolvedValue({
        id: 'var-1',
        medicationId: 'med-1',
        label: 'New',
        packSize: '5mL',
        isActive: true,
      });

      await expect(
        service.updateVariant(
          'med-1',
          'var-1',
          { label: 'New' },
          clinician,
          audit
        )
      ).resolves.toMatchObject({ label: 'New' });
      expect(prismaMocks.auditEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: 'UPDATE_MEDICATION_VARIANT',
          resourceId: 'var-1',
        }),
      });
    });

    it('does not deactivate a variant through update while stock is available', async () => {
      prismaMocks.medicationVariant.findFirst.mockResolvedValue({
        id: 'var-1',
        medicationId: 'med-1',
        label: '10 mL vial',
        packSize: '10mL',
        isActive: true,
      });
      prismaMocks.medicationStockVial.count.mockResolvedValue(2);

      await expect(
        service.updateVariant(
          'med-1',
          'var-1',
          { isActive: false },
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prismaMocks.medicationVariant.update).not.toHaveBeenCalled();
      expect(prismaMocks.auditEvent.create).not.toHaveBeenCalled();
    });

    it('deactivates a variant with no available vials', async () => {
      prismaMocks.medicationVariant.findFirst.mockResolvedValue({
        id: 'var-1',
        isActive: true,
      });
      prismaMocks.medicationStockVial.count.mockResolvedValue(0);
      prismaMocks.medicationVariant.update.mockResolvedValue({
        id: 'var-1',
        isActive: false,
      });

      await expect(
        service.deactivateVariant('med-1', 'var-1', clinician, audit)
      ).resolves.toEqual({ id: 'var-1', isActive: false });
      expect(prismaMocks.auditEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: 'DEACTIVATE_MEDICATION_VARIANT',
          resourceId: 'var-1',
        }),
      });
    });

    it('refuses to deactivate a variant that still has stock', async () => {
      prismaMocks.medicationVariant.findFirst.mockResolvedValue({
        id: 'var-1',
        isActive: true,
      });
      prismaMocks.medicationStockVial.count.mockResolvedValue(4);

      await expect(
        service.deactivateVariant('med-1', 'var-1', clinician, audit)
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prismaMocks.medicationVariant.update).not.toHaveBeenCalled();
    });

    it('throws when a variant is missing', async () => {
      prismaMocks.medicationVariant.findFirst.mockResolvedValue(null);
      await expect(
        service.updateVariant(
          'med-1',
          'missing',
          { label: 'x' },
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('refuses to create a variant for a missing medication', async () => {
      prismaMocks.medication.findUnique.mockResolvedValue(null);

      await expect(
        service.createVariant(
          'missing',
          { label: '10 mL vial', packSize: '10mL' },
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prismaMocks.medicationVariant.create).not.toHaveBeenCalled();
    });

    it('refuses to move a variant onto an existing pack size', async () => {
      prismaMocks.medicationVariant.findFirst
        .mockResolvedValueOnce({
          id: 'var-1',
          medicationId: 'med-1',
          label: '5 mL vial',
          packSize: '5mL',
          isActive: true,
        })
        .mockResolvedValueOnce({ id: 'var-2' });

      await expect(
        service.updateVariant(
          'med-1',
          'var-1',
          { packSize: '10mL' },
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prismaMocks.medicationVariant.update).not.toHaveBeenCalled();
    });

    it('refuses to deactivate a missing variant', async () => {
      prismaMocks.medicationVariant.findFirst.mockResolvedValue(null);

      await expect(
        service.deactivateVariant('med-1', 'missing', clinician, audit)
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prismaMocks.medicationVariant.update).not.toHaveBeenCalled();
    });
  });

  describe('createStockDelivery', () => {
    const payload = {
      receivedAt: '2026-03-01',
      supplierReference: 'DEL-1',
      vials: [
        {
          variantId: 'var-1',
          lotNumber: 'PH-123Q',
          expiry: '04/2027',
          quantity: 12,
        },
        {
          variantId: 'var-2',
          lotNumber: 'PH-156K',
          expiry: '2027-06-30',
          quantity: 3,
        },
      ],
    };

    it('creates one vial per unit and audits the delivery', async () => {
      prismaMocks.medication.findUnique.mockResolvedValue({ id: 'med-1' });
      prismaMocks.medicationVariant.findMany.mockResolvedValue([
        { id: 'var-1' },
        { id: 'var-2' },
      ]);
      prismaMocks.medicationStockDelivery.create.mockResolvedValue({
        id: 'delivery-1',
        vials: new Array(15).fill({ id: 'vial-1' }),
      });

      await expect(
        service.createStockDelivery('med-1', payload, clinician, audit)
      ).resolves.toMatchObject({ id: 'delivery-1' });

      const createArgs =
        prismaMocks.medicationStockDelivery.create.mock.calls[0][0];
      expect(createArgs.data.vials.create).toHaveLength(15);
      expect(createArgs.data.vials.create[0]).toEqual({
        variantId: 'var-1',
        lotNumber: 'PH-123Q',
        expiry: '04/2027',
        expiresAt: new Date(Date.UTC(2027, 4, 0)),
      });
      expect(prismaMocks.auditEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: 'CREATE_MEDICATION_STOCK_DELIVERY',
          resourceId: 'delivery-1',
        }),
      });
    });

    it('rejects an unknown active variant', async () => {
      prismaMocks.medication.findUnique.mockResolvedValue({ id: 'med-1' });
      prismaMocks.medicationVariant.findMany.mockResolvedValue([
        { id: 'var-1' },
      ]);

      await expect(
        service.createStockDelivery('med-1', payload, clinician, audit)
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prismaMocks.medicationStockDelivery.create).not.toHaveBeenCalled();
    });

    it('rejects an unparseable expiry', async () => {
      prismaMocks.medication.findUnique.mockResolvedValue({ id: 'med-1' });
      prismaMocks.medicationVariant.findMany.mockResolvedValue([
        { id: 'var-1' },
        { id: 'var-2' },
      ]);

      await expect(
        service.createStockDelivery(
          'med-1',
          {
            ...payload,
            vials: [{ ...payload.vials[0], expiry: 'not-a-date' }],
          },
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prismaMocks.medicationStockDelivery.create).not.toHaveBeenCalled();
    });

    it('accepts a year-and-month expiry', async () => {
      prismaMocks.medication.findUnique.mockResolvedValue({ id: 'med-1' });
      prismaMocks.medicationVariant.findMany.mockResolvedValue([
        { id: 'var-1' },
      ]);
      prismaMocks.medicationStockDelivery.create.mockResolvedValue({
        id: 'delivery-1',
        vials: [{ id: 'vial-1' }],
      });

      await service.createStockDelivery(
        'med-1',
        {
          ...payload,
          vials: [{ ...payload.vials[0], expiry: '2027-06', quantity: 1 }],
        },
        clinician,
        audit
      );

      const createArgs =
        prismaMocks.medicationStockDelivery.create.mock.calls[0][0];
      expect(createArgs.data.vials.create[0].expiresAt).toEqual(
        new Date(Date.UTC(2027, 6, 0))
      );
    });

    it('rejects a year-and-month expiry with an invalid month', async () => {
      prismaMocks.medication.findUnique.mockResolvedValue({ id: 'med-1' });
      prismaMocks.medicationVariant.findMany.mockResolvedValue([
        { id: 'var-1' },
      ]);

      await expect(
        service.createStockDelivery(
          'med-1',
          {
            ...payload,
            vials: [{ ...payload.vials[0], expiry: '2027-13' }],
          },
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prismaMocks.medicationStockDelivery.create).not.toHaveBeenCalled();
    });

    it('rejects a delivery for a missing medication', async () => {
      prismaMocks.medication.findUnique.mockResolvedValue(null);

      await expect(
        service.createStockDelivery('missing', payload, clinician, audit)
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prismaMocks.medicationStockDelivery.create).not.toHaveBeenCalled();
    });
  });

  describe('updateStockVial', () => {
    it('marks a vial unavailable and audits it', async () => {
      prismaMocks.medicationStockVial.findFirst.mockResolvedValue({
        id: 'vial-1',
        isAvailable: true,
      });
      prismaMocks.medicationStockVial.update.mockResolvedValue({
        id: 'vial-1',
        isAvailable: false,
      });

      await expect(
        service.updateStockVial(
          'med-1',
          'vial-1',
          { isAvailable: false, reason: 'Damaged stock' },
          clinician,
          audit
        )
      ).resolves.toEqual({ id: 'vial-1', isAvailable: false });
      expect(prismaMocks.auditEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: 'UPDATE_MEDICATION_STOCK_VIAL',
          resourceId: 'vial-1',
        }),
      });
    });

    it('records the correction reason when a vial is marked unavailable', async () => {
      prismaMocks.medicationStockVial.findFirst.mockResolvedValue({
        id: 'vial-1',
        isAvailable: true,
      });
      prismaMocks.medicationStockVial.update.mockResolvedValue({
        id: 'vial-1',
        isAvailable: false,
      });

      await service.updateStockVial(
        'med-1',
        'vial-1',
        { isAvailable: false, reason: 'Damaged during stock take' },
        clinician,
        audit
      );

      expect(prismaMocks.auditEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: 'UPDATE_MEDICATION_STOCK_VIAL',
          newValues: {
            isAvailable: false,
            reason: 'Damaged during stock take',
          },
        }),
      });
    });

    it('refuses to make an administered vial available again', async () => {
      prismaMocks.medicationStockVial.findFirst.mockResolvedValue({
        id: 'vial-1',
        isAvailable: false,
        administeredAt: new Date('2026-01-01T10:00:00.000Z'),
      });

      await expect(
        service.updateStockVial(
          'med-1',
          'vial-1',
          { isAvailable: true, reason: 'Correcting a stock take error' },
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prismaMocks.medicationStockVial.update).not.toHaveBeenCalled();
    });

    it('throws when the vial is missing', async () => {
      prismaMocks.medicationStockVial.findFirst.mockResolvedValue(null);
      await expect(
        service.updateStockVial(
          'med-1',
          'missing',
          { isAvailable: false, reason: 'Damaged stock' },
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
