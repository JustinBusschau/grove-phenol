import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class AdministerVariantSelectionDto {
  @ApiProperty({ example: 'variant-1' })
  @IsString()
  @MaxLength(64)
  variantId!: string;

  @ApiProperty({
    example: 1,
    minimum: 1,
    description: 'Number of packs to administer',
  })
  @IsInt()
  @Min(1)
  quantity!: number;
}

export class AdministerChecklistDto {
  @ApiProperty({ type: [AdministerVariantSelectionDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => AdministerVariantSelectionDto)
  selections!: AdministerVariantSelectionDto[];
}
