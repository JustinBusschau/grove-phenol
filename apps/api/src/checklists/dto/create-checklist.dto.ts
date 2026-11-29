import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';

/**
 * patientId is an opaque internal reference. It must never contain names,
 * dates of birth, NHS numbers or other personally identifying information.
 */
export class CreateChecklistDto {
  @IsString()
  @Matches(/^PT-[A-Z0-9-]{6,32}$/, {
    message: 'patientId must be a non-identifying reference such as PT-ABC123',
  })
  patientId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  medicationId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}
