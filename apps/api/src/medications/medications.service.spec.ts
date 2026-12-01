import { NotFoundException } from '@nestjs/common';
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
    create: jest.Mock;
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
        create: jest.fn(),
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
    it('returns a medication with templates when found', async () => {
      const med = { id: '1', name: 'Aspirin' };
      prismaMocks.medication.findUnique.mockResolvedValue(med);
      await expect(service.findById('1')).resolves.toEqual(med);
      expect(prismaMocks.medication.findUnique).toHaveBeenCalledWith({
        where: { id: '1' },
        include: {
          variants: {
            where: { isActive: true },
            orderBy: { createdAt: 'asc' },
          },
          processTemplates: {
            where: { isActive: true },
            orderBy: { updatedAt: 'desc' },
            take: 5,
          },
          _count: {
            select: { processTemplates: { where: { isActive: true } } },
          },
        },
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

  describe('createVariant', () => {
    it('creates a variant and audits it', async () => {
      prismaMocks.medication.findUnique.mockResolvedValue({ id: 'med-1' });
      prismaMocks.medicationVariant.create.mockResolvedValue({
        id: 'var-1',
        medicationId: 'med-1',
        label: '5 mL vial',
        packSize: '5mL',
        lotNumber: 'LOT-1',
        expiry: '2027-06-30',
        stockCount: 5,
        isActive: true,
      });

      await expect(
        service.createVariant(
          'med-1',
          {
            label: '5 mL vial',
            packSize: '5mL',
            lotNumber: 'LOT-1',
            expiry: '2027-06-30',
            stockCount: 5,
          },
          clinician,
          audit
        )
      ).resolves.toMatchObject({ id: 'var-1', stockCount: 5 });

      expect(prismaMocks.auditEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: 'CREATE_MEDICATION_VARIANT',
          resourceType: 'MedicationVariant',
          resourceId: 'var-1',
        }),
      });
    });

    it('throws when medication missing', async () => {
      prismaMocks.medication.findUnique.mockResolvedValue(null);
      await expect(
        service.createVariant(
          'missing',
          {
            label: '5 mL vial',
            packSize: '5mL',
            lotNumber: 'LOT-1',
            expiry: '2027-06-30',
            stockCount: 0,
          },
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('updateVariant', () => {
    it('updates variant and audits', async () => {
      prismaMocks.medicationVariant.findFirst.mockResolvedValue({
        id: 'var-1',
        medicationId: 'med-1',
        label: 'Old',
        packSize: '5mL',
        lotNumber: 'LOT-1',
        expiry: '2027-06-30',
        stockCount: 1,
        isActive: true,
      });
      prismaMocks.medicationVariant.update.mockResolvedValue({
        id: 'var-1',
        medicationId: 'med-1',
        label: 'New',
        packSize: '5mL',
        lotNumber: 'LOT-1',
        expiry: '2027-06-30',
        stockCount: 2,
        isActive: true,
      });

      await expect(
        service.updateVariant(
          'med-1',
          'var-1',
          { label: 'New', stockCount: 2 },
          clinician,
          audit
        )
      ).resolves.toMatchObject({ label: 'New', stockCount: 2 });

      expect(prismaMocks.auditEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: 'UPDATE_MEDICATION_VARIANT',
          resourceId: 'var-1',
        }),
      });
    });

    it('throws when variant missing', async () => {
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
  });

  describe('deactivateVariant', () => {
    it('deactivates variant and audits', async () => {
      prismaMocks.medicationVariant.findFirst.mockResolvedValue({
        id: 'var-1',
        isActive: true,
      });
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

    it('throws when variant missing', async () => {
      prismaMocks.medicationVariant.findFirst.mockResolvedValue(null);
      await expect(
        service.deactivateVariant('med-1', 'missing', clinician, audit)
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
