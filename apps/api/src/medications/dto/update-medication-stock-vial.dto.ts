import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';

export class UpdateMedicationStockVialDto {
  @ApiPropertyOptional({
    example: false,
    description: 'Set false for discarded, expired or administered stock',
  })
  @IsOptional()
  @IsBoolean()
  isAvailable?: boolean;
}
