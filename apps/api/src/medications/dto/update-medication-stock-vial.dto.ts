import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class UpdateMedicationStockVialDto {
  @ApiPropertyOptional({
    example: false,
    description: 'Set false for discarded, expired or administered stock',
  })
  @IsOptional()
  @IsBoolean()
  isAvailable?: boolean;

  @ApiPropertyOptional({
    example: 'Vial damaged during stock take',
    maxLength: 500,
    description:
      'Why the vial availability is being corrected. Do not include patient details.',
  })
  @IsOptional()
  @IsString()
  @Matches(/\S/, { message: 'reason must not be blank' })
  @MaxLength(500)
  reason?: string;
}
