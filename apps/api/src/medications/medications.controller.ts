import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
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
  ApiStateConflict,
} from '../common/swagger/api-errors';
import { CreateMedicationDto } from './dto/create-medication.dto';
import { CreateMedicationStockDeliveryDto } from './dto/create-medication-stock-delivery.dto';
import { CreateMedicationVariantDto } from './dto/create-medication-variant.dto';
import { UpdateMedicationDto } from './dto/update-medication.dto';
import { UpdateMedicationStockVialDto } from './dto/update-medication-stock-vial.dto';
import { UpdateMedicationVariantDto } from './dto/update-medication-variant.dto';
import { MedicationsService } from './medications.service';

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
  @ApiOperation({
    summary: 'Get medication with variants, deliveries and available vials',
  })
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
  async create(
    @Body() data: CreateMedicationDto,
    @Request() req: AuthenticatedRequest,
    @Audit() audit: AuditContext
  ) {
    return this.medicationsService.create(data, req.user, audit);
  }

  @Put(':id')
  @Roles('ADMIN', 'CLINICIAN')
  @ApiOperation({ summary: 'Update medication' })
  @ApiAuthenticatedRoute()
  @ApiInvalidRequest('Invalid medication update payload')
  @ApiResponse({ status: 200, description: 'Medication updated successfully' })
  @ApiMissingResource('Medication not found')
  async update(
    @Param('id') id: string,
    @Body() data: UpdateMedicationDto,
    @Request() req: AuthenticatedRequest,
    @Audit() audit: AuditContext
  ) {
    return this.medicationsService.update(id, data, req.user, audit);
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
  async deactivate(
    @Param('id') id: string,
    @Request() req: AuthenticatedRequest,
    @Audit() audit: AuditContext
  ) {
    return this.medicationsService.deactivate(id, req.user, audit);
  }

  @Post(':id/variants')
  @Roles('ADMIN', 'CLINICIAN')
  @ApiOperation({ summary: 'Create a medication pack-size variant' })
  @ApiAuthenticatedRoute()
  @ApiInvalidRequest('Invalid variant payload')
  @ApiMissingResource('Medication not found')
  @ApiResponse({ status: 201, description: 'Variant created successfully' })
  async createVariant(
    @Param('id') medicationId: string,
    @Body() data: CreateMedicationVariantDto,
    @Request() req: AuthenticatedRequest,
    @Audit() audit: AuditContext
  ) {
    return this.medicationsService.createVariant(
      medicationId,
      data,
      req.user,
      audit
    );
  }

  @Put(':id/variants/:variantId')
  @Roles('ADMIN', 'CLINICIAN')
  @ApiOperation({ summary: 'Update a medication pack-size variant' })
  @ApiAuthenticatedRoute()
  @ApiInvalidRequest('Invalid variant update payload')
  @ApiMissingResource('Medication or variant not found')
  @ApiResponse({ status: 200, description: 'Variant updated successfully' })
  async updateVariant(
    @Param('id') medicationId: string,
    @Param('variantId') variantId: string,
    @Body() data: UpdateMedicationVariantDto,
    @Request() req: AuthenticatedRequest,
    @Audit() audit: AuditContext
  ) {
    return this.medicationsService.updateVariant(
      medicationId,
      variantId,
      data,
      req.user,
      audit
    );
  }

  @Delete(':id/variants/:variantId')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Deactivate a medication pack-size variant' })
  @ApiAuthenticatedRoute()
  @ApiMissingResource('Medication or variant not found')
  @ApiStateConflict('Variant still has available stock vials')
  @ApiResponse({ status: 200, description: 'Variant deactivated successfully' })
  async deactivateVariant(
    @Param('id') medicationId: string,
    @Param('variantId') variantId: string,
    @Request() req: AuthenticatedRequest,
    @Audit() audit: AuditContext
  ) {
    return this.medicationsService.deactivateVariant(
      medicationId,
      variantId,
      req.user,
      audit
    );
  }

  @Post(':id/stock-deliveries')
  @Roles('ADMIN', 'CLINICIAN')
  @ApiOperation({
    summary: 'Record a replenishment delivery of individual stock vials',
  })
  @ApiAuthenticatedRoute()
  @ApiInvalidRequest('Invalid stock delivery payload')
  @ApiMissingResource('Medication or active variant not found')
  @ApiResponse({
    status: 201,
    description: 'Stock delivery recorded successfully',
  })
  async createStockDelivery(
    @Param('id') medicationId: string,
    @Body() data: CreateMedicationStockDeliveryDto,
    @Request() req: AuthenticatedRequest,
    @Audit() audit: AuditContext
  ) {
    return this.medicationsService.createStockDelivery(
      medicationId,
      data,
      req.user,
      audit
    );
  }

  @Put(':id/stock-vials/:vialId')
  @Roles('ADMIN', 'CLINICIAN')
  @ApiOperation({
    summary: 'Mark a stock vial available or unavailable',
  })
  @ApiAuthenticatedRoute()
  @ApiInvalidRequest('Invalid stock vial update payload')
  @ApiMissingResource('Medication or stock vial not found')
  @ApiResponse({ status: 200, description: 'Stock vial updated successfully' })
  async updateStockVial(
    @Param('id') medicationId: string,
    @Param('vialId') vialId: string,
    @Body() data: UpdateMedicationStockVialDto,
    @Request() req: AuthenticatedRequest,
    @Audit() audit: AuditContext
  ) {
    return this.medicationsService.updateStockVial(
      medicationId,
      vialId,
      data,
      req.user,
      audit
    );
  }
}
