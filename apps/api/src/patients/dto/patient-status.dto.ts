import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

export class PatientStatusDto {
  @ApiProperty({ enum: ['ACTIVE', 'ARCHIVED'] })
  @IsIn(['ACTIVE', 'ARCHIVED'])
  status!: 'ACTIVE' | 'ARCHIVED';
}
