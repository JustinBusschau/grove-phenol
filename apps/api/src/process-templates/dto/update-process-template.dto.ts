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

export class UpdateProcessTemplateDto {
  @ApiProperty({
    example: 'SCIg infusion',
    description:
      'Process name. Saving an edit creates the next version of this name and deactivates prior active versions.',
  })
  @IsString()
  @MinLength(2)
  @Matches(/\S/, { message: 'name must not be blank' })
  @MaxLength(80)
  name!: string;

  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional({
    example: 'med-123',
    maxLength: 64,
    nullable: true,
    description: 'Omit or send null to leave the new version unlinked.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  medicationId?: string | null;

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
