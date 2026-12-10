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
  ApiStateConflict,
} from '../common/swagger/api-errors';
import { CreateProcessTemplateDto } from './dto/create-process-template.dto';
import { ProcessTemplateQueryDto } from './dto/process-template-query.dto';
import { UpdateProcessTemplateDto } from './dto/update-process-template.dto';
import { ProcessTemplatesService } from './process-templates.service';

@ApiTags('process-templates')
@Controller('process-templates')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ProcessTemplatesController {
  constructor(private readonly service: ProcessTemplatesService) {}

  @Get()
  @Roles('ADMIN', 'CLINICIAN')
  @ApiOperation({
    summary: 'Get active or archived reusable process templates',
  })
  @ApiAuthenticatedRoute()
  @ApiInvalidRequest('Invalid process template status filter')
  @ApiResponse({ status: 200, description: 'Templates retrieved successfully' })
  async findAll(@Query() query: ProcessTemplateQueryDto) {
    return this.service.findAll(query);
  }

  @Get(':id')
  @Roles('ADMIN', 'CLINICIAN')
  @ApiOperation({ summary: 'Get a process template with ordered steps' })
  @ApiAuthenticatedRoute()
  @ApiResponse({ status: 200, description: 'Template found' })
  @ApiMissingResource('Process template not found')
  async findById(@Param('id') id: string) {
    return this.service.findById(id);
  }

  @Post()
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Create a new process template version' })
  @ApiAuthenticatedRoute()
  @ApiInvalidRequest('Invalid process template or step data')
  @ApiResponse({ status: 201, description: 'Template created successfully' })
  async create(
    @Body() data: CreateProcessTemplateDto,
    @Request() req: AuthenticatedRequest,
    @Audit() audit: AuditContext
  ) {
    return this.service.create(data, req.user, audit);
  }

  @Put(':id')
  @Roles('ADMIN')
  @ApiOperation({
    summary: 'Edit a process template by creating the next active version',
  })
  @ApiAuthenticatedRoute()
  @ApiInvalidRequest('Invalid process template or step data')
  @ApiMissingResource('Process template or medication not found')
  @ApiStateConflict('Only the active process template version can be edited')
  @ApiResponse({ status: 200, description: 'New template version created' })
  async update(
    @Param('id') id: string,
    @Body() data: UpdateProcessTemplateDto,
    @Request() req: AuthenticatedRequest,
    @Audit() audit: AuditContext
  ) {
    return this.service.update(id, data, req.user, audit);
  }

  @Put(':id/archive')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Archive an active process template version' })
  @ApiAuthenticatedRoute()
  @ApiMissingResource('Process template not found')
  @ApiStateConflict('Only an active process template version can be archived')
  @ApiResponse({ status: 200, description: 'Template archived' })
  async archive(
    @Param('id') id: string,
    @Request() req: AuthenticatedRequest,
    @Audit() audit: AuditContext
  ) {
    return this.service.archive(id, req.user, audit);
  }

  @Put(':id/deactivate')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Deactivate a process template version' })
  @ApiAuthenticatedRoute()
  @ApiMissingResource('Process template not found')
  @ApiResponse({ status: 200, description: 'Template deactivated' })
  async deactivate(
    @Param('id') id: string,
    @Request() req: AuthenticatedRequest,
    @Audit() audit: AuditContext
  ) {
    return this.service.deactivate(id, req.user, audit);
  }
}
