import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class ChecklistStepFieldValueDto {
  @ApiProperty({
    example: 'field-1',
    description:
      'ID of a labelled field copied onto this run step from the template',
  })
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: 'fieldId must not be blank' })
  @MaxLength(64)
  fieldId!: string;

  @ApiProperty({ example: '37.2 C', maxLength: 500 })
  @IsString()
  @MaxLength(500)
  value!: string;
}

export class CompleteChecklistStepDto {
  @ApiPropertyOptional({
    description: 'Observation recorded against the completed step',
    maxLength: 1000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @ApiPropertyOptional({
    type: [ChecklistStepFieldValueDto],
    description:
      'Values for the optional labelled fields on this step; omit or leave blank for not recorded',
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ChecklistStepFieldValueDto)
  fieldValues?: ChecklistStepFieldValueDto[];
}
