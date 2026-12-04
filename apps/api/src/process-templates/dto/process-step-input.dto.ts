import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { ProcessStepFieldInputDto } from './process-step-field-input.dto';

export class ProcessStepInputDto {
  @ApiProperty({ example: 'Confirm patient reference', maxLength: 120 })
  @IsString()
  @MinLength(2)
  @Matches(/\S/, { message: 'title must not be blank' })
  @MaxLength(120)
  title!: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiProperty({ example: 1, minimum: 1 })
  @IsInt()
  @Min(1)
  order!: number;

  @ApiPropertyOptional({
    type: [ProcessStepFieldInputDto],
    description:
      'Optional labelled text values a clinician can record at this step; all values remain optional at run time',
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ProcessStepFieldInputDto)
  fields?: ProcessStepFieldInputDto[];
}
