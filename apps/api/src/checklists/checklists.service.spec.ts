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
  infusionChecklist: {
    findMany: jest.Mock;
    findUnique: jest.Mock;
    findUniqueOrThrow: jest.Mock;
    create: jest.Mock;
    updateMany: jest.Mock;
  };
  checklistStep: {
    findMany: jest.Mock;
    findFirst: jest.Mock;
    count: jest.Mock;
    findUniqueOrThrow: jest.Mock;
    updateMany: jest.Mock;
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
      infusionChecklist: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        findUniqueOrThrow: jest.fn(),
        create: jest.fn(),
        updateMany: jest.fn(),
      },
      checklistStep: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        count: jest.fn(),
        findUniqueOrThrow: jest.fn(),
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
    prismaMocks.infusionChecklist.findUnique.mockResolvedValue({
      id: 'checklist-1',
      status,
      clinicianId,
    });
  };

  const setUpdatedChecklist = (
    status: ChecklistStatus,
    extra: Record<string, unknown> = {}
  ) => {
    prismaMocks.infusionChecklist.findUniqueOrThrow.mockResolvedValue({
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
    it('should return array of checklists', async () => {
      const mockChecklists = [
        {
          id: '1',
          patientId: 'PT-ABC123',
          medicationId: 'med1',
          status: ChecklistStatus.DRAFT,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ];

      prismaMocks.infusionChecklist.findMany.mockResolvedValue(mockChecklists);

      await expect(service.findAll()).resolves.toEqual(mockChecklists);
    });

    it('should handle empty result', async () => {
      prismaMocks.infusionChecklist.findMany.mockResolvedValue([]);

      await expect(service.findAll()).resolves.toEqual([]);
    });
  });

  describe('findById', () => {
    it('should return checklist when found', async () => {
      const mockChecklist = {
        id: '1',
        patientId: 'PT-ABC123',
        medicationId: 'med1',
        status: ChecklistStatus.DRAFT,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      prismaMocks.infusionChecklist.findUnique.mockResolvedValue(mockChecklist);

      await expect(service.findById('1')).resolves.toEqual(mockChecklist);
    });

    it('should return null when not found', async () => {
      prismaMocks.infusionChecklist.findUnique.mockResolvedValue(null);

      await expect(service.findById('999')).resolves.toBeNull();
    });
  });

  describe('create', () => {
    it('copies template steps, starts as DRAFT and writes an audited event in a transaction', async () => {
      const data = {
        patientId: 'PT-ABC123',
        medicationId: 'med-1',
        notes: 'Initial assessment',
      };
      const createdChecklist = {
        id: 'checklist-1',
        ...data,
        clinicianId: clinician.id,
        status: ChecklistStatus.DRAFT,
      };

      prismaMocks.checklistStep.findMany.mockResolvedValue([
        { title: 'Confirm consent', description: null, order: 1 },
        { title: 'Verify medication', description: 'Check label', order: 2 },
      ]);
      prismaMocks.infusionChecklist.create.mockResolvedValue(createdChecklist);

      await expect(service.create(data, clinician, audit)).resolves.toEqual(
        createdChecklist
      );

      expect(prismaMocks.infusionChecklist.create).toHaveBeenCalledWith({
        data: {
          ...data,
          clinicianId: clinician.id,
          status: ChecklistStatus.DRAFT,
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
        include: { steps: { orderBy: { order: 'asc' } } },
      });
      expectAuditEvent({
        userId: clinician.id,
        action: 'CREATE_CHECKLIST',
        resourceType: 'InfusionChecklist',
        resourceId: 'checklist-1',
        checklistId: 'checklist-1',
        newValues: {
          id: 'checklist-1',
          patientId: 'PT-ABC123',
          status: ChecklistStatus.DRAFT,
          clinicianId: clinician.id,
        },
      });
      expectOneTransaction();
    });
  });

  describe('startChecklist', () => {
    it('moves a DRAFT checklist to ACTIVE and audits the transition', async () => {
      setChecklistState(ChecklistStatus.DRAFT);
      const startedAt = new Date('2026-01-01T10:00:00.000Z');
      setUpdatedChecklist(ChecklistStatus.ACTIVE, { startedAt });
      prismaMocks.infusionChecklist.updateMany.mockResolvedValue({ count: 1 });

      await expect(
        service.startChecklist('checklist-1', clinician, audit)
      ).resolves.toEqual({
        id: 'checklist-1',
        status: ChecklistStatus.ACTIVE,
        startedAt,
      });

      expect(prismaMocks.infusionChecklist.updateMany).toHaveBeenCalledWith({
        where: { id: 'checklist-1', status: ChecklistStatus.DRAFT },
        data: {
          status: ChecklistStatus.ACTIVE,
          startedAt: expect.any(Date),
        },
      });
      expectAuditEvent({
        userId: clinician.id,
        action: 'START_CHECKLIST',
        resourceType: 'InfusionChecklist',
        resourceId: 'checklist-1',
        checklistId: 'checklist-1',
        oldValues: { status: ChecklistStatus.DRAFT },
        newValues: {
          status: ChecklistStatus.ACTIVE,
          startedAt,
        },
      });
      expectOneTransaction();
    });

    it('refuses a transition from COMPLETED', async () => {
      setChecklistState(ChecklistStatus.COMPLETED);

      await expect(
        service.startChecklist('checklist-1', clinician, audit)
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prismaMocks.infusionChecklist.updateMany).not.toHaveBeenCalled();
      expect(prismaMocks.auditEvent.create).not.toHaveBeenCalled();
    });

    it('refuses a checklist owned by another clinician', async () => {
      setChecklistState(ChecklistStatus.DRAFT, 'clinician-2');

      await expect(
        service.startChecklist('checklist-1', clinician, audit)
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prismaMocks.infusionChecklist.updateMany).not.toHaveBeenCalled();
    });

    it('allows an admin to act on another clinician checklist', async () => {
      setChecklistState(ChecklistStatus.DRAFT, 'clinician-2');
      setUpdatedChecklist(ChecklistStatus.ACTIVE);
      prismaMocks.infusionChecklist.updateMany.mockResolvedValue({ count: 1 });

      await expect(
        service.startChecklist('checklist-1', admin, audit)
      ).resolves.toEqual({
        id: 'checklist-1',
        status: ChecklistStatus.ACTIVE,
      });
    });

    it('refuses a missing checklist', async () => {
      prismaMocks.infusionChecklist.findUnique.mockResolvedValue(null);

      await expect(
        service.startChecklist('missing', clinician, audit)
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prismaMocks.infusionChecklist.updateMany).not.toHaveBeenCalled();
    });

    it('refuses a stale transition when another write changed the status', async () => {
      setChecklistState(ChecklistStatus.DRAFT);
      prismaMocks.infusionChecklist.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.startChecklist('checklist-1', clinician, audit)
      ).rejects.toBeInstanceOf(ConflictException);
      expect(
        prismaMocks.infusionChecklist.findUniqueOrThrow
      ).not.toHaveBeenCalled();
      expect(prismaMocks.auditEvent.create).not.toHaveBeenCalled();
    });
  });

  describe('completeStep', () => {
    it('marks an owned step complete on an ACTIVE checklist and audits it', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      const completedAt = new Date('2026-01-01T11:00:00.000Z');
      prismaMocks.checklistStep.findFirst.mockResolvedValue({
        id: 'step-1',
        isCompleted: false,
      });
      prismaMocks.checklistStep.updateMany.mockResolvedValue({ count: 1 });
      prismaMocks.checklistStep.findUniqueOrThrow.mockResolvedValue({
        id: 'step-1',
        isCompleted: true,
        completedAt,
        completedBy: clinician.id,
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
      });

      expect(prismaMocks.checklistStep.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'step-1',
          checklistId: 'checklist-1',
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
        resourceType: 'ChecklistStep',
        resourceId: 'step-1',
        checklistId: 'checklist-1',
        checklistStepId: 'step-1',
        oldValues: { isCompleted: false },
        newValues: {
          isCompleted: true,
          completedAt,
          completedBy: clinician.id,
        },
      });
      expectOneTransaction();
    });

    it('refuses a step that belongs to another checklist', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      prismaMocks.checklistStep.findFirst.mockResolvedValue(null);

      await expect(
        service.completeStep('checklist-1', 'step-9', clinician, audit)
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prismaMocks.checklistStep.updateMany).not.toHaveBeenCalled();
    });

    it('refuses steps on a DRAFT checklist', async () => {
      setChecklistState(ChecklistStatus.DRAFT);

      await expect(
        service.completeStep('checklist-1', 'step-1', clinician, audit)
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prismaMocks.checklistStep.findFirst).not.toHaveBeenCalled();
    });

    it('refuses an already completed step', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      prismaMocks.checklistStep.findFirst.mockResolvedValue({
        id: 'step-1',
        isCompleted: true,
      });

      await expect(
        service.completeStep('checklist-1', 'step-1', clinician, audit)
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prismaMocks.checklistStep.updateMany).not.toHaveBeenCalled();
    });

    it('refuses a stale step completion', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      prismaMocks.checklistStep.findFirst.mockResolvedValue({
        id: 'step-1',
        isCompleted: false,
      });
      prismaMocks.checklistStep.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.completeStep('checklist-1', 'step-1', clinician, audit)
      ).rejects.toBeInstanceOf(ConflictException);
      expect(
        prismaMocks.checklistStep.findUniqueOrThrow
      ).not.toHaveBeenCalled();
      expect(prismaMocks.auditEvent.create).not.toHaveBeenCalled();
    });
  });

  describe('completeChecklist', () => {
    it('completes an ACTIVE checklist when every step is complete', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      const completedAt = new Date('2026-01-01T12:00:00.000Z');
      prismaMocks.checklistStep.count.mockResolvedValue(0);
      prismaMocks.infusionChecklist.updateMany.mockResolvedValue({ count: 1 });
      setUpdatedChecklist(ChecklistStatus.COMPLETED, { completedAt });

      await expect(
        service.completeChecklist('checklist-1', clinician, audit)
      ).resolves.toEqual({
        id: 'checklist-1',
        status: ChecklistStatus.COMPLETED,
        completedAt,
      });

      expect(prismaMocks.infusionChecklist.updateMany).toHaveBeenCalledWith({
        where: { id: 'checklist-1', status: ChecklistStatus.ACTIVE },
        data: {
          status: ChecklistStatus.COMPLETED,
          completedAt: expect.any(Date),
        },
      });
      expectAuditEvent({
        userId: clinician.id,
        action: 'COMPLETE_CHECKLIST',
        resourceType: 'InfusionChecklist',
        resourceId: 'checklist-1',
        checklistId: 'checklist-1',
        oldValues: { status: ChecklistStatus.ACTIVE },
        newValues: {
          status: ChecklistStatus.COMPLETED,
          completedAt,
        },
      });
      expectOneTransaction();
    });

    it('refuses to complete a checklist with incomplete steps', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      prismaMocks.checklistStep.count.mockResolvedValue(2);

      await expect(
        service.completeChecklist('checklist-1', clinician, audit)
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prismaMocks.infusionChecklist.updateMany).not.toHaveBeenCalled();
      expect(prismaMocks.auditEvent.create).not.toHaveBeenCalled();
    });

    it('refuses to complete a DRAFT checklist', async () => {
      setChecklistState(ChecklistStatus.DRAFT);

      await expect(
        service.completeChecklist('checklist-1', clinician, audit)
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prismaMocks.checklistStep.count).not.toHaveBeenCalled();
    });

    it('refuses a stale checklist completion', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      prismaMocks.checklistStep.count.mockResolvedValue(0);
      prismaMocks.infusionChecklist.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.completeChecklist('checklist-1', clinician, audit)
      ).rejects.toBeInstanceOf(ConflictException);
      expect(
        prismaMocks.infusionChecklist.findUniqueOrThrow
      ).not.toHaveBeenCalled();
      expect(prismaMocks.auditEvent.create).not.toHaveBeenCalled();
    });
  });

  describe('cancelChecklist', () => {
    it('cancels an ACTIVE checklist with a reason and audits it', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      prismaMocks.infusionChecklist.updateMany.mockResolvedValue({ count: 1 });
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

      expect(prismaMocks.infusionChecklist.updateMany).toHaveBeenCalledWith({
        where: { id: 'checklist-1', status: ChecklistStatus.ACTIVE },
        data: {
          status: ChecklistStatus.CANCELLED,
          notes: 'Patient absent',
        },
      });
      expectAuditEvent({
        userId: clinician.id,
        action: 'CANCEL_CHECKLIST',
        resourceType: 'InfusionChecklist',
        resourceId: 'checklist-1',
        checklistId: 'checklist-1',
        oldValues: { status: ChecklistStatus.ACTIVE },
        newValues: {
          status: ChecklistStatus.CANCELLED,
          notes: 'Patient absent',
        },
      });
      expectOneTransaction();
    });

    it('refuses to cancel a COMPLETED checklist', async () => {
      setChecklistState(ChecklistStatus.COMPLETED);

      await expect(
        service.cancelChecklist('checklist-1', clinician, audit)
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prismaMocks.infusionChecklist.updateMany).not.toHaveBeenCalled();
    });

    it('refuses to cancel another clinician checklist', async () => {
      setChecklistState(ChecklistStatus.ACTIVE, 'clinician-2');

      await expect(
        service.cancelChecklist('checklist-1', clinician, audit)
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prismaMocks.infusionChecklist.updateMany).not.toHaveBeenCalled();
    });

    it('refuses a stale cancellation', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      prismaMocks.infusionChecklist.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.cancelChecklist('checklist-1', clinician, audit)
      ).rejects.toBeInstanceOf(ConflictException);
      expect(
        prismaMocks.infusionChecklist.findUniqueOrThrow
      ).not.toHaveBeenCalled();
      expect(prismaMocks.auditEvent.create).not.toHaveBeenCalled();
    });
  });
});
