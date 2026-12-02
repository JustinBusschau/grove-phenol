import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';

export class ProcessTemplateQueryDto {
  @ApiPropertyOptional({
    enum: ['ACTIVE', 'ARCHIVED'],
    default: 'ACTIVE',
    description:
      'Template status filter; archived versions stay individually retrievable',
  })
  @IsOptional()
  @IsIn(['ACTIVE', 'ARCHIVED'])
  status?: 'ACTIVE' | 'ARCHIVED';
}
