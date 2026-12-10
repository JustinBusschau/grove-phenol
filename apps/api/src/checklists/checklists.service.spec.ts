import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ChecklistStatus } from '@prisma/client';
import { ChecklistsService } from './checklists.service';
import { PrismaService } from '../common/prisma/prisma.module';
import { AuthenticatedUser } from '../auth/types';
import { AuditContext } from '../common/audit/audit-context';

interface PrismaMocks {
  $transaction: jest.Mock;
  patient: {
    findUnique: jest.Mock;
  };
  processTemplate: {
    findUnique: jest.Mock;
  };
  checklistRun: {
    findMany: jest.Mock;
    findUnique: jest.Mock;
    findUniqueOrThrow: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    updateMany: jest.Mock;
  };
  checklistRunStep: {
    findFirst: jest.Mock;
    count: jest.Mock;
    findUniqueOrThrow: jest.Mock;
    updateMany: jest.Mock;
  };
  checklistRunStepField: {
    update: jest.Mock;
  };
  medicationStockVial: {
    findFirst: jest.Mock;
    updateMany: jest.Mock;
  };
  checklistRunConsumable: {
    count: jest.Mock;
    findMany: jest.Mock;
    update: jest.Mock;
  };
  consumable: {
    updateMany: jest.Mock;
    update: jest.Mock;
    findUniqueOrThrow: jest.Mock;
  };
  checklistRunVialSelection: {
    create: jest.Mock;
  };
  auditEvent: {
    create: jest.Mock;
  };
}

