import {
  Controller,
  Get,
  Post,
  Put,
  Param,
  Body,
  UseGuards,
  Request,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { ChecklistsService } from './checklists.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { AuthenticatedRequest } from '../auth/types';
import { Audit, AuditContext } from '../common/audit/audit-context';
import {
  ApiAuthenticatedRoute,
  ApiInvalidRequest,
  ApiMissingResource,
  ApiStateConflict,
} from '../common/swagger/api-errors';
import { CreateChecklistDto } from './dto/create-checklist.dto';
import { CompleteChecklistStepDto } from './dto/complete-checklist-step.dto';
import { AdministerChecklistDto } from './dto/administer-checklist.dto';
import { CancelChecklistDto } from './dto/cancel-checklist.dto';
import { RecordExtraConsumablesDto } from './dto/record-extra-consumables.dto';

@ApiTags('checklists')
@Controller('checklists')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ChecklistsController {
  constructor(private readonly checklistsService: ChecklistsService) {}

  @Get()
  @Roles('ADMIN', 'CLINICIAN')
  @ApiOperation({ summary: 'Get all patient-linked checklist runs' })
  @ApiAuthenticatedRoute()
  @ApiResponse({
    status: 200,
    description: 'Checklist runs retrieved successfully',
  })
  async findAll() {
    return this.checklistsService.findAll();
  }

  @Get(':id')
  @Roles('ADMIN', 'CLINICIAN')
  @ApiOperation({ summary: 'Get checklist run by ID with full details' })
  @ApiAuthenticatedRoute()
  @ApiResponse({ status: 200, description: 'Checklist run found' })
  @ApiMissingResource('Checklist run not found')
  async findById(@Param('id') id: string) {
    return this.checklistsService.findById(id);
  }

  @Post()
  @Roles('ADMIN', 'CLINICIAN')
  @ApiOperation({
    summary: 'Create a checklist run from a patient and process template',
  })
  @ApiAuthenticatedRoute()
  @ApiInvalidRequest('Invalid patient, process template or notes')
  @ApiResponse({
    status: 201,
    description: 'Checklist run created successfully',
  })
  async create(
    @Body() data: CreateChecklistDto,
    @Request() req: AuthenticatedRequest,
    @Audit() audit: AuditContext
  ) {
    return this.checklistsService.create(data, req.user, audit);
  }

  @Put(':id/start')
  @Roles('ADMIN', 'CLINICIAN')
  @ApiOperation({ summary: 'Start a checklist run' })
  @ApiAuthenticatedRoute()
  @ApiMissingResource('Checklist run not found')
  @ApiStateConflict('Checklist run cannot be started from its current state')
  @ApiResponse({
    status: 200,
    description: 'Checklist run started successfully',
  })
  async startChecklist(
    @Param('id') id: string,
    @Request() req: AuthenticatedRequest,
    @Audit() audit: AuditContext
  ) {
    return this.checklistsService.startChecklist(id, req.user, audit);
  }

  @Put(':id/steps/:stepId/complete')
  @Roles('ADMIN', 'CLINICIAN')
  @ApiOperation({ summary: 'Complete a checklist run step' })
  @ApiAuthenticatedRoute()
  @ApiInvalidRequest('Invalid step notes')
  @ApiMissingResource('Checklist run or step not found')
  @ApiStateConflict('Step is already complete or checklist run is not active')
  @ApiResponse({ status: 200, description: 'Step completed successfully' })
  async completeStep(
    @Param('id') checklistId: string,
    @Param('stepId') stepId: string,
    @Body() data: CompleteChecklistStepDto,
    @Request() req: AuthenticatedRequest,
    @Audit() audit: AuditContext
  ) {
    return this.checklistsService.completeStep(
      checklistId,
      stepId,
      req.user,
      audit,
      data.notes,
      data.fieldValues
    );
  }

  @Put(':id/consumables/extra')
  @Roles('ADMIN', 'CLINICIAN')
  @ApiOperation({
    summary: 'Record whether extra consumables were used during a run',
  })
  @ApiAuthenticatedRoute()
  @ApiInvalidRequest('Invalid extra consumables payload')
  @ApiMissingResource('Checklist run not found')
  @ApiStateConflict('Run not active')
  @ApiResponse({
    status: 200,
    description: 'Extra consumables recorded and stock updated',
  })
  async recordExtraConsumables(
    @Param('id') id: string,
    @Body() data: RecordExtraConsumablesDto,
    @Request() req: AuthenticatedRequest,
    @Audit() audit: AuditContext
  ) {
    return this.checklistsService.recordExtraConsumables(
      id,
      data,
      req.user,
      audit
    );
  }

  @Put(':id/complete')
  @Roles('ADMIN', 'CLINICIAN')
  @ApiOperation({ summary: 'Complete an entire checklist run' })
  @ApiAuthenticatedRoute()
  @ApiMissingResource('Checklist run not found')
  @ApiStateConflict('Checklist run cannot be completed from its current state')
  @ApiResponse({
    status: 200,
    description: 'Checklist run completed successfully',
  })
  @ApiResponse({
    status: 400,
    description: 'Cannot complete checklist run with incomplete steps',
  })
  async completeChecklist(
    @Param('id') id: string,
    @Request() req: AuthenticatedRequest,
    @Audit() audit: AuditContext
  ) {
    return this.checklistsService.completeChecklist(id, req.user, audit);
  }

  @Put(':id/cancel')
  @Roles('ADMIN', 'CLINICIAN')
  @ApiOperation({ summary: 'Cancel a checklist run' })
  @ApiAuthenticatedRoute()
  @ApiInvalidRequest('Invalid cancellation reason')
  @ApiMissingResource('Checklist run not found')
  @ApiStateConflict('Checklist run cannot be cancelled from its current state')
  @ApiResponse({
    status: 200,
    description: 'Checklist run cancelled successfully',
  })
  async cancelChecklist(
    @Param('id') id: string,
    @Body() data: CancelChecklistDto,
    @Request() req: AuthenticatedRequest,
    @Audit() audit: AuditContext
  ) {
    return this.checklistsService.cancelChecklist(
      id,
      req.user,
      audit,
      data.reason
    );
  }

  @Post(':id/administer')
  @Roles('ADMIN', 'CLINICIAN')
  @ApiOperation({
    summary: 'Record the exact stock vials administered for a run',
  })
  @ApiAuthenticatedRoute()
  @ApiInvalidRequest('Invalid stock vial selection payload')
  @ApiMissingResource('Checklist run or stock vial not found')
  @ApiStateConflict('Run not active or duplicate vial selection')
  @ApiResponse({
    status: 201,
    description: 'Medication administration recorded successfully',
  })
  async administerChecklist(
    @Param('id') id: string,
    @Body() data: AdministerChecklistDto,
    @Request() req: AuthenticatedRequest,
    @Audit() audit: AuditContext
  ) {
    return this.checklistsService.administerChecklist(
      id,
      data,
      req.user,
      audit
    );
  }
}
