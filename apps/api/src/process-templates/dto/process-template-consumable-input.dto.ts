import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';

export class ProcessTemplateConsumableInputDto {
  @ApiProperty({ example: 'consumable-1', maxLength: 64 })
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: 'consumableId must not be blank' })
  @MaxLength(64)
  consumableId!: string;

  @ApiProperty({ example: 1, minimum: 1 })
  @IsInt()
  @Min(1)
  quantity!: number;

  @ApiProperty({ example: 1, minimum: 1 })
  @IsInt()
  @Min(1)
  order!: number;

  @ApiPropertyOptional({
    example: 5,
    minimum: 1,
    description:
      'Order of the template step that expects this consumable. Omit only for legacy template-level consumables.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  stepOrder?: number;
}
