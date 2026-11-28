import { Test, TestingModule } from '@nestjs/testing';
import { ChecklistsService } from './checklists.service';
import { PrismaService } from '../common/prisma/prisma.module';

describe('ChecklistsService', () => {
  let service: ChecklistsService;
  let prismaService: PrismaService;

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

  describe('findAll', () => {
    it('should return array of checklists', async () => {
      const mockChecklists = [
        {
          id: '1',
          patientId: 'patient1',
          medicationId: 'med1',
          status: 'DRAFT',
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ];

      (prismaService.infusionChecklist.findMany as jest.Mock).mockResolvedValue(mockChecklists);

      const result = await service.findAll();

      expect(result).toEqual(mockChecklists);
    });

    it('should handle empty result', async () => {
      (prismaService.infusionChecklist.findMany as jest.Mock).mockResolvedValue([]);

      const result = await service.findAll();

      expect(result).toEqual([]);
    });
  });

  describe('findById', () => {
    it('should return checklist when found', async () => {
      const mockChecklist = {
        id: '1',
        patientId: 'patient1',
        medicationId: 'med1',
        status: 'DRAFT',
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      (prismaService.infusionChecklist.findUnique as jest.Mock).mockResolvedValue(mockChecklist);

      const result = await service.findById('1');

      expect(result).toEqual(mockChecklist);
    });

    it('should return null when not found', async () => {
      (prismaService.infusionChecklist.findUnique as jest.Mock).mockResolvedValue(null);

      const result = await service.findById('999');

      expect(result).toBeNull();
    });
  });

  describe('create', () => {
    it('copies template steps, starts as DRAFT and writes an audit event', async () => {
      const data = {
        patientId: 'patient-1',
        clinicianId: 'clinician-1',
        medicationId: 'med-1',
        notes: 'Initial assessment',
      };
      const createdChecklist = { id: 'checklist-1', ...data, status: 'DRAFT' };

      (prismaService.checklistStep.findMany as jest.Mock).mockResolvedValue([
        { title: 'Confirm consent', description: null, order: 1 },
        { title: 'Verify medication', description: 'Check label', order: 2 },
      ]);
      (prismaService.infusionChecklist.create as jest.Mock).mockResolvedValue(createdChecklist);

      await expect(service.create(data)).resolves.toEqual(createdChecklist);

      expect(prismaService.checklistStep.findMany).toHaveBeenCalledWith({
        where: { checklistId: null },
        orderBy: { order: 'asc' },
      });
      expect(prismaService.infusionChecklist.create).toHaveBeenCalledWith({
        data: {
          ...data,
          status: 'DRAFT',
          steps: {
            create: [
              { title: 'Confirm consent', description: null, order: 1 },
              { title: 'Verify medication', description: 'Check label', order: 2 },
            ],
          },
        },
        include: { steps: { orderBy: { order: 'asc' } } },
      });
      expectAuditEvent({
        userId: 'clinician-1',
        action: 'CREATE_CHECKLIST',
        resourceType: 'InfusionChecklist',
        resourceId: 'checklist-1',
        newValues: createdChecklist,
      });
    });
  });

  describe('startChecklist', () => {
    it('moves the checklist to ACTIVE and records who started it', async () => {
      const startedAt = new Date('2026-01-01T10:00:00.000Z');
      (prismaService.infusionChecklist.update as jest.Mock).mockResolvedValue({
        id: 'checklist-1',
        status: 'ACTIVE',
        startedAt,
      });

      await service.startChecklist('checklist-1', 'clinician-1');

      expect(prismaService.infusionChecklist.update).toHaveBeenCalledWith({
        where: { id: 'checklist-1' },
        data: { status: 'ACTIVE', startedAt: expect.any(Date) },
      });
      expectAuditEvent({
        userId: 'clinician-1',
        action: 'START_CHECKLIST',
        resourceType: 'InfusionChecklist',
        resourceId: 'checklist-1',
        newValues: { status: 'ACTIVE', startedAt },
      });
    });
  });

  describe('completeStep', () => {
    it('marks the step complete and records an audit event linked to the checklist', async () => {
      const completedAt = new Date('2026-01-01T11:00:00.000Z');
      (prismaService.checklistStep.update as jest.Mock).mockResolvedValue({
        id: 'step-1',
        isCompleted: true,
        completedAt,
        completedBy: 'clinician-1',
      });

      await service.completeStep('checklist-1', 'step-1', 'clinician-1', 'Observed and signed');

      expect(prismaService.checklistStep.update).toHaveBeenCalledWith({
        where: { id: 'step-1' },
        data: {
          isCompleted: true,
          completedAt: expect.any(Date),
          completedBy: 'clinician-1',
          notes: 'Observed and signed',
        },
      });
      expectAuditEvent({
        userId: 'clinician-1',
        action: 'COMPLETE_STEP',
        resourceType: 'ChecklistStep',
        resourceId: 'step-1',
        checklistId: 'checklist-1',
        checklistStepId: 'step-1',
        newValues: {
          isCompleted: true,
          completedAt,
          completedBy: 'clinician-1',
        },
      });
    });
  });

  describe('completeChecklist', () => {
    it('completes the checklist and records an audit event when every step is complete', async () => {
      const completedAt = new Date('2026-01-01T12:00:00.000Z');
      (prismaService.checklistStep.count as jest.Mock).mockResolvedValue(0);
      (prismaService.infusionChecklist.update as jest.Mock).mockResolvedValue({
        id: 'checklist-1',
        status: 'COMPLETED',
        completedAt,
      });

      await service.completeChecklist('checklist-1', 'clinician-1');

      expect(prismaService.checklistStep.count).toHaveBeenCalledWith({
        where: { checklistId: 'checklist-1', isCompleted: false },
      });
      expectAuditEvent({
        userId: 'clinician-1',
        action: 'COMPLETE_CHECKLIST',
        resourceType: 'InfusionChecklist',
        resourceId: 'checklist-1',
        newValues: { status: 'COMPLETED', completedAt },
      });
    });

    it('refuses to complete a checklist with incomplete steps and writes no audit event', async () => {
      (prismaService.checklistStep.count as jest.Mock).mockResolvedValue(2);

      await expect(service.completeChecklist('checklist-1', 'clinician-1')).rejects.toThrow(
        'Cannot complete checklist with incomplete steps',
      );
      expect(prismaService.infusionChecklist.update).not.toHaveBeenCalled();
      expect(prismaService.auditEvent.create).not.toHaveBeenCalled();
    });
  });

  describe('cancelChecklist', () => {
    it('cancels the checklist with a reason and records an audit event', async () => {
      (prismaService.infusionChecklist.update as jest.Mock).mockResolvedValue({
        id: 'checklist-1',
        status: 'CANCELLED',
        notes: 'Patient absent',
      });

      await service.cancelChecklist('checklist-1', 'clinician-1', 'Patient absent');

      expect(prismaService.infusionChecklist.update).toHaveBeenCalledWith({
        where: { id: 'checklist-1' },
        data: { status: 'CANCELLED', notes: 'Patient absent' },
      });
      expectAuditEvent({
        userId: 'clinician-1',
        action: 'CANCEL_CHECKLIST',
        resourceType: 'InfusionChecklist',
        resourceId: 'checklist-1',
        newValues: { status: 'CANCELLED', notes: 'Patient absent' },
      });
    });
  });
});
