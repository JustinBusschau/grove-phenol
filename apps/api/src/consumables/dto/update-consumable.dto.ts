import { ApiPropertyOptional } from '@nestjs/swagger';
import { ConsumableTrackingMode } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';

export class UpdateConsumableDto {
  @ApiPropertyOptional({ example: 'Alcohol swab', maxLength: 120 })
  @IsOptional()
  @IsString()
  @Matches(/\S/, { message: 'name must not be blank' })
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({ example: 25, minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  stockCount?: number;

  @ApiPropertyOptional({ enum: ConsumableTrackingMode })
  @IsOptional()
  @IsEnum(ConsumableTrackingMode)
  trackingMode?: ConsumableTrackingMode;

  @ApiPropertyOptional({
    example: false,
    description:
      'For continuous supplies, whether one unit is currently open/in use',
  })
  @IsOptional()
  @IsBoolean()
  isInUse?: boolean;
}
