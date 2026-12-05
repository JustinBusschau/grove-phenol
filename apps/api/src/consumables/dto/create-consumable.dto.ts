import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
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

export class CreateConsumableDto {
  @ApiProperty({ example: 'Alcohol swab', maxLength: 120 })
  @IsString()
  @Matches(/\S/, { message: 'name must not be blank' })
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiProperty({ example: 25, minimum: 0 })
  @IsInt()
  @Min(0)
  stockCount!: number;

  @ApiPropertyOptional({ enum: ConsumableTrackingMode, default: 'DISCRETE' })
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
