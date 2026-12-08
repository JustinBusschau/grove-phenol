import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { ApiAuthenticatedRoute } from '../common/swagger/api-errors';
import { InventoryService } from './inventory.service';

@ApiTags('inventory')
@Controller('inventory')
@UseGuards(JwtAuthGuard, RolesGuard)
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get()
  @Roles('ADMIN', 'CLINICIAN')
  @ApiOperation({
    summary: 'Get active consumables and medication stock for the cupboard',
  })
  @ApiAuthenticatedRoute()
  @ApiResponse({ status: 200, description: 'Inventory retrieved successfully' })
  async getInventory() {
    return this.inventoryService.getInventory();
  }
}
