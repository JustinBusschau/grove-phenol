import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { MedicationsService } from './medications.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import {
  ApiAuthenticatedRoute,
  ApiInvalidRequest,
  ApiMissingResource,
} from '../common/swagger/api-errors';
import { CreateMedicationDto } from './dto/create-medication.dto';
import { UpdateMedicationDto } from './dto/update-medication.dto';

@ApiTags('medications')
@Controller('medications')
@UseGuards(JwtAuthGuard, RolesGuard)
export class MedicationsController {
  constructor(private readonly medicationsService: MedicationsService) {}

  @Get()
  @ApiOperation({ summary: 'Get all active medications' })
  @ApiAuthenticatedRoute()
  @ApiResponse({
    status: 200,
    description: 'Medications retrieved successfully',
  })
  async findAll() {
    return this.medicationsService.findAll();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get medication by ID' })
  @ApiAuthenticatedRoute()
  @ApiResponse({ status: 200, description: 'Medication found' })
  @ApiMissingResource('Medication not found')
  async findById(@Param('id') id: string) {
    return this.medicationsService.findById(id);
  }

  @Post()
  @Roles('ADMIN', 'CLINICIAN')
  @ApiOperation({ summary: 'Create new medication' })
  @ApiAuthenticatedRoute()
  @ApiInvalidRequest('Invalid medication payload')
  @ApiResponse({ status: 201, description: 'Medication created successfully' })
  async create(@Body() data: CreateMedicationDto) {
    return this.medicationsService.create(data);
  }

  @Put(':id')
  @Roles('ADMIN', 'CLINICIAN')
  @ApiOperation({ summary: 'Update medication' })
  @ApiAuthenticatedRoute()
  @ApiInvalidRequest('Invalid medication update payload')
  @ApiResponse({ status: 200, description: 'Medication updated successfully' })
  @ApiMissingResource('Medication not found')
  async update(@Param('id') id: string, @Body() data: UpdateMedicationDto) {
    return this.medicationsService.update(id, data);
  }

  @Delete(':id')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Deactivate medication (soft delete)' })
  @ApiAuthenticatedRoute()
  @ApiResponse({
    status: 200,
    description: 'Medication deactivated successfully',
  })
  @ApiMissingResource('Medication not found')
  async deactivate(@Param('id') id: string) {
    return this.medicationsService.deactivate(id);
  }
}
