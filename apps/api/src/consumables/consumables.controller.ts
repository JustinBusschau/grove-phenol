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
import { AdjustConsumableStockDto } from './dto/adjust-consumable-stock.dto';
import { CreateConsumableDto } from './dto/create-consumable.dto';
import { UpdateConsumableDto } from './dto/update-consumable.dto';
import { ConsumablesService } from './consumables.service';

@ApiTags('consumables')
@Controller('consumables')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ConsumablesController {
  constructor(private readonly consumablesService: ConsumablesService) {}

  @Get()
  @Roles('ADMIN', 'CLINICIAN')
  @ApiOperation({ summary: 'Get all active consumables' })
  @ApiAuthenticatedRoute()
  @ApiResponse({ status: 200, description: 'Consumables retrieved successfully' })
  async findAll() {
    return this.consumablesService.findAll();
  }

  @Get(':id')
  @Roles('ADMIN', 'CLINICIAN')
  @ApiOperation({ summary: 'Get a consumable by ID' })
  @ApiAuthenticatedRoute()
  @ApiResponse({ status: 200, description: 'Consumable found' })
  @ApiMissingResource('Consumable not found')
  async findById(@Param('id') id: string) {
    return this.consumablesService.findById(id);
  }

  @Post()
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Create a consumable' })
  @ApiAuthenticatedRoute()
  @ApiInvalidRequest('Invalid consumable payload')
  @ApiStateConflict('Consumable name already exists')
  @ApiResponse({ status: 201, description: 'Consumable created successfully' })
  async create(
    @Body() data: CreateConsumableDto,
    @Request() req: AuthenticatedRequest,
    @Audit() audit: AuditContext
  ) {
    return this.consumablesService.create(data, req.user, audit);
  }

  @Put(':id')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Update a consumable' })
  @ApiAuthenticatedRoute()
  @ApiInvalidRequest('Invalid consumable update payload')
  @ApiMissingResource('Consumable not found')
  @ApiStateConflict('Consumable name already exists')
  @ApiResponse({ status: 200, description: 'Consumable updated successfully' })
  async update(
    @Param('id') id: string,
    @Body() data: UpdateConsumableDto,
    @Request() req: AuthenticatedRequest,
    @Audit() audit: AuditContext
  ) {
    return this.consumablesService.update(id, data, req.user, audit);
  }

  @Put(':id/stock')
  @Roles('ADMIN', 'CLINICIAN')
  @ApiOperation({ summary: 'Set the stock count for a consumable' })
  @ApiAuthenticatedRoute()
  @ApiInvalidRequest('Invalid stock count')
  @ApiMissingResource('Consumable not found')
  @ApiResponse({ status: 200, description: 'Consumable stock updated successfully' })
  async adjustStock(
    @Param('id') id: string,
    @Body() data: AdjustConsumableStockDto,
    @Request() req: AuthenticatedRequest,
    @Audit() audit: AuditContext
  ) {
    return this.consumablesService.adjustStock(id, data, req.user, audit);
  }

  @Delete(':id')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Deactivate a consumable (soft delete)' })
  @ApiAuthenticatedRoute()
  @ApiMissingResource('Consumable not found')
  @ApiResponse({ status: 200, description: 'Consumable deactivated successfully' })
  async deactivate(
    @Param('id') id: string,
    @Request() req: AuthenticatedRequest,
    @Audit() audit: AuditContext
  ) {
    return this.consumablesService.deactivate(id, req.user, audit);
  }
}