describe('ChecklistsService', () => {
  let service: ChecklistsService;
  let prismaService: PrismaService;
  let prismaMocks: PrismaMocks;

  const clinician: AuthenticatedUser = {
    id: 'clinician-1',
    email: 'clinician@phenol.local',
    role: 'CLINICIAN',
  };
  const admin: AuthenticatedUser = {
    id: 'admin-1',
    email: 'admin@phenol.mvp',
    role: 'ADMIN',
  };
  const audit: AuditContext = {
    ipAddress: '198.51.100.20',
    userAgent: 'Phenol web/1.0',
  };

  beforeEach(async () => {
    prismaMocks = {
      $transaction: jest.fn(),
      patient: {
        findUnique: jest.fn(),
      },
      processTemplate: {
        findUnique: jest.fn(),
      },
      checklistRun: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        findUniqueOrThrow: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      checklistRunStep: {
        findFirst: jest.fn(),
        count: jest.fn(),
        findUniqueOrThrow: jest.fn(),
        updateMany: jest.fn(),
      },
      checklistRunStepField: {
        update: jest.fn(),
      },
      medicationStockVial: {
        findFirst: jest.fn(),
        updateMany: jest.fn(),
      },
      checklistRunConsumable: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(),
      },
      consumable: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn(),
        findUniqueOrThrow: jest.fn(),
      },
      checklistRunVialSelection: {
        create: jest.fn(),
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
        ChecklistsService,
        {
          provide: PrismaService,
          useValue: prismaMocks,
        },
      ],
    }).compile();

    service = module.get<ChecklistsService>(ChecklistsService);
    prismaService = module.get<PrismaService>(PrismaService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  const setChecklistState = (
    status: ChecklistStatus,
    clinicianId = clinician.id
  ) => {
    prismaMocks.checklistRun.findUnique.mockResolvedValue({
      id: 'checklist-1',
      status,
      clinicianId,
      extraConsumablesChecked: true,
      plannedConsumablesDeductedAt: null,
    });
  };

  const setUpdatedChecklist = (
    status: ChecklistStatus,
    extra: Record<string, unknown> = {}
  ) => {
    prismaMocks.checklistRun.findUniqueOrThrow.mockResolvedValue({
      id: 'checklist-1',
      status,
      ...extra,
    });
  };

  const expectAuditEvent = (expected: Record<string, unknown>) => {
    expect(prismaMocks.auditEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        ...expected,
        ipAddress: audit.ipAddress,
        userAgent: audit.userAgent,
      }),
    });
  };

  const expectOneTransaction = () => {
    expect(prismaService.$transaction).toHaveBeenCalledTimes(1);
  };

  describe('findAll', () => {
    it('returns checklist runs with their patient and template', async () => {
      const runs = [
        {
          id: 'run-1',
          patientId: 'patient-1',
          templateId: 'template-1',
          templateVersion: 1,
          status: ChecklistStatus.DRAFT,
        },
      ];
      prismaMocks.checklistRun.findMany.mockResolvedValue(runs);

      await expect(service.findAll()).resolves.toEqual(runs);
      expect(prismaMocks.checklistRun.findMany).toHaveBeenCalledWith({
        include: expect.objectContaining({
          patient: expect.any(Object),
          template: expect.any(Object),
          steps: expect.any(Object),
        }),
        orderBy: { createdAt: 'desc' },
      });
    });
  });

  describe('findById', () => {
    it('returns a run with audit events', async () => {
      const run = { id: 'run-1', status: ChecklistStatus.DRAFT };
      prismaMocks.checklistRun.findUnique.mockResolvedValue(run);

      await expect(service.findById('run-1')).resolves.toEqual(run);
      expect(prismaMocks.checklistRun.findUnique).toHaveBeenCalledWith({
        where: { id: 'run-1' },
        include: expect.objectContaining({
          auditEvents: expect.any(Object),
        }),
      });
    });

    it('returns null when a run does not exist', async () => {
      prismaMocks.checklistRun.findUnique.mockResolvedValue(null);

      await expect(service.findById('missing')).resolves.toBeNull();
    });
  });

  describe('create', () => {
    it('copies template steps, records the template version and audits the run', async () => {
      const data = {
        patientId: 'patient-1',
        templateId: 'template-1',
        notes: 'Initial assessment',
      };
      const createdRun = {
        id: 'run-1',
        patientId: 'patient-1',
        templateId: 'template-1',
        templateVersion: 3,
        clinicianId: clinician.id,
        status: ChecklistStatus.DRAFT,
      };

      prismaMocks.patient.findUnique.mockResolvedValue({
        id: 'patient-1',
        reference: 'PT-ABC123',
        status: 'ACTIVE',
      });
      prismaMocks.processTemplate.findUnique.mockResolvedValue({
        id: 'template-1',
        version: 3,
        isActive: true,
        steps: [
          { title: 'Confirm consent', description: null, order: 1 },
          { title: 'Verify medication', description: 'Check label', order: 2 },
        ],
      });
      prismaMocks.checklistRun.create.mockResolvedValue(createdRun);

      await expect(service.create(data, clinician, audit)).resolves.toEqual(
        createdRun
      );

      expect(prismaMocks.checklistRun.create).toHaveBeenCalledWith({
        data: {
          patientId: 'patient-1',
          templateId: 'template-1',
          templateVersion: 3,
          clinicianId: clinician.id,
          status: ChecklistStatus.DRAFT,
          notes: 'Initial assessment',
          steps: {
            create: [
              { title: 'Confirm consent', description: null, order: 1 },
              {
                title: 'Verify medication',
                description: 'Check label',
                order: 2,
              },
            ],
          },
        },
        include: expect.any(Object),
      });
      expectAuditEvent({
        userId: clinician.id,
        action: 'CREATE_CHECKLIST_RUN',
        resourceType: 'ChecklistRun',
        resourceId: 'run-1',
        checklistRunId: 'run-1',
        newValues: {
          id: 'run-1',
          patientId: 'patient-1',
          patientReference: 'PT-ABC123',
          templateId: 'template-1',
          templateVersion: 3,
          status: ChecklistStatus.DRAFT,
          clinicianId: clinician.id,
          consumableCount: 0,
        },
      });
      expectOneTransaction();
    });

    it('copies consumables from the template with their step order', async () => {
      prismaMocks.patient.findUnique.mockResolvedValue({
        id: 'patient-1',
        reference: 'PT-ABC123',
        status: 'ACTIVE',
      });
      prismaMocks.processTemplate.findUnique.mockResolvedValue({
        id: 'template-1',
        version: 1,
        isActive: true,
        steps: [
          { title: 'Prepare consumables', description: null, order: 1 },
        ],
        consumables: [
          {
            consumableId: 'consumable-1',
            quantity: 2,
            order: 1,
            stepOrder: 1,
            consumable: {
              name: 'Alcohol swab',
              trackingMode: 'DISCRETE',
              isActive: true,
            },
          },
        ],
      });
      prismaMocks.checklistRun.create.mockResolvedValue({ id: 'run-1' });

      await service.create(
        { patientId: 'patient-1', templateId: 'template-1' },
        clinician,
        audit
      );

      expect(prismaMocks.checklistRun.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            consumables: {
              create: [
                {
                  consumableId: 'consumable-1',
                  name: 'Alcohol swab',
                  trackingMode: 'DISCRETE',
                  plannedQuantity: 2,
                  order: 1,
                  stepOrder: 1,
                },
              ],
            },
          }),
        })
      );
      expectAuditEvent({
        userId: clinician.id,
        action: 'CREATE_CHECKLIST_RUN',
        resourceType: 'ChecklistRun',
        resourceId: 'run-1',
        checklistRunId: 'run-1',
        newValues: expect.objectContaining({ consumableCount: 1 }),
      });
    });

    it('plans continuous consumables without quantity and keeps legacy template-level links', async () => {
      prismaMocks.patient.findUnique.mockResolvedValue({
        id: 'patient-1',
        reference: 'PT-ABC123',
        status: 'ACTIVE',
      });
      prismaMocks.processTemplate.findUnique.mockResolvedValue({
        id: 'template-1',
        version: 1,
        isActive: true,
        steps: [{ title: 'Prepare', description: null, order: 1 }],
        consumables: [
          {
            consumableId: 'consumable-2',
            quantity: 5,
            order: 1,
            stepOrder: null,
            consumable: {
              name: 'Emollient cream',
              trackingMode: 'CONTINUOUS',
              isActive: true,
            },
          },
          {
            consumableId: 'consumable-3',
            quantity: 2,
            order: 2,
            stepOrder: null,
            consumable: {
              name: 'Tape',
              trackingMode: null,
              isActive: true,
            },
          },
        ],
      });
      prismaMocks.checklistRun.create.mockResolvedValue({ id: 'run-1' });

      await service.create(
        { patientId: 'patient-1', templateId: 'template-1' },
        clinician,
        audit
      );

      expect(prismaMocks.checklistRun.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            consumables: {
              create: [
                {
                  consumableId: 'consumable-2',
                  name: 'Emollient cream',
                  trackingMode: 'CONTINUOUS',
                  plannedQuantity: 0,
                  order: 1,
                  stepOrder: null,
                },
                {
                  consumableId: 'consumable-3',
                  name: 'Tape',
                  trackingMode: 'DISCRETE',
                  plannedQuantity: 2,
                  order: 2,
                  stepOrder: null,
                },
              ],
            },
          }),
        })
      );
    });

    it('refuses a template that links a consumable which is no longer active', async () => {
      prismaMocks.patient.findUnique.mockResolvedValue({
        id: 'patient-1',
        reference: 'PT-ABC123',
        status: 'ACTIVE',
      });
      prismaMocks.processTemplate.findUnique.mockResolvedValue({
        id: 'template-1',
        version: 1,
        isActive: true,
        steps: [{ title: 'Prepare', description: null, order: 1 }],
        consumables: [
          {
            consumableId: 'consumable-1',
            quantity: 1,
            order: 1,
            stepOrder: 1,
            consumable: {
              name: 'Retired dressing',
              trackingMode: 'DISCRETE',
              isActive: false,
            },
          },
        ],
      });

      await expect(
        service.create(
          { patientId: 'patient-1', templateId: 'template-1' },
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prismaMocks.checklistRun.create).not.toHaveBeenCalled();
    });

    it('copies recordable fields from template steps onto the run', async () => {
      prismaMocks.patient.findUnique.mockResolvedValue({
        id: 'patient-1',
        reference: 'PT-ABC123',
        status: 'ACTIVE',
      });
      prismaMocks.processTemplate.findUnique.mockResolvedValue({
        id: 'template-1',
        version: 1,
        isActive: true,
        steps: [
          {
            title: 'Confirm patient reference',
            description: null,
            order: 1,
            fields: [],
          },
          {
            title: 'Record baseline observations',
            description: null,
            order: 2,
            fields: [
              { label: 'Temperature', order: 1 },
              { label: 'Blood pressure', order: 2 },
            ],
          },
        ],
      });
      prismaMocks.checklistRun.create.mockResolvedValue({ id: 'run-1' });

      await service.create(
        { patientId: 'patient-1', templateId: 'template-1' },
        clinician,
        audit
      );

      expect(prismaMocks.checklistRun.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            steps: {
              create: [
                {
                  title: 'Confirm patient reference',
                  description: null,
                  order: 1,
                },
                {
                  title: 'Record baseline observations',
                  description: null,
                  order: 2,
                  fields: {
                    create: [
                      { label: 'Temperature', order: 1 },
                      { label: 'Blood pressure', order: 2 },
                    ],
                  },
                },
              ],
            },
          }),
        })
      );
    });

    it.each([
      ['missing', null],
      [
        'archived',
        { id: 'patient-1', reference: 'PT-ABC123', status: 'ARCHIVED' },
      ],
    ])('refuses a %s patient', async (_label, patient) => {
      prismaMocks.patient.findUnique.mockResolvedValue(patient);

      await expect(
        service.create(
          { patientId: 'patient-1', templateId: 'template-1' },
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prismaMocks.checklistRun.create).not.toHaveBeenCalled();
    });

    it('refuses a missing or inactive template', async () => {
      prismaMocks.patient.findUnique.mockResolvedValue({
        id: 'patient-1',
        reference: 'PT-ABC123',
        status: 'ACTIVE',
      });
      prismaMocks.processTemplate.findUnique.mockResolvedValue(null);

      await expect(
        service.create(
          { patientId: 'patient-1', templateId: 'template-1' },
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(NotFoundException);

      prismaMocks.processTemplate.findUnique.mockResolvedValue({
        id: 'template-1',
        version: 1,
        isActive: false,
        steps: [{ title: 'Step', description: null, order: 1 }],
      });

      await expect(
        service.create(
          { patientId: 'patient-1', templateId: 'template-1' },
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prismaMocks.checklistRun.create).not.toHaveBeenCalled();
    });

    it('refuses a template with no steps', async () => {
      prismaMocks.patient.findUnique.mockResolvedValue({
        id: 'patient-1',
        reference: 'PT-ABC123',
        status: 'ACTIVE',
      });
      prismaMocks.processTemplate.findUnique.mockResolvedValue({
        id: 'template-1',
        version: 1,
        isActive: true,
        steps: [],
      });

      await expect(
        service.create(
          { patientId: 'patient-1', templateId: 'template-1' },
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prismaMocks.checklistRun.create).not.toHaveBeenCalled();
    });
  });

  describe('startChecklist', () => {
    it('moves a DRAFT run to ACTIVE and audits the transition', async () => {
      setChecklistState(ChecklistStatus.DRAFT);
      const startedAt = new Date('2026-01-01T10:00:00.000Z');
      setUpdatedChecklist(ChecklistStatus.ACTIVE, { startedAt });
      prismaMocks.checklistRun.updateMany.mockResolvedValue({ count: 1 });

      await expect(
        service.startChecklist('checklist-1', clinician, audit)
      ).resolves.toEqual({
        id: 'checklist-1',
        status: ChecklistStatus.ACTIVE,
        startedAt,
      });

      expect(prismaMocks.checklistRun.updateMany).toHaveBeenCalledWith({
        where: { id: 'checklist-1', status: ChecklistStatus.DRAFT },
        data: {
          status: ChecklistStatus.ACTIVE,
          startedAt: expect.any(Date),
        },
      });
      expectAuditEvent({
        userId: clinician.id,
        action: 'START_CHECKLIST_RUN',
        resourceType: 'ChecklistRun',
        resourceId: 'checklist-1',
        checklistRunId: 'checklist-1',
        oldValues: { status: ChecklistStatus.DRAFT },
        newValues: {
          status: ChecklistStatus.ACTIVE,
          startedAt,
          deductedConsumables: [],
        },
      });
      expectOneTransaction();
    });

    it('refuses a transition from COMPLETED', async () => {
      setChecklistState(ChecklistStatus.COMPLETED);

      await expect(
        service.startChecklist('checklist-1', clinician, audit)
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prismaMocks.checklistRun.updateMany).not.toHaveBeenCalled();
      expect(prismaMocks.auditEvent.create).not.toHaveBeenCalled();
    });

    it('refuses a run owned by another clinician', async () => {
      setChecklistState(ChecklistStatus.DRAFT, 'clinician-2');

      await expect(
        service.startChecklist('checklist-1', clinician, audit)
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prismaMocks.checklistRun.updateMany).not.toHaveBeenCalled();
    });

    it('allows an admin to act on another clinician run', async () => {
      setChecklistState(ChecklistStatus.DRAFT, 'clinician-2');
      setUpdatedChecklist(ChecklistStatus.ACTIVE);
      prismaMocks.checklistRun.updateMany.mockResolvedValue({ count: 1 });

      await expect(
        service.startChecklist('checklist-1', admin, audit)
      ).resolves.toEqual({
        id: 'checklist-1',
        status: ChecklistStatus.ACTIVE,
      });
    });

    it('refuses a missing run', async () => {
      prismaMocks.checklistRun.findUnique.mockResolvedValue(null);

      await expect(
        service.startChecklist('missing', clinician, audit)
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prismaMocks.checklistRun.updateMany).not.toHaveBeenCalled();
    });

    it('refuses a stale transition when another write changed the status', async () => {
      setChecklistState(ChecklistStatus.DRAFT);
      prismaMocks.checklistRun.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.startChecklist('checklist-1', clinician, audit)
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prismaMocks.checklistRun.findUniqueOrThrow).not.toHaveBeenCalled();
      expect(prismaMocks.auditEvent.create).not.toHaveBeenCalled();
    });
  });

  describe('completeStep', () => {
    it('marks an owned step complete on an ACTIVE run and audits it', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      const completedAt = new Date('2026-01-01T11:00:00.000Z');
      prismaMocks.checklistRunStep.findFirst.mockResolvedValue({
        id: 'step-1',
        isCompleted: false,
        fields: [],
      });
      prismaMocks.checklistRunStep.updateMany.mockResolvedValue({ count: 1 });
      prismaMocks.checklistRunStep.findUniqueOrThrow.mockResolvedValue({
        id: 'step-1',
        isCompleted: true,
        completedAt,
        completedBy: clinician.id,
        fields: [],
      });

      await expect(
        service.completeStep(
          'checklist-1',
          'step-1',
          clinician,
          audit,
          'Observed and signed'
        )
      ).resolves.toEqual({
        id: 'step-1',
        isCompleted: true,
        completedAt,
        completedBy: clinician.id,
        fields: [],
      });

      expect(prismaMocks.checklistRunStep.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'step-1',
          runId: 'checklist-1',
          isCompleted: false,
        },
        data: {
          isCompleted: true,
          completedAt: expect.any(Date),
          completedBy: clinician.id,
          notes: 'Observed and signed',
        },
      });
      expectAuditEvent({
        userId: clinician.id,
        action: 'COMPLETE_STEP',
        resourceType: 'ChecklistRunStep',
        resourceId: 'step-1',
        checklistRunId: 'checklist-1',
        checklistRunStepId: 'step-1',
        oldValues: { isCompleted: false },
        newValues: {
          isCompleted: true,
          completedAt,
          completedBy: clinician.id,
        },
      });
      expectOneTransaction();
    });

    it('records optional field values when completing a step', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      prismaMocks.checklistRunStep.findFirst.mockResolvedValue({
        id: 'step-1',
        isCompleted: false,
        fields: [{ id: 'field-1' }, { id: 'field-2' }],
      });
      prismaMocks.checklistRunStep.updateMany.mockResolvedValue({ count: 1 });
      prismaMocks.checklistRunStep.findUniqueOrThrow.mockResolvedValue({
        id: 'step-1',
        isCompleted: true,
        fields: [],
      });

      await service.completeStep(
        'checklist-1',
        'step-1',
        clinician,
        audit,
        undefined,
        [
          { fieldId: 'field-1', value: ' 37.2 C ' },
          { fieldId: 'field-2', value: '  ' },
        ]
      );

      expect(prismaMocks.checklistRunStepField.update).toHaveBeenCalledWith({
        where: { id: 'field-1' },
        data: { value: '37.2 C' },
      });
      expect(prismaMocks.checklistRunStepField.update).toHaveBeenCalledWith({
        where: { id: 'field-2' },
        data: { value: '' },
      });
      expect(prismaMocks.auditEvent.create).toHaveBeenCalled();
      expect(prismaMocks.auditEvent.create).not.toHaveBeenCalledWith({
        data: expect.objectContaining({
          newValues: expect.objectContaining({
            fieldValues: expect.anything(),
          }),
        }),
      });
    });

    it('refuses a recorded field that is not on the step', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      prismaMocks.checklistRunStep.findFirst.mockResolvedValue({
        id: 'step-1',
        isCompleted: false,
        fields: [{ id: 'field-1' }],
      });

      await expect(
        service.completeStep(
          'checklist-1',
          'step-1',
          clinician,
          audit,
          undefined,
          [{ fieldId: 'field-2', value: '37.2 C' }]
        )
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prismaMocks.checklistRunStep.updateMany).not.toHaveBeenCalled();
      expect(prismaMocks.checklistRunStepField.update).not.toHaveBeenCalled();
    });

    it('refuses duplicate recorded field values', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      prismaMocks.checklistRunStep.findFirst.mockResolvedValue({
        id: 'step-1',
        isCompleted: false,
        fields: [{ id: 'field-1' }],
      });

      await expect(
        service.completeStep(
          'checklist-1',
          'step-1',
          clinician,
          audit,
          undefined,
          [
            { fieldId: 'field-1', value: '37.2 C' },
            { fieldId: 'field-1', value: '37.4 C' },
          ]
        )
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prismaMocks.checklistRunStep.updateMany).not.toHaveBeenCalled();
      expect(prismaMocks.checklistRunStepField.update).not.toHaveBeenCalled();
    });

    it('refuses a step that belongs to another run', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      prismaMocks.checklistRunStep.findFirst.mockResolvedValue(null);

      await expect(
        service.completeStep('checklist-1', 'step-9', clinician, audit)
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prismaMocks.checklistRunStep.updateMany).not.toHaveBeenCalled();
    });

    it('refuses steps on a DRAFT run', async () => {
      setChecklistState(ChecklistStatus.DRAFT);

      await expect(
        service.completeStep('checklist-1', 'step-1', clinician, audit)
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prismaMocks.checklistRunStep.findFirst).not.toHaveBeenCalled();
    });

    it('refuses an already completed step', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      prismaMocks.checklistRunStep.findFirst.mockResolvedValue({
        id: 'step-1',
        isCompleted: true,
      });

      await expect(
        service.completeStep('checklist-1', 'step-1', clinician, audit)
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prismaMocks.checklistRunStep.updateMany).not.toHaveBeenCalled();
    });

    it('refuses a stale step completion', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      prismaMocks.checklistRunStep.findFirst.mockResolvedValue({
        id: 'step-1',
        isCompleted: false,
      });
      prismaMocks.checklistRunStep.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.completeStep('checklist-1', 'step-1', clinician, audit)
      ).rejects.toBeInstanceOf(ConflictException);
      expect(
        prismaMocks.checklistRunStep.findUniqueOrThrow
      ).not.toHaveBeenCalled();
      expect(prismaMocks.auditEvent.create).not.toHaveBeenCalled();
    });
  });

  describe('completeChecklist', () => {
    it('completes an ACTIVE run when every step is complete', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      const completedAt = new Date('2026-01-01T12:00:00.000Z');
      prismaMocks.checklistRunStep.count.mockResolvedValue(0);
      prismaMocks.checklistRun.updateMany.mockResolvedValue({ count: 1 });
      setUpdatedChecklist(ChecklistStatus.COMPLETED, { completedAt });

      await expect(
        service.completeChecklist('checklist-1', clinician, audit)
      ).resolves.toEqual({
        id: 'checklist-1',
        status: ChecklistStatus.COMPLETED,
        completedAt,
      });

      expect(prismaMocks.checklistRun.updateMany).toHaveBeenCalledWith({
        where: { id: 'checklist-1', status: ChecklistStatus.ACTIVE },
        data: {
          status: ChecklistStatus.COMPLETED,
          completedAt: expect.any(Date),
        },
      });
      expectAuditEvent({
        userId: clinician.id,
        action: 'COMPLETE_CHECKLIST_RUN',
        resourceType: 'ChecklistRun',
        resourceId: 'checklist-1',
        checklistRunId: 'checklist-1',
        oldValues: { status: ChecklistStatus.ACTIVE },
        newValues: {
          status: ChecklistStatus.COMPLETED,
          completedAt,
        },
      });
      expectOneTransaction();
    });

    it('refuses to complete a run with incomplete steps', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      prismaMocks.checklistRunStep.count.mockResolvedValue(2);

      await expect(
        service.completeChecklist('checklist-1', clinician, audit)
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prismaMocks.checklistRun.updateMany).not.toHaveBeenCalled();
      expect(prismaMocks.auditEvent.create).not.toHaveBeenCalled();
    });

    it('refuses to complete a DRAFT run', async () => {
      setChecklistState(ChecklistStatus.DRAFT);

      await expect(
        service.completeChecklist('checklist-1', clinician, audit)
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prismaMocks.checklistRunStep.count).not.toHaveBeenCalled();
    });

    it('refuses a stale run completion', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      prismaMocks.checklistRunStep.count.mockResolvedValue(0);
      prismaMocks.checklistRun.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.completeChecklist('checklist-1', clinician, audit)
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prismaMocks.checklistRun.findUniqueOrThrow).not.toHaveBeenCalled();
      expect(prismaMocks.auditEvent.create).not.toHaveBeenCalled();
    });
  });

  describe('cancelChecklist', () => {
    it('cancels an ACTIVE run with a reason and audits it', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      prismaMocks.checklistRun.updateMany.mockResolvedValue({ count: 1 });
      setUpdatedChecklist(ChecklistStatus.CANCELLED, {
        notes: 'Patient absent',
      });

      await expect(
        service.cancelChecklist(
          'checklist-1',
          clinician,
          audit,
          'Patient absent'
        )
      ).resolves.toEqual({
        id: 'checklist-1',
        status: ChecklistStatus.CANCELLED,
        notes: 'Patient absent',
      });

      expect(prismaMocks.checklistRun.updateMany).toHaveBeenCalledWith({
        where: { id: 'checklist-1', status: ChecklistStatus.ACTIVE },
        data: {
          status: ChecklistStatus.CANCELLED,
          notes: 'Patient absent',
        },
      });
      expectAuditEvent({
        userId: clinician.id,
        action: 'CANCEL_CHECKLIST_RUN',
        resourceType: 'ChecklistRun',
        resourceId: 'checklist-1',
        checklistRunId: 'checklist-1',
        oldValues: { status: ChecklistStatus.ACTIVE },
        newValues: {
          status: ChecklistStatus.CANCELLED,
          notes: 'Patient absent',
          restoredConsumables: [],
        },
      });
      expectOneTransaction();
    });

    it('refuses to cancel a COMPLETED run', async () => {
      setChecklistState(ChecklistStatus.COMPLETED);

      await expect(
        service.cancelChecklist('checklist-1', clinician, audit)
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prismaMocks.checklistRun.updateMany).not.toHaveBeenCalled();
    });

    it('refuses to cancel another clinician run', async () => {
      setChecklistState(ChecklistStatus.ACTIVE, 'clinician-2');

      await expect(
        service.cancelChecklist('checklist-1', clinician, audit)
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prismaMocks.checklistRun.updateMany).not.toHaveBeenCalled();
    });

    it('refuses a stale cancellation', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      prismaMocks.checklistRun.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.cancelChecklist('checklist-1', clinician, audit)
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prismaMocks.checklistRun.findUniqueOrThrow).not.toHaveBeenCalled();
      expect(prismaMocks.auditEvent.create).not.toHaveBeenCalled();
    });
  });

  describe('administerChecklist', () => {
    const administerData = {
      selections: [{ vialId: 'vial-1' }],
    };

    const activeRunWithMedication = {
      id: 'checklist-1',
      status: ChecklistStatus.ACTIVE,
      clinicianId: clinician.id,
      template: {
        medicationId: 'med-1',
        medication: { id: 'med-1', name: 'Epinephrine 1mg/mL' },
      },
    };

    it('records administration, marks vial unavailable, snapshots lot/expiry and audits', async () => {
      prismaMocks.checklistRun.findUnique.mockResolvedValue(
        activeRunWithMedication
      );
      prismaMocks.medicationStockVial.findFirst.mockResolvedValue({
        id: 'vial-1',
        variantId: 'variant-1',
        deliveryId: 'delivery-1',
        lotNumber: 'LOT-1',
        expiry: '2027-06-30',
        expiresAt: new Date('2027-06-30T00:00:00.000Z'),
        variant: { id: 'variant-1', label: '5 mL vial', packSize: '5mL' },
        delivery: { id: 'delivery-1' },
      });
      prismaMocks.medicationStockVial.updateMany.mockResolvedValue({
        count: 1,
      });
      prismaMocks.checklistRunVialSelection.create.mockResolvedValue({});
      prismaMocks.checklistRun.findUniqueOrThrow.mockResolvedValue({
        id: 'checklist-1',
        vialSelections: [],
      });

      await expect(
        service.administerChecklist(
          'checklist-1',
          administerData,
          clinician,
          audit
        )
      ).resolves.toEqual({ id: 'checklist-1', vialSelections: [] });

      expect(prismaMocks.medicationStockVial.updateMany).toHaveBeenCalledWith({
        where: { id: 'vial-1', isAvailable: true },
        data: {
          isAvailable: false,
          administeredAt: expect.any(Date),
          administeredBy: clinician.id,
        },
      });
      expect(prismaMocks.checklistRunVialSelection.create).toHaveBeenCalledWith(
        {
          data: {
            runId: 'checklist-1',
            vialId: 'vial-1',
            variantId: 'variant-1',
            deliveryId: 'delivery-1',
            label: '5 mL vial',
            packSize: '5mL',
            lotNumber: 'LOT-1',
            expiry: '2027-06-30',
            expiresAt: new Date('2027-06-30T00:00:00.000Z'),
            administeredBy: clinician.id,
          },
        }
      );
      expectAuditEvent({
        userId: clinician.id,
        action: 'ADMINISTER_CHECKLIST_RUN',
        resourceType: 'ChecklistRun',
        resourceId: 'checklist-1',
        checklistRunId: 'checklist-1',
        newValues: {
          medicationId: 'med-1',
          vialIds: ['vial-1'],
        },
      });
    });

    it('rejects unavailable or missing vials', async () => {
      prismaMocks.checklistRun.findUnique.mockResolvedValue(
        activeRunWithMedication
      );
      prismaMocks.medicationStockVial.findFirst.mockResolvedValue(null);

      await expect(
        service.administerChecklist(
          'checklist-1',
          administerData,
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prismaMocks.medicationStockVial.updateMany).not.toHaveBeenCalled();
      expect(
        prismaMocks.checklistRunVialSelection.create
      ).not.toHaveBeenCalled();
    });

    it('rejects a vial claimed by another transaction', async () => {
      prismaMocks.checklistRun.findUnique.mockResolvedValue(
        activeRunWithMedication
      );
      prismaMocks.medicationStockVial.findFirst.mockResolvedValue({
        id: 'vial-1',
        variantId: 'variant-1',
        deliveryId: 'delivery-1',
        lotNumber: 'LOT-1',
        expiry: '2027-06-30',
        expiresAt: new Date('2027-06-30T00:00:00.000Z'),
        variant: { id: 'variant-1', label: '5 mL vial', packSize: '5mL' },
        delivery: { id: 'delivery-1' },
      });
      prismaMocks.medicationStockVial.updateMany.mockResolvedValue({
        count: 0,
      });

      await expect(
        service.administerChecklist(
          'checklist-1',
          administerData,
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(ConflictException);
      expect(
        prismaMocks.checklistRunVialSelection.create
      ).not.toHaveBeenCalled();
      expect(prismaMocks.auditEvent.create).not.toHaveBeenCalled();
    });

    it('rejects duplicate vial selections in the same request', async () => {
      prismaMocks.checklistRun.findUnique.mockResolvedValue(
        activeRunWithMedication
      );

      await expect(
        service.administerChecklist(
          'checklist-1',
          { selections: [{ vialId: 'vial-1' }, { vialId: 'vial-1' }] },
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prismaMocks.medicationStockVial.findFirst).not.toHaveBeenCalled();
    });

    it('rejects inactive run', async () => {
      prismaMocks.checklistRun.findUnique.mockResolvedValue({
        ...activeRunWithMedication,
        status: ChecklistStatus.DRAFT,
      });

      await expect(
        service.administerChecklist(
          'checklist-1',
          administerData,
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('rejects run with no medication', async () => {
      prismaMocks.checklistRun.findUnique.mockResolvedValue({
        ...activeRunWithMedication,
        template: { medicationId: null, medication: null },
      });

      await expect(
        service.administerChecklist(
          'checklist-1',
          administerData,
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects missing run and other clinician', async () => {
      prismaMocks.checklistRun.findUnique.mockResolvedValue(null);
      await expect(
        service.administerChecklist(
          'checklist-1',
          administerData,
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(NotFoundException);

      prismaMocks.checklistRun.findUnique.mockResolvedValue({
        ...activeRunWithMedication,
        clinicianId: 'other-clinician',
      });
      await expect(
        service.administerChecklist(
          'checklist-1',
          administerData,
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('consumables', () => {
    const runItem = {
      id: 'run-consumable-1',
      runId: 'checklist-1',
      consumableId: 'consumable-1',
      name: 'Alcohol swab',
      plannedQuantity: 3,
      extraQuantity: 0,
      order: 1,
      trackingMode: 'DISCRETE' as const,
      unitConsumed: false,
      enoughForAnotherTreatment: null,
    };
    const continuousItem = {
      id: 'run-consumable-2',
      runId: 'checklist-1',
      consumableId: 'consumable-2',
      name: 'Emollient cream',
      plannedQuantity: 0,
      extraQuantity: 0,
      order: 2,
      trackingMode: 'CONTINUOUS' as const,
      unitConsumed: false,
      enoughForAnotherTreatment: null,
    };

    it('deducts planned consumables on start and audits the quantities', async () => {
      setChecklistState(ChecklistStatus.DRAFT);
      prismaMocks.checklistRun.updateMany.mockResolvedValue({ count: 1 });
      prismaMocks.checklistRunConsumable.findMany.mockResolvedValue([runItem]);
      prismaMocks.consumable.updateMany.mockResolvedValue({ count: 1 });
      setUpdatedChecklist(ChecklistStatus.ACTIVE);

      await service.startChecklist('checklist-1', clinician, audit);

      expect(prismaMocks.checklistRunConsumable.findMany).toHaveBeenCalledWith({
        where: { runId: 'checklist-1' },
        orderBy: { order: 'asc' },
      });
      expect(prismaMocks.consumable.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'consumable-1',
          isActive: true,
          stockCount: { gte: 3 },
        },
        data: { stockCount: { decrement: 3 } },
      });
      expect(prismaMocks.checklistRun.update).toHaveBeenCalledWith({
        where: { id: 'checklist-1' },
        data: { plannedConsumablesDeductedAt: expect.any(Date) },
      });
      expectAuditEvent({
        userId: clinician.id,
        action: 'START_CHECKLIST_RUN',
        checklistRunId: 'checklist-1',
        newValues: expect.objectContaining({
          deductedConsumables: [
            {
              consumableId: 'consumable-1',
              name: 'Alcohol swab',
              quantity: 3,
            },
          ],
        }),
      });
    });

    it('skips stock deduction for continuous consumables with no planned quantity', async () => {
      setChecklistState(ChecklistStatus.DRAFT);
      prismaMocks.checklistRun.updateMany.mockResolvedValue({ count: 1 });
      prismaMocks.checklistRunConsumable.findMany.mockResolvedValue([
        continuousItem,
      ]);
      setUpdatedChecklist(ChecklistStatus.ACTIVE);

      await service.startChecklist('checklist-1', clinician, audit);

      expect(prismaMocks.consumable.updateMany).not.toHaveBeenCalled();
      expectAuditEvent({
        action: 'START_CHECKLIST_RUN',
        newValues: expect.objectContaining({ deductedConsumables: [] }),
      });
    });

    it('refuses to start when a planned consumable lacks stock', async () => {
      setChecklistState(ChecklistStatus.DRAFT);
      prismaMocks.checklistRun.updateMany.mockResolvedValue({ count: 1 });
      prismaMocks.checklistRunConsumable.findMany.mockResolvedValue([runItem]);
      prismaMocks.consumable.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.startChecklist('checklist-1', clinician, audit)
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prismaMocks.auditEvent.create).not.toHaveBeenCalled();
    });

    it('records extra consumables, deducts stock and audits the reason', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      prismaMocks.checklistRunConsumable.findMany.mockResolvedValue([runItem]);
      prismaMocks.consumable.updateMany.mockResolvedValue({ count: 1 });
      prismaMocks.checklistRun.findUniqueOrThrow.mockResolvedValue({
        id: 'checklist-1',
        consumables: [{ ...runItem, extraQuantity: 1 }],
      });

      const result = await service.recordExtraConsumables(
        'checklist-1',
        {
          usedExtras: true,
          extraQuantities: [{ consumableId: 'consumable-1', quantity: 1 }],
          reason: 'Dropped needle while preparing syringe',
        },
        clinician,
        audit
      );

      expect(result).toEqual({
        id: 'checklist-1',
        consumables: [{ ...runItem, extraQuantity: 1 }],
      });
      expect(prismaMocks.checklistRunConsumable.update).toHaveBeenCalledWith({
        where: { id: 'run-consumable-1' },
        data: { extraQuantity: 1 },
      });
      expect(prismaMocks.consumable.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'consumable-1',
          isActive: true,
          stockCount: { gte: 1 },
        },
        data: { stockCount: { decrement: 1 } },
      });
      expect(prismaMocks.checklistRun.update).toHaveBeenCalledWith({
        where: { id: 'checklist-1' },
        data: {
          extraConsumablesChecked: true,
          extraConsumablesReason: 'Dropped needle while preparing syringe',
        },
      });
      expectAuditEvent({
        action: 'RECORD_EXTRA_CONSUMABLES',
        newValues: {
          usedExtras: true,
          extraQuantities: [{ consumableId: 'consumable-1', quantity: 1 }],
          reasonRecorded: true,
          continuousChecks: [],
        },
      });
    });

    it('requires a reason when extra consumables were used', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      prismaMocks.checklistRunConsumable.findMany.mockResolvedValue([runItem]);

      await expect(
        service.recordExtraConsumables(
          'checklist-1',
          {
            usedExtras: true,
            extraQuantities: [{ consumableId: 'consumable-1', quantity: 1 }],
          },
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('refuses extra consumables on a checklist that is not active', async () => {
      setChecklistState(ChecklistStatus.DRAFT);

      await expect(
        service.recordExtraConsumables(
          'checklist-1',
          { usedExtras: false },
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('requires at least one extra consumable quantity', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      prismaMocks.checklistRunConsumable.findMany.mockResolvedValue([runItem]);

      await expect(
        service.recordExtraConsumables(
          'checklist-1',
          { usedExtras: true, reason: 'Dropped needle' },
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects an extra consumable that is not defined for the run', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      prismaMocks.checklistRunConsumable.findMany.mockResolvedValue([runItem]);

      await expect(
        service.recordExtraConsumables(
          'checklist-1',
          {
            usedExtras: true,
            reason: 'Dropped needle',
            extraQuantities: [
              { consumableId: 'consumable-missing', quantity: 1 },
            ],
          },
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects a continuous consumable in the discrete extras', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      prismaMocks.checklistRunConsumable.findMany.mockResolvedValue([
        continuousItem,
      ]);

      await expect(
        service.recordExtraConsumables(
          'checklist-1',
          {
            usedExtras: true,
            reason: 'Dropped needle',
            extraQuantities: [{ consumableId: 'consumable-2', quantity: 1 }],
          },
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects duplicate extra consumable rows', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      prismaMocks.checklistRunConsumable.findMany.mockResolvedValue([runItem]);

      await expect(
        service.recordExtraConsumables(
          'checklist-1',
          {
            usedExtras: true,
            reason: 'Dropped needle',
            extraQuantities: [
              { consumableId: 'consumable-1', quantity: 1 },
              { consumableId: 'consumable-1', quantity: 1 },
            ],
          },
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('requires a positive extra consumable quantity', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      prismaMocks.checklistRunConsumable.findMany.mockResolvedValue([runItem]);

      await expect(
        service.recordExtraConsumables(
          'checklist-1',
          {
            usedExtras: true,
            reason: 'Dropped needle',
            extraQuantities: [{ consumableId: 'consumable-1', quantity: 0 }],
          },
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(BadRequestException);

      await expect(
        service.recordExtraConsumables(
          'checklist-1',
          {
            usedExtras: true,
            reason: 'Dropped needle',
            extraQuantities: [{ consumableId: 'consumable-1', quantity: -1 }],
          },
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('refuses extra consumables when the stock is insufficient', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      prismaMocks.checklistRunConsumable.findMany.mockResolvedValue([runItem]);
      prismaMocks.consumable.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.recordExtraConsumables(
          'checklist-1',
          {
            usedExtras: true,
            reason: 'Dropped needle',
            extraQuantities: [{ consumableId: 'consumable-1', quantity: 1 }],
          },
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('refuses to close a continuous unit when the stock is insufficient', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      prismaMocks.checklistRunConsumable.findMany.mockResolvedValue([
        continuousItem,
      ]);
      prismaMocks.consumable.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.recordExtraConsumables(
          'checklist-1',
          {
            usedExtras: false,
            continuousChecks: [
              {
                consumableId: 'consumable-2',
                enoughForAnotherTreatment: false,
              },
            ],
          },
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('records no extra use and clears prior quantities', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      prismaMocks.checklistRunConsumable.findMany.mockResolvedValue([runItem]);
      prismaMocks.checklistRun.findUniqueOrThrow.mockResolvedValue({
        id: 'checklist-1',
      });

      await service.recordExtraConsumables(
        'checklist-1',
        { usedExtras: false },
        clinician,
        audit
      );

      expect(prismaMocks.checklistRunConsumable.update).toHaveBeenCalledWith({
        where: { id: 'run-consumable-1' },
        data: { extraQuantity: 0 },
      });
      expect(prismaMocks.checklistRun.update).toHaveBeenCalledWith({
        where: { id: 'checklist-1' },
        data: { extraConsumablesChecked: true, extraConsumablesReason: null },
      });
    });

    it('returns previously deducted stock when the extra-use answer is corrected', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      prismaMocks.checklistRunConsumable.findMany.mockResolvedValue([
        { ...runItem, extraQuantity: 2 },
      ]);
      prismaMocks.checklistRun.findUniqueOrThrow.mockResolvedValue({
        id: 'checklist-1',
      });

      await service.recordExtraConsumables(
        'checklist-1',
        { usedExtras: false },
        clinician,
        audit
      );

      expect(prismaMocks.consumable.update).toHaveBeenCalledWith({
        where: { id: 'consumable-1' },
        data: { stockCount: { increment: 2 } },
      });
      expect(prismaMocks.checklistRunConsumable.update).toHaveBeenCalledWith({
        where: { id: 'run-consumable-1' },
        data: { extraQuantity: 0 },
      });
    });

    it('deducts only the change when an extra quantity is increased', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      prismaMocks.checklistRunConsumable.findMany.mockResolvedValue([
        { ...runItem, extraQuantity: 1 },
      ]);
      prismaMocks.checklistRun.findUniqueOrThrow.mockResolvedValue({
        id: 'checklist-1',
      });

      await service.recordExtraConsumables(
        'checklist-1',
        {
          usedExtras: true,
          extraQuantities: [{ consumableId: 'consumable-1', quantity: 3 }],
          reason: 'Needle contaminated',
        },
        clinician,
        audit
      );

      expect(prismaMocks.consumable.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'consumable-1',
          isActive: true,
          stockCount: { gte: 2 },
        },
        data: { stockCount: { decrement: 2 } },
      });
    });

    it('records continuous sufficiency, closes the last in-use unit and audits it', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      prismaMocks.checklistRunConsumable.findMany.mockResolvedValue([
        continuousItem,
      ]);
      prismaMocks.consumable.updateMany.mockResolvedValue({ count: 1 });
      prismaMocks.consumable.findUniqueOrThrow.mockResolvedValue({
        stockCount: 0,
      });
      prismaMocks.checklistRun.findUniqueOrThrow.mockResolvedValue({
        id: 'checklist-1',
      });

      await service.recordExtraConsumables(
        'checklist-1',
        {
          usedExtras: false,
          continuousChecks: [
            {
              consumableId: 'consumable-2',
              enoughForAnotherTreatment: false,
            },
          ],
        },
        clinician,
        audit
      );

      expect(prismaMocks.consumable.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'consumable-2',
          isActive: true,
          stockCount: { gte: 1 },
        },
        data: { stockCount: { decrement: 1 } },
      });
      expect(prismaMocks.consumable.update).toHaveBeenCalledWith({
        where: { id: 'consumable-2' },
        data: { isInUse: false },
      });
      expect(prismaMocks.checklistRunConsumable.update).toHaveBeenCalledWith({
        where: { id: 'run-consumable-2' },
        data: {
          enoughForAnotherTreatment: false,
          unitConsumed: true,
        },
      });
      expectAuditEvent({
        action: 'RECORD_EXTRA_CONSUMABLES',
        newValues: {
          usedExtras: false,
          extraQuantities: [],
          reasonRecorded: false,
          continuousChecks: [
            {
              consumableId: 'consumable-2',
              enoughForAnotherTreatment: false,
              unitConsumed: true,
            },
          ],
        },
      });
    });

    it('keeps remaining stock as the in-use unit after a continuous check', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      prismaMocks.checklistRunConsumable.findMany.mockResolvedValue([
        continuousItem,
      ]);
      prismaMocks.consumable.findUniqueOrThrow.mockResolvedValue({
        stockCount: 4,
      });
      prismaMocks.checklistRun.findUniqueOrThrow.mockResolvedValue({
        id: 'checklist-1',
      });

      await service.recordExtraConsumables(
        'checklist-1',
        {
          usedExtras: false,
          continuousChecks: [
            {
              consumableId: 'consumable-2',
              enoughForAnotherTreatment: false,
            },
          ],
        },
        clinician,
        audit
      );

      expect(prismaMocks.consumable.update).toHaveBeenCalledWith({
        where: { id: 'consumable-2' },
        data: { isInUse: true },
      });
    });

    it('restores a depleted unit when the continuous answer is corrected', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      prismaMocks.checklistRunConsumable.findMany.mockResolvedValue([
        { ...continuousItem, unitConsumed: true },
      ]);
      prismaMocks.checklistRun.findUniqueOrThrow.mockResolvedValue({
        id: 'checklist-1',
      });

      await service.recordExtraConsumables(
        'checklist-1',
        {
          usedExtras: false,
          continuousChecks: [
            {
              consumableId: 'consumable-2',
              enoughForAnotherTreatment: true,
            },
          ],
        },
        clinician,
        audit
      );

      expect(prismaMocks.consumable.update).toHaveBeenCalledWith({
        where: { id: 'consumable-2' },
        data: { stockCount: { increment: 1 }, isInUse: true },
      });
      expect(prismaMocks.checklistRunConsumable.update).toHaveBeenCalledWith({
        where: { id: 'run-consumable-2' },
        data: {
          enoughForAnotherTreatment: true,
          unitConsumed: false,
        },
      });
    });

    it('rejects a continuous check for an unknown or discrete consumable', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      prismaMocks.checklistRunConsumable.findMany.mockResolvedValue([runItem]);

      await expect(
        service.recordExtraConsumables(
          'checklist-1',
          {
            usedExtras: false,
            continuousChecks: [
              {
                consumableId: 'consumable-missing',
                enoughForAnotherTreatment: true,
              },
            ],
          },
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(BadRequestException);

      await expect(
        service.recordExtraConsumables(
          'checklist-1',
          {
            usedExtras: false,
            continuousChecks: [
              { consumableId: 'consumable-1', enoughForAnotherTreatment: true },
            ],
          },
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects duplicate continuous checks', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      prismaMocks.checklistRunConsumable.findMany.mockResolvedValue([
        continuousItem,
      ]);

      await expect(
        service.recordExtraConsumables(
          'checklist-1',
          {
            usedExtras: false,
            continuousChecks: [
              { consumableId: 'consumable-2', enoughForAnotherTreatment: true },
              { consumableId: 'consumable-2', enoughForAnotherTreatment: true },
            ],
          },
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('requires a sufficiency answer for every continuous consumable', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      prismaMocks.checklistRunConsumable.findMany.mockResolvedValue([
        continuousItem,
      ]);

      await expect(
        service.recordExtraConsumables(
          'checklist-1',
          { usedExtras: false },
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('restores planned consumables when a started run is cancelled', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      prismaMocks.checklistRun.findUnique.mockResolvedValue({
        id: 'checklist-1',
        status: ChecklistStatus.ACTIVE,
        clinicianId: clinician.id,
        extraConsumablesChecked: true,
        plannedConsumablesDeductedAt: new Date('2026-01-01T10:00:00.000Z'),
      });
      prismaMocks.checklistRunConsumable.findMany.mockResolvedValue([runItem]);
      prismaMocks.checklistRun.updateMany.mockResolvedValue({ count: 1 });
      setUpdatedChecklist(ChecklistStatus.CANCELLED);

      await service.cancelChecklist('checklist-1', clinician, audit, 'Aborted');

      expect(prismaMocks.consumable.update).toHaveBeenCalledWith({
        where: { id: 'consumable-1' },
        data: { stockCount: { increment: 3 } },
      });
    });

    it('restores a depleted continuous unit when a started run is cancelled', async () => {
      prismaMocks.checklistRun.findUnique.mockResolvedValue({
        id: 'checklist-1',
        status: ChecklistStatus.ACTIVE,
        clinicianId: clinician.id,
        extraConsumablesChecked: true,
        plannedConsumablesDeductedAt: new Date('2026-01-01T10:00:00.000Z'),
      });
      prismaMocks.checklistRunConsumable.findMany.mockResolvedValue([
        { ...continuousItem, unitConsumed: true },
      ]);
      prismaMocks.checklistRun.updateMany.mockResolvedValue({ count: 1 });
      setUpdatedChecklist(ChecklistStatus.CANCELLED);

      await service.cancelChecklist('checklist-1', clinician, audit, 'Aborted');

      expect(prismaMocks.consumable.update).toHaveBeenCalledWith({
        where: { id: 'consumable-2' },
        data: { stockCount: { increment: 1 }, isInUse: true },
      });
      expectAuditEvent({
        action: 'CANCEL_CHECKLIST_RUN',
        newValues: expect.objectContaining({
          restoredConsumables: [
            {
              consumableId: 'consumable-2',
              name: 'Emollient cream',
              quantity: 1,
            },
          ],
        }),
      });
    });

    it('blocks completion until the extra-consumables check is answered', async () => {
      prismaMocks.checklistRun.findUnique.mockResolvedValue({
        id: 'checklist-1',
        status: ChecklistStatus.ACTIVE,
        clinicianId: clinician.id,
        extraConsumablesChecked: false,
        plannedConsumablesDeductedAt: new Date('2026-01-01T10:00:00.000Z'),
      });
      prismaMocks.checklistRunStep.count.mockResolvedValue(0);
      prismaMocks.checklistRunConsumable.count.mockResolvedValue(1);

      await expect(
        service.completeChecklist('checklist-1', clinician, audit)
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prismaMocks.checklistRun.updateMany).not.toHaveBeenCalled();
    });
  });
});
