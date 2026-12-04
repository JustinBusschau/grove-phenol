import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class ExtraConsumableQuantityDto {
  @ApiProperty({
    example: 'consumable-1',
    description: 'ID of a consumable on this checklist run',
    maxLength: 64,
  })
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: 'consumableId must not be blank' })
  @MaxLength(64)
  consumableId!: string;

  @ApiProperty({ example: 1, minimum: 0 })
  @IsInt()
  @Min(0)
  quantity!: number;
}

export class RecordExtraConsumablesDto {
  @ApiProperty({
    example: true,
    description: 'Whether any additional consumables were used',
  })
  @IsBoolean()
  usedExtras!: boolean;

  @ApiPropertyOptional({
    type: [ExtraConsumableQuantityDto],
    description: 'Additional quantities used, keyed by consumable ID on the run',
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ExtraConsumableQuantityDto)
  extraQuantities?: ExtraConsumableQuantityDto[];

  @ApiPropertyOptional({
    example: 'Dropped needle while preparing syringe',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
