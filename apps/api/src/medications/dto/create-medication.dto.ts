import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

export class CreateMedicationDto {
  @ApiProperty({ example: 'Immunoglobulin', maxLength: 120 })
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: 'name must not be blank' })
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @ApiProperty({ example: '10g', maxLength: 120 })
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: 'concentration must not be blank' })
  @MaxLength(120)
  concentration!: string;

  @ApiProperty({ example: 'vial', maxLength: 32 })
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: 'unit must not be blank' })
  @MaxLength(32)
  unit!: string;
}
