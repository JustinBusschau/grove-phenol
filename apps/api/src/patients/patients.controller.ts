import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuthenticatedRequest } from '../auth/types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { Audit, AuditContext } from '../common/audit/audit-context';
import {
  ApiAuthenticatedRoute,
  ApiInvalidRequest,
  ApiMissingResource,
} from '../common/swagger/api-errors';
import { CreatePatientDto } from './dto/create-patient.dto';
import { PatientQueryDto } from './dto/patient-query.dto';
import { PatientStatusDto } from './dto/patient-status.dto';
import { PatientsService } from './patients.service';

@ApiTags('patients')
@Controller('patients')
@UseGuards(JwtAuthGuard, RolesGuard)
export class PatientsController {
  constructor(private readonly patientsService: PatientsService) {}

  @Get()
  @Roles('ADMIN', 'CLINICIAN')
  @ApiOperation({
    summary: 'Find active patients by display label or reference',
  })
  @ApiAuthenticatedRoute()
  @ApiInvalidRequest('Invalid patient search parameters')
  @ApiResponse({ status: 200, description: 'Patients retrieved successfully' })
  async findAll(@Query() query: PatientQueryDto) {
    return this.patientsService.findAll(query);
  }

  @Get(':id')
  @Roles('ADMIN', 'CLINICIAN')
  @ApiOperation({ summary: 'Get a patient, including archived records' })
  @ApiAuthenticatedRoute()
  @ApiResponse({ status: 200, description: 'Patient found' })
  @ApiMissingResource('Patient not found')
  async findById(@Param('id') id: string) {
    return this.patientsService.findById(id);
  }

  @Post()
  @Roles('ADMIN', 'CLINICIAN')
  @ApiOperation({ summary: 'Create a patient with an opaque reference' })
  @ApiAuthenticatedRoute()
  @ApiInvalidRequest('Invalid preferred name or surname initial')
  @ApiResponse({ status: 201, description: 'Patient created successfully' })
  async create(
    @Body() data: CreatePatientDto,
    @Request() req: AuthenticatedRequest,
    @Audit() audit: AuditContext
  ) {
    return this.patientsService.create(data, req.user, audit);
  }

  @Put(':id/status')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Archive or unarchive a patient' })
  @ApiAuthenticatedRoute()
  @ApiInvalidRequest('Invalid patient status')
  @ApiMissingResource('Patient not found')
  @ApiResponse({ status: 200, description: 'Patient status updated' })
  async setStatus(
    @Param('id') id: string,
    @Body() data: PatientStatusDto,
    @Request() req: AuthenticatedRequest,
    @Audit() audit: AuditContext
  ) {
    return this.patientsService.setStatus(id, data.status, req.user, audit);
  }
}
