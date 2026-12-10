import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AuthenticatedUser } from '../auth/types';
import { AuditContext } from '../common/audit/audit-context';
import { PrismaService } from '../common/prisma/prisma.module';
import { ProcessTemplatesService } from './process-templates.service';

interface PrismaMocks {
  $transaction: jest.Mock;
  medication: {
    findUnique: jest.Mock;
  };
  consumable: {
    findUnique: jest.Mock;
  };
  processTemplate: {
    findMany: jest.Mock;
    findFirst: jest.Mock;
    findUnique: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    updateMany: jest.Mock;
  };
  auditEvent: {
    create: jest.Mock;
  };
}

describe('ProcessTemplatesService', () => {
  let service: ProcessTemplatesService;
  let prismaMocks: PrismaMocks;

  const admin: AuthenticatedUser = {
    id: 'admin-1',
    email: 'admin@phenol.local',
    role: 'ADMIN',
  };
  const audit: AuditContext = {
    ipAddress: '198.51.100.20',
    userAgent: 'Phenol web/1.0',
  };

  beforeEach(async () => {
    prismaMocks = {
      $transaction: jest.fn(),
      medication: {
        findUnique: jest.fn(),
      },
      consumable: {
        findUnique: jest.fn(),
      },
      processTemplate: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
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
        ProcessTemplatesService,
        { provide: PrismaService, useValue: prismaMocks },
      ],
    }).compile();

    service = module.get<ProcessTemplatesService>(ProcessTemplatesService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('findAll', () => {
    it('returns active templates with medication and ordered steps', async () => {
      prismaMocks.processTemplate.findMany.mockResolvedValue([]);

      await expect(service.findAll()).resolves.toEqual([]);
      expect(prismaMocks.processTemplate.findMany).toHaveBeenCalledWith({
        where: { isActive: true },
        include: {
          medication: {
            select: { id: true, name: true, concentration: true, unit: true },
          },
          steps: {
            orderBy: { order: 'asc' },
            include: { fields: { orderBy: { order: 'asc' } } },
          },
          consumables: {
            orderBy: { order: 'asc' },
            include: {
              consumable: {
                select: {
                  id: true,
                  name: true,
                  description: true,
                  stockCount: true,
                  isActive: true,
                  trackingMode: true,
                },
              },
            },
          },
        },
        orderBy: [{ name: 'asc' }, { version: 'desc' }],
      });
    });

    it('returns archived versions when requested', async () => {
      prismaMocks.processTemplate.findMany.mockResolvedValue([]);

      await expect(service.findAll({ status: 'ARCHIVED' })).resolves.toEqual(
        []
      );
      expect(prismaMocks.processTemplate.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { isActive: false } })
      );
    });
  });

  describe('findById', () => {
    it('returns a template with ordered steps', async () => {
      const template = { id: 'template-1', name: 'SCIg infusion' };
      prismaMocks.processTemplate.findUnique.mockResolvedValue(template);

      await expect(service.findById('template-1')).resolves.toEqual(template);
    });

    it('throws when the template does not exist', async () => {
      prismaMocks.processTemplate.findUnique.mockResolvedValue(null);

      await expect(service.findById('missing')).rejects.toBeInstanceOf(
        NotFoundException
      );
    });
  });

  describe('create', () => {
    it('creates the next version, deactivates the old one and copies ordered steps', async () => {
      const data = {
        name: 'SCIg infusion',
        description: 'Subcutaneous immunoglobulin',
        medicationId: 'med-1',
        steps: [
          {
            title: 'Confirm patient',
            description: 'Check reference',
            order: 1,
          },
          {
            title: 'Prepare infusion',
            description: 'Gather equipment',
            order: 2,
          },
        ],
      };
      const created = {
        id: 'template-2',
        name: 'SCIg infusion',
        version: 3,
        isActive: true,
      };

      prismaMocks.medication.findUnique.mockResolvedValue({ id: 'med-1' });
      prismaMocks.processTemplate.findFirst.mockResolvedValue({ version: 2 });
      prismaMocks.processTemplate.updateMany.mockResolvedValue({ count: 1 });
      prismaMocks.processTemplate.create.mockResolvedValue(created);

      await expect(service.create(data, admin, audit)).resolves.toEqual(
        created
      );

      expect(prismaMocks.processTemplate.updateMany).toHaveBeenCalledWith({
        where: { name: 'SCIg infusion', isActive: true },
        data: { isActive: false },
      });
      expect(prismaMocks.processTemplate.create).toHaveBeenCalledWith({
        data: {
          name: 'SCIg infusion',
          description: 'Subcutaneous immunoglobulin',
          medicationId: 'med-1',
          version: 3,
          isActive: true,
          steps: { create: data.steps },
        },
        include: {
          medication: {
            select: { id: true, name: true, concentration: true, unit: true },
          },
          steps: {
            orderBy: { order: 'asc' },
            include: { fields: { orderBy: { order: 'asc' } } },
          },
          consumables: {
            orderBy: { order: 'asc' },
            include: {
              consumable: {
                select: {
                  id: true,
                  name: true,
                  description: true,
                  stockCount: true,
                  isActive: true,
                  trackingMode: true,
                },
              },
            },
          },
        },
      });
      expect(prismaMocks.auditEvent.create).toHaveBeenCalledWith({
        data: {
          userId: admin.id,
          action: 'CREATE_PROCESS_TEMPLATE',
          resourceType: 'ProcessTemplate',
          resourceId: 'template-2',
          newValues: {
            id: 'template-2',
            name: 'SCIg infusion',
            version: 3,
            isActive: true,
            stepCount: 2,
            consumableCount: 0,
          },
          ipAddress: audit.ipAddress,
          userAgent: audit.userAgent,
        },
      });
    });

    it('copies recordable field labels onto each template step', async () => {
      const data = {
        name: 'Observation process',
        steps: [
          { title: 'Confirm patient reference', order: 1 },
          {
            title: 'Record baseline observations',
            order: 2,
            fields: [
              { label: 'Temperature', order: 1 },
              { label: 'Blood pressure', order: 2 },
              { label: 'Weight', order: 3 },
              { label: 'Height', order: 4 },
            ],
          },
        ],
      };

      prismaMocks.processTemplate.findFirst.mockResolvedValue(null);
      prismaMocks.processTemplate.create.mockResolvedValue({
        id: 'template-2',
        name: 'Observation process',
        version: 1,
        isActive: true,
      });

      await service.create(data, admin, audit);

      expect(prismaMocks.processTemplate.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            steps: {
              create: [
                { title: 'Confirm patient reference', order: 1 },
                {
                  title: 'Record baseline observations',
                  order: 2,
                  fields: {
                    create: [
                      { label: 'Temperature', order: 1 },
                      { label: 'Blood pressure', order: 2 },
                      { label: 'Weight', order: 3 },
                      { label: 'Height', order: 4 },
                    ],
                  },
                },
              ],
            },
          }),
        })
      );
    });

    it('rejects duplicate field order numbers before writing', async () => {
      await expect(
        service.create(
          {
            name: 'Observation process',
            steps: [
              {
                title: 'Record baseline observations',
                order: 1,
                fields: [
                  { label: 'Temperature', order: 1 },
                  { label: 'Blood pressure', order: 1 },
                ],
              },
            ],
          },
          admin,
          audit
        )
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prismaMocks.$transaction).not.toHaveBeenCalled();
    });

    it('rejects duplicate step order numbers before writing', async () => {
      await expect(
        service.create(
          {
            name: 'Duplicate order process',
            steps: [
              { title: 'First', order: 1 },
              { title: 'Second', order: 1 },
            ],
          },
          admin,
          audit
        )
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prismaMocks.$transaction).not.toHaveBeenCalled();
    });

    it('rejects an unknown medication', async () => {
      prismaMocks.medication.findUnique.mockResolvedValue(null);

      await expect(
        service.create(
          {
            name: 'Medication-linked process',
            medicationId: 'missing',
            steps: [{ title: 'Confirm patient', order: 1 }],
          },
          admin,
          audit
        )
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(prismaMocks.processTemplate.create).not.toHaveBeenCalled();
    });

    it('persists consumables against the step that expects them', async () => {
      const data = {
        name: 'Consumable process',
        steps: [
          { title: 'Prepare consumables', order: 1 },
          { title: 'Administer', order: 2 },
        ],
        consumables: [
          { consumableId: 'consumable-1', quantity: 2, order: 1, stepOrder: 1 },
        ],
      };
      const created = {
        id: 'template-9',
        name: 'Consumable process',
        version: 1,
        isActive: true,
      };

      prismaMocks.consumable.findUnique.mockResolvedValue({
        id: 'consumable-1',
        isActive: true,
      });
      prismaMocks.processTemplate.findFirst.mockResolvedValue(null);
      prismaMocks.processTemplate.updateMany.mockResolvedValue({ count: 0 });
      prismaMocks.processTemplate.create.mockResolvedValue(created);

      await expect(service.create(data, admin, audit)).resolves.toEqual(
        created
      );

      expect(prismaMocks.consumable.findUnique).toHaveBeenCalledWith({
        where: { id: 'consumable-1' },
        select: { id: true, isActive: true },
      });
      expect(prismaMocks.processTemplate.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            consumables: {
              create: [
                {
                  consumableId: 'consumable-1',
                  quantity: 2,
                  order: 1,
                  stepOrder: 1,
                },
              ],
            },
          }),
        })
      );
      expect(prismaMocks.auditEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          newValues: expect.objectContaining({ consumableCount: 1 }),
        }),
      });
    });

    it('rejects a consumable assigned to a step that is not part of the template', async () => {
      await expect(
        service.create(
          {
            name: 'Bad consumable step',
            steps: [{ title: 'Prepare', order: 1 }],
            consumables: [
              {
                consumableId: 'consumable-1',
                quantity: 1,
                order: 1,
                stepOrder: 2,
              },
            ],
          },
          admin,
          audit
        )
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prismaMocks.$transaction).not.toHaveBeenCalled();
      expect(prismaMocks.consumable.findUnique).not.toHaveBeenCalled();
    });

    it('rejects a consumable that appears twice in the same template', async () => {
      await expect(
        service.create(
          {
            name: 'Repeated consumable process',
            steps: [
              { title: 'Prepare', order: 1 },
              { title: 'Administer', order: 2 },
            ],
            consumables: [
              {
                consumableId: 'consumable-1',
                quantity: 1,
                order: 1,
                stepOrder: 1,
              },
              {
                consumableId: 'consumable-1',
                quantity: 1,
                order: 2,
                stepOrder: 2,
              },
            ],
          },
          admin,
          audit
        )
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prismaMocks.$transaction).not.toHaveBeenCalled();
    });

    it('rejects duplicate consumable order numbers', async () => {
      await expect(
        service.create(
          {
            name: 'Duplicate consumable order process',
            steps: [{ title: 'Prepare', order: 1 }],
            consumables: [
              {
                consumableId: 'consumable-1',
                quantity: 1,
                order: 1,
                stepOrder: 1,
              },
              {
                consumableId: 'consumable-2',
                quantity: 1,
                order: 1,
                stepOrder: 1,
              },
            ],
          },
          admin,
          audit
        )
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prismaMocks.$transaction).not.toHaveBeenCalled();
    });

    it('rejects a missing or inactive consumable', async () => {
      prismaMocks.consumable.findUnique.mockResolvedValue({
        id: 'consumable-1',
        isActive: false,
      });

      await expect(
        service.create(
          {
            name: 'Inactive consumable process',
            steps: [{ title: 'Prepare', order: 1 }],
            consumables: [
              {
                consumableId: 'consumable-1',
                quantity: 1,
                order: 1,
                stepOrder: 1,
              },
            ],
          },
          admin,
          audit
        )
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(prismaMocks.processTemplate.create).not.toHaveBeenCalled();
      expect(prismaMocks.auditEvent.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    const data = {
      name: 'SCIg infusion',
      description: 'Updated subcutaneous immunoglobulin',
      medicationId: 'med-1',
      steps: [
        {
          title: 'Confirm patient',
          description: 'Check reference',
          order: 1,
        },
        {
          title: 'Prepare infusion',
          description: 'Gather updated equipment',
          order: 2,
        },
      ],
    };
    const existing = {
      id: 'template-1',
      name: 'SCIg infusion',
      version: 2,
      isActive: true,
      medicationId: 'med-1',
      steps: [{ id: 'step-1' }, { id: 'step-2' }],
    };

    it('creates the next version, deactivates the source and audits both states', async () => {
      const created = {
        id: 'template-3',
        name: 'SCIg infusion',
        version: 3,
        isActive: true,
        medicationId: 'med-1',
      };

      prismaMocks.processTemplate.findUnique.mockResolvedValue(existing);
      prismaMocks.medication.findUnique.mockResolvedValue({ id: 'med-1' });
      prismaMocks.processTemplate.findFirst.mockResolvedValue({ version: 2 });
      prismaMocks.processTemplate.updateMany.mockResolvedValue({ count: 1 });
      prismaMocks.processTemplate.create.mockResolvedValue(created);

      await expect(
        service.update('template-1', data, admin, audit)
      ).resolves.toEqual(created);

      expect(prismaMocks.processTemplate.updateMany).toHaveBeenCalledWith({
        where: {
          isActive: true,
          OR: [{ name: 'SCIg infusion' }, { id: 'template-1' }],
        },
        data: { isActive: false },
      });
      expect(prismaMocks.processTemplate.create).toHaveBeenCalledWith({
        data: {
          name: 'SCIg infusion',
          description: 'Updated subcutaneous immunoglobulin',
          medicationId: 'med-1',
          version: 3,
          isActive: true,
          steps: { create: data.steps },
        },
        include: {
          medication: {
            select: { id: true, name: true, concentration: true, unit: true },
          },
          steps: {
            orderBy: { order: 'asc' },
            include: { fields: { orderBy: { order: 'asc' } } },
          },
          consumables: {
            orderBy: { order: 'asc' },
            include: {
              consumable: {
                select: {
                  id: true,
                  name: true,
                  description: true,
                  stockCount: true,
                  isActive: true,
                  trackingMode: true,
                },
              },
            },
          },
        },
      });
      expect(prismaMocks.auditEvent.create).toHaveBeenCalledWith({
        data: {
          userId: admin.id,
          action: 'UPDATE_PROCESS_TEMPLATE',
          resourceType: 'ProcessTemplate',
          resourceId: 'template-3',
          oldValues: {
            id: 'template-1',
            name: 'SCIg infusion',
            version: 2,
            isActive: true,
            medicationId: 'med-1',
            stepCount: 2,
          },
          newValues: {
            id: 'template-3',
            name: 'SCIg infusion',
            version: 3,
            isActive: true,
            medicationId: 'med-1',
            stepCount: 2,
            consumableCount: 0,
            sourceTemplateId: 'template-1',
          },
          ipAddress: audit.ipAddress,
          userAgent: audit.userAgent,
        },
      });
    });

    it('persists consumables with step order when creating the next version', async () => {
      const expanded = {
        ...data,
        consumables: [
          { consumableId: 'consumable-1', quantity: 1, order: 1, stepOrder: 2 },
        ],
      };
      const created = {
        id: 'template-3',
        name: 'SCIg infusion',
        version: 3,
        isActive: true,
        medicationId: 'med-1',
      };

      prismaMocks.consumable.findUnique.mockResolvedValue({
        id: 'consumable-1',
        isActive: true,
      });
      prismaMocks.processTemplate.findUnique.mockResolvedValue(existing);
      prismaMocks.medication.findUnique.mockResolvedValue({ id: 'med-1' });
      prismaMocks.processTemplate.findFirst.mockResolvedValue({ version: 2 });
      prismaMocks.processTemplate.updateMany.mockResolvedValue({ count: 1 });
      prismaMocks.processTemplate.create.mockResolvedValue(created);

      await service.update('template-1', expanded, admin, audit);

      expect(prismaMocks.processTemplate.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            consumables: {
              create: [
                {
                  consumableId: 'consumable-1',
                  quantity: 1,
                  order: 1,
                  stepOrder: 2,
                },
              ],
            },
          }),
        })
      );
    });

    it('clears the medication link when medicationId is null', async () => {
      prismaMocks.processTemplate.findUnique.mockResolvedValue(existing);
      prismaMocks.processTemplate.findFirst.mockResolvedValue({ version: 2 });
      prismaMocks.processTemplate.updateMany.mockResolvedValue({ count: 1 });
      prismaMocks.processTemplate.create.mockResolvedValue({
        id: 'template-3',
        name: 'SCIg infusion',
        version: 3,
        isActive: true,
        medicationId: null,
      });

      await service.update(
        'template-1',
        { ...data, medicationId: null },
        admin,
        audit
      );

      expect(prismaMocks.medication.findUnique).not.toHaveBeenCalled();
      expect(prismaMocks.processTemplate.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ medicationId: null }),
        })
      );
    });

    it('rejects duplicate step order numbers before writing', async () => {
      await expect(
        service.update(
          'template-1',
          {
            ...data,
            steps: [
              { title: 'First', order: 1 },
              { title: 'Second', order: 1 },
            ],
          },
          admin,
          audit
        )
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prismaMocks.$transaction).not.toHaveBeenCalled();
    });

    it('rejects an inactive source version', async () => {
      prismaMocks.processTemplate.findUnique.mockResolvedValue({
        ...existing,
        isActive: false,
      });

      await expect(
        service.update('template-1', data, admin, audit)
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prismaMocks.processTemplate.create).not.toHaveBeenCalled();
    });

    it('rejects an unknown medication', async () => {
      prismaMocks.processTemplate.findUnique.mockResolvedValue(existing);
      prismaMocks.medication.findUnique.mockResolvedValue(null);

      await expect(
        service.update('template-1', data, admin, audit)
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prismaMocks.processTemplate.create).not.toHaveBeenCalled();
    });

    it('rejects a missing source version', async () => {
      prismaMocks.processTemplate.findUnique.mockResolvedValue(null);

      await expect(
        service.update('missing', data, admin, audit)
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('archive', () => {
    it('archives an active version and audits the change', async () => {
      prismaMocks.processTemplate.findUnique.mockResolvedValue({
        id: 'template-1',
        name: 'SCIg infusion',
        version: 2,
        isActive: true,
      });
      prismaMocks.processTemplate.update.mockResolvedValue({
        id: 'template-1',
        isActive: false,
      });

      await expect(
        service.archive('template-1', admin, audit)
      ).resolves.toEqual({ id: 'template-1', isActive: false });

      expect(prismaMocks.processTemplate.update).toHaveBeenCalledWith({
        where: { id: 'template-1' },
        data: { isActive: false },
      });
      expect(prismaMocks.auditEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: admin.id,
          action: 'ARCHIVE_PROCESS_TEMPLATE',
          resourceType: 'ProcessTemplate',
          resourceId: 'template-1',
          oldValues: { isActive: true, name: 'SCIg infusion', version: 2 },
          newValues: { isActive: false, name: 'SCIg infusion', version: 2 },
        }),
      });
    });

    it('rejects a missing template', async () => {
      prismaMocks.processTemplate.findUnique.mockResolvedValue(null);

      await expect(
        service.archive('missing', admin, audit)
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('rejects an already archived template', async () => {
      prismaMocks.processTemplate.findUnique.mockResolvedValue({
        id: 'template-1',
        name: 'SCIg infusion',
        version: 2,
        isActive: false,
      });

      await expect(
        service.archive('template-1', admin, audit)
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prismaMocks.processTemplate.update).not.toHaveBeenCalled();
      expect(prismaMocks.auditEvent.create).not.toHaveBeenCalled();
    });
  });

  describe('deactivate', () => {
    it('deactivates a version and audits the change', async () => {
      prismaMocks.processTemplate.findUnique.mockResolvedValue({
        id: 'template-1',
        isActive: true,
      });
      prismaMocks.processTemplate.update.mockResolvedValue({
        id: 'template-1',
        isActive: false,
      });

      await expect(
        service.deactivate('template-1', admin, audit)
      ).resolves.toEqual({ id: 'template-1', isActive: false });

      expect(prismaMocks.auditEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: admin.id,
          action: 'DEACTIVATE_PROCESS_TEMPLATE',
          resourceType: 'ProcessTemplate',
          resourceId: 'template-1',
          oldValues: { isActive: true },
          newValues: { isActive: false },
        }),
      });
    });

    it('rejects a missing template', async () => {
      prismaMocks.processTemplate.findUnique.mockResolvedValue(null);

      await expect(
        service.deactivate('missing', admin, audit)
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(prismaMocks.processTemplate.update).not.toHaveBeenCalled();
      expect(prismaMocks.auditEvent.create).not.toHaveBeenCalled();
    });
  });
});
