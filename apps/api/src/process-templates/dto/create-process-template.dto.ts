import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { ProcessStepInputDto } from './process-step-input.dto';
import { ProcessTemplateConsumableInputDto } from './process-template-consumable-input.dto';

export class CreateProcessTemplateDto {
  @ApiProperty({
    example: 'SCIg infusion',
    description: 'Process name; reusing a name creates the next version',
  })
  @IsString()
  @MinLength(2)
  @Matches(/\S/, { message: 'name must not be blank' })
  @MaxLength(80)
  name!: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({ example: 'med-123', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  medicationId?: string;

  @ApiProperty({ type: [ProcessStepInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ProcessStepInputDto)
  steps!: ProcessStepInputDto[];

  @ApiPropertyOptional({
    type: [ProcessTemplateConsumableInputDto],
    description:
      'Consumables required for this process, in the order the clinician should access them',
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ProcessTemplateConsumableInputDto)
  consumables?: ProcessTemplateConsumableInputDto[];
}
