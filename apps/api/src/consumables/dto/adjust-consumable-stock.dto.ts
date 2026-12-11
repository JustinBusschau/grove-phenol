import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';

export class AdjustConsumableStockDto {
  @ApiProperty({
    example: 10,
    minimum: 0,
    description: 'The new stock count for this consumable',
  })
  @IsInt()
  @Min(0)
  stockCount!: number;

  @ApiPropertyOptional({
    example: true,
    description:
      'For continuous supplies, whether one unit is currently open/in use',
  })
  @IsOptional()
  @IsBoolean()
  isInUse?: boolean;

  @ApiProperty({
    example: 'Physical count in the stock cupboard',
    maxLength: 500,
    description:
      'Why the stock count is being corrected. Do not include patient details.',
  })
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: 'reason must not be blank' })
  @MaxLength(500)
  reason!: string;
}
