import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * A checklist run is one use of a reusable process template for one patient.
 * patientId and templateId are opaque IDs selected from the patient and
 * process-template searches; identifying details are not accepted here.
 */
export class CreateChecklistDto {
  @ApiProperty({
    example: 'pat-123',
    description: 'ID of an existing active patient',
  })
  @IsString()
  @MaxLength(64)
  patientId!: string;

  @ApiProperty({
    example: 'template-123',
    description: 'ID of an existing active process template',
  })
  @IsString()
  @MaxLength(64)
  templateId!: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}
