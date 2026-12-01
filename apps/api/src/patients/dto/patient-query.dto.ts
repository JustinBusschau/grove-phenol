import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export class PatientQueryDto {
  @ApiPropertyOptional({
    description: 'Case-insensitive search by display label or opaque reference',
    maxLength: 64,
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  query?: string;

  @ApiPropertyOptional({
    enum: ['ACTIVE', 'ARCHIVED'],
    default: 'ACTIVE',
    description:
      'Patient status filter; archived patients stay individually retrievable',
  })
  @IsOptional()
  @IsIn(['ACTIVE', 'ARCHIVED'])
  status?: 'ACTIVE' | 'ARCHIVED';
}
