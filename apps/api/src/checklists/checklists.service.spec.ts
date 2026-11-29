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

describe('ChecklistsService', () => {
  let service: ChecklistsService;
  let prismaService: PrismaService;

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

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ChecklistsService,
        {
          provide: PrismaService,
          useValue: {
            infusionChecklist: {
              findMany: jest.fn(),
              findUnique: jest.fn(),
              create: jest.fn(),
              update: jest.fn(),
            },
            checklistStep: {
              findMany: jest.fn(),
              findFirst: jest.fn(),
              count: jest.fn(),
              update: jest.fn(),
            },
            auditEvent: {
              create: jest.fn(),
            },
          },
        },
      ],
    }).compile();

    service = module.get<ChecklistsService>(ChecklistsService);
    prismaService = module.get<PrismaService>(PrismaService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  const expectAuditEvent = (expected: Record<string, unknown>) => {
    expect(prismaService.auditEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        ...expected,
        ipAddress: '127.0.0.1',
        userAgent: 'Phenol API',
      }),
    });
  };

  const setChecklistState = (
    status: ChecklistStatus,
    clinicianId = clinician.id
  ) => {
    (prismaService.infusionChecklist.findUnique as jest.Mock).mockResolvedValue(
      {
        id: 'checklist-1',
        status,
        clinicianId,
      }
    );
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

      (prismaService.infusionChecklist.findMany as jest.Mock).mockResolvedValue(
        mockChecklists
      );

      await expect(service.findAll()).resolves.toEqual(mockChecklists);
    });

    it('should handle empty result', async () => {
      (prismaService.infusionChecklist.findMany as jest.Mock).mockResolvedValue(
        []
      );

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

      (
        prismaService.infusionChecklist.findUnique as jest.Mock
      ).mockResolvedValue(mockChecklist);

      await expect(service.findById('1')).resolves.toEqual(mockChecklist);
    });

    it('should return null when not found', async () => {
      (
        prismaService.infusionChecklist.findUnique as jest.Mock
      ).mockResolvedValue(null);

      await expect(service.findById('999')).resolves.toBeNull();
    });
  });

  describe('create', () => {
    it('copies template steps, starts as DRAFT and writes an audit event', async () => {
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

      (prismaService.checklistStep.findMany as jest.Mock).mockResolvedValue([
        { title: 'Confirm consent', description: null, order: 1 },
        { title: 'Verify medication', description: 'Check label', order: 2 },
      ]);
      (prismaService.infusionChecklist.create as jest.Mock).mockResolvedValue(
        createdChecklist
      );

      await expect(service.create(data, clinician)).resolves.toEqual(
        createdChecklist
      );

      expect(prismaService.infusionChecklist.create).toHaveBeenCalledWith({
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
        newValues: createdChecklist,
      });
    });
  });

  describe('startChecklist', () => {
    it('moves a DRAFT checklist to ACTIVE', async () => {
      setChecklistState(ChecklistStatus.DRAFT);
      const startedAt = new Date('2026-01-01T10:00:00.000Z');
      (prismaService.infusionChecklist.update as jest.Mock).mockResolvedValue({
        id: 'checklist-1',
        status: ChecklistStatus.ACTIVE,
        startedAt,
      });

      await expect(
        service.startChecklist('checklist-1', clinician)
      ).resolves.toEqual({
        id: 'checklist-1',
        status: ChecklistStatus.ACTIVE,
        startedAt,
      });

      expectAuditEvent({
        userId: clinician.id,
        action: 'START_CHECKLIST',
        resourceType: 'InfusionChecklist',
        resourceId: 'checklist-1',
        newValues: {
          status: ChecklistStatus.ACTIVE,
          startedAt,
        },
      });
    });

    it('refuses a transition from COMPLETED', async () => {
      setChecklistState(ChecklistStatus.COMPLETED);

      await expect(
        service.startChecklist('checklist-1', clinician)
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prismaService.infusionChecklist.update).not.toHaveBeenCalled();
    });

    it('refuses a checklist owned by another clinician', async () => {
      setChecklistState(ChecklistStatus.DRAFT, 'clinician-2');

      await expect(
        service.startChecklist('checklist-1', clinician)
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('allows an admin to act on another clinician checklist', async () => {
      setChecklistState(ChecklistStatus.DRAFT, 'clinician-2');
      (prismaService.infusionChecklist.update as jest.Mock).mockResolvedValue({
        id: 'checklist-1',
        status: ChecklistStatus.ACTIVE,
      });

      await expect(
        service.startChecklist('checklist-1', admin)
      ).resolves.toEqual({ id: 'checklist-1', status: ChecklistStatus.ACTIVE });
    });

    it('refuses a missing checklist', async () => {
      (
        prismaService.infusionChecklist.findUnique as jest.Mock
      ).mockResolvedValue(null);

      await expect(
        service.startChecklist('missing', clinician)
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('completeStep', () => {
    it('marks an owned step complete on an ACTIVE checklist', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      const completedAt = new Date('2026-01-01T11:00:00.000Z');
      (prismaService.checklistStep.findFirst as jest.Mock).mockResolvedValue({
        id: 'step-1',
        isCompleted: false,
      });
      (prismaService.checklistStep.update as jest.Mock).mockResolvedValue({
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
          'Observed and signed'
        )
      ).resolves.toEqual({
        id: 'step-1',
        isCompleted: true,
        completedAt,
        completedBy: clinician.id,
      });

      expect(prismaService.checklistStep.update).toHaveBeenCalledWith({
        where: { id: 'step-1' },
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
        newValues: {
          isCompleted: true,
          completedAt,
          completedBy: clinician.id,
        },
      });
    });

    it('refuses a step that belongs to another checklist', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      (prismaService.checklistStep.findFirst as jest.Mock).mockResolvedValue(
        null
      );

      await expect(
        service.completeStep('checklist-1', 'step-9', clinician)
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prismaService.checklistStep.update).not.toHaveBeenCalled();
    });

    it('refuses steps on a DRAFT checklist', async () => {
      setChecklistState(ChecklistStatus.DRAFT);

      await expect(
        service.completeStep('checklist-1', 'step-1', clinician)
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('refuses an already completed step', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      (prismaService.checklistStep.findFirst as jest.Mock).mockResolvedValue({
        id: 'step-1',
        isCompleted: true,
      });

      await expect(
        service.completeStep('checklist-1', 'step-1', clinician)
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('completeChecklist', () => {
    it('completes an ACTIVE checklist when every step is complete', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      const completedAt = new Date('2026-01-01T12:00:00.000Z');
      (prismaService.checklistStep.count as jest.Mock).mockResolvedValue(0);
      (prismaService.infusionChecklist.update as jest.Mock).mockResolvedValue({
        id: 'checklist-1',
        status: ChecklistStatus.COMPLETED,
        completedAt,
      });

      await expect(
        service.completeChecklist('checklist-1', clinician)
      ).resolves.toEqual({
        id: 'checklist-1',
        status: ChecklistStatus.COMPLETED,
        completedAt,
      });

      expectAuditEvent({
        userId: clinician.id,
        action: 'COMPLETE_CHECKLIST',
        resourceType: 'InfusionChecklist',
        resourceId: 'checklist-1',
        newValues: {
          status: ChecklistStatus.COMPLETED,
          completedAt,
        },
      });
    });

    it('refuses to complete a checklist with incomplete steps', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      (prismaService.checklistStep.count as jest.Mock).mockResolvedValue(2);

      await expect(
        service.completeChecklist('checklist-1', clinician)
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prismaService.infusionChecklist.update).not.toHaveBeenCalled();
      expect(prismaService.auditEvent.create).not.toHaveBeenCalled();
    });

    it('refuses to complete a DRAFT checklist', async () => {
      setChecklistState(ChecklistStatus.DRAFT);

      await expect(
        service.completeChecklist('checklist-1', clinician)
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('cancelChecklist', () => {
    it('cancels an ACTIVE checklist with a reason', async () => {
      setChecklistState(ChecklistStatus.ACTIVE);
      (prismaService.infusionChecklist.update as jest.Mock).mockResolvedValue({
        id: 'checklist-1',
        status: ChecklistStatus.CANCELLED,
        notes: 'Patient absent',
      });

      await expect(
        service.cancelChecklist('checklist-1', clinician, 'Patient absent')
      ).resolves.toEqual({
        id: 'checklist-1',
        status: ChecklistStatus.CANCELLED,
        notes: 'Patient absent',
      });

      expectAuditEvent({
        userId: clinician.id,
        action: 'CANCEL_CHECKLIST',
        resourceType: 'InfusionChecklist',
        resourceId: 'checklist-1',
        newValues: {
          status: ChecklistStatus.CANCELLED,
          notes: 'Patient absent',
        },
      });
    });

    it('refuses to cancel a COMPLETED checklist', async () => {
      setChecklistState(ChecklistStatus.COMPLETED);

      await expect(
        service.cancelChecklist('checklist-1', clinician)
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prismaService.infusionChecklist.update).not.toHaveBeenCalled();
    });

    it('refuses to cancel another clinician checklist', async () => {
      setChecklistState(ChecklistStatus.ACTIVE, 'clinician-2');

      await expect(
        service.cancelChecklist('checklist-1', clinician)
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });
});
