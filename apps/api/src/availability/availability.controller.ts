import { Controller, Get, Post } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AvailabilityResponse, AvailabilityService } from './availability.service';

@ApiTags('availability')
@Controller('availability')
export class AvailabilityController {
  constructor(private readonly availability: AvailabilityService) {}

  @Post('wake')
  @ApiOperation({
    summary: 'Wake the API and database, then start a shared work window',
  })
  @ApiResponse({ status: 200, description: 'The work window is active' })
  @ApiResponse({ status: 503, description: 'The database could not be warmed' })
  wake(): Promise<AvailabilityResponse> {
    return this.availability.wake();
  }

  @Post('keepalive')
  @ApiOperation({ summary: 'Keep an active work window warm' })
  @ApiResponse({ status: 200, description: 'Current work window status' })
  @ApiResponse({ status: 503, description: 'The database could not be warmed' })
  keepalive(): Promise<AvailabilityResponse> {
    return this.availability.keepalive();
  }

  @Get('status')
  @ApiOperation({ summary: 'Read the current shared work window' })
  @ApiResponse({ status: 200, description: 'Current work window status' })
  status(): AvailabilityResponse {
    return this.availability.getStatus();
  }
}
