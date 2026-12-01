import { Test, TestingModule } from '@nestjs/testing';
import { MedicationsService } from './medications.service';
import { PrismaService } from '../common/prisma/prisma.module';

describe('MedicationsService', () => {
  let service: MedicationsService;
  let prismaService: PrismaService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MedicationsService,
        {
          provide: PrismaService,
          useValue: {
            medication: {
              findMany: jest.fn(),
              findUnique: jest.fn(),
              create: jest.fn(),
              update: jest.fn(),
            },
          },
        },
      ],
    }).compile();

    service = module.get<MedicationsService>(MedicationsService);
    prismaService = module.get<PrismaService>(PrismaService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('findAll', () => {
    it('should return array of medications', async () => {
      const mockMedications = [
        {
          id: '1',
          name: 'Aspirin',
          description: 'Pain reliever',
          concentration: '100mg',
          unit: 'tablet',
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        {
          id: '2',
          name: 'Ibuprofen',
          description: 'Anti-inflammatory',
          concentration: '200mg',
          unit: 'tablet',
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ];

      (prismaService.medication.findMany as jest.Mock).mockResolvedValue(
        mockMedications
      );

      const result = await service.findAll();

      expect(result).toEqual(mockMedications);
      expect(prismaService.medication.findMany).toHaveBeenCalledWith({
        where: { isActive: true },
        orderBy: { name: 'asc' },
      });
    });

    it('should handle empty result', async () => {
      (prismaService.medication.findMany as jest.Mock).mockResolvedValue([]);

      const result = await service.findAll();

      expect(result).toEqual([]);
    });
  });

  describe('findById', () => {
    it('should return medication when found', async () => {
      const mockMedication = {
        id: '1',
        name: 'Aspirin',
        description: 'Pain reliever',
        concentration: '100mg',
        unit: 'tablet',
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      (prismaService.medication.findUnique as jest.Mock).mockResolvedValue(
        mockMedication
      );

      const result = await service.findById('1');

      expect(result).toEqual(mockMedication);
      expect(prismaService.medication.findUnique).toHaveBeenCalledWith({
        where: { id: '1' },
        include: {
          processTemplates: {
            where: { isActive: true },
            orderBy: { updatedAt: 'desc' },
            take: 5,
          },
        },
      });
    });

    it('should return null when not found', async () => {
      (prismaService.medication.findUnique as jest.Mock).mockResolvedValue(
        null
      );

      const result = await service.findById('999');

      expect(result).toBeNull();
    });
  });

  describe('create', () => {
    it('passes the medication payload to Prisma unchanged', async () => {
      const data = {
        name: 'Immunoglobulin',
        description: 'IV infusion',
        concentration: '10g',
        unit: 'vial',
      };
      const created = { id: 'med-1', ...data };
      (prismaService.medication.create as jest.Mock).mockResolvedValue(created);

      await expect(service.create(data)).resolves.toEqual(created);
      expect(prismaService.medication.create).toHaveBeenCalledWith({ data });
    });
  });

  describe('update', () => {
    it('passes only the supplied fields to Prisma', async () => {
      const data = { isActive: false };
      const updated = { id: 'med-1', ...data };
      (prismaService.medication.update as jest.Mock).mockResolvedValue(updated);

      await expect(service.update('med-1', data)).resolves.toEqual(updated);
      expect(prismaService.medication.update).toHaveBeenCalledWith({
        where: { id: 'med-1' },
        data,
      });
    });
  });

  describe('deactivate', () => {
    it('sets isActive to false', async () => {
      const updated = { id: 'med-1', isActive: false };
      (prismaService.medication.update as jest.Mock).mockResolvedValue(updated);

      await expect(service.deactivate('med-1')).resolves.toEqual(updated);
      expect(prismaService.medication.update).toHaveBeenCalledWith({
        where: { id: 'med-1' },
        data: { isActive: false },
      });
    });
  });
});
