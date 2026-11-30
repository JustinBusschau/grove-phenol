import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.module';
import { CreateMedicationDto } from './dto/create-medication.dto';
import { UpdateMedicationDto } from './dto/update-medication.dto';

@Injectable()
export class MedicationsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll() {
    return this.prisma.medication.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
    });
  }

  async findById(id: string) {
    return this.prisma.medication.findUnique({
      where: { id },
      include: {
        checklists: {
          where: { status: { not: 'CANCELLED' } },
          orderBy: { createdAt: 'desc' },
          take: 5,
        },
      },
    });
  }

  async create(data: CreateMedicationDto) {
    return this.prisma.medication.create({
      data,
    });
  }

  async update(id: string, data: UpdateMedicationDto) {
    return this.prisma.medication.update({
      where: { id },
      data,
    });
  }

  async deactivate(id: string) {
    return this.prisma.medication.update({
      where: { id },
      data: { isActive: false },
    });
  }
}
