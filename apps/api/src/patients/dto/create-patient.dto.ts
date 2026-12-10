import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';

/**
 * The only patient-identifying values accepted in MVP are a preferred name and
 * a surname initial. They are used solely to derive displayLabel so clinicians
 * can find a patient without memorising the opaque reference.
 */
export class CreatePatientDto {
  @ApiProperty({
    example: 'Justin',
    description: 'Preferred name; no other patient details',
    pattern: "^[A-Za-z][A-Za-z'-]{1,29}$",
  })
  @IsString()
  @Matches(/^[A-Za-z][A-Za-z'-]{1,29}$/, {
    message:
      'preferredName must be 2-30 letters and may contain hyphens or apostrophes',
  })
  preferredName!: string;

  @ApiProperty({
    example: 'B',
    description: 'Surname initial',
    pattern: '^[A-Z]$',
  })
  @IsString()
  @Matches(/^[A-Z]$/, {
    message: 'surnameInitial must be one uppercase letter',
  })
  surnameInitial!: string;
}

export function buildDisplayLabel(
  preferredName: string,
  surnameInitial: string
) {
  return `${preferredName}${surnameInitial}`;
}
