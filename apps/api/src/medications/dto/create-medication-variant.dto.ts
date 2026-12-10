import { ApiProperty } from '@nestjs/swagger';
import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

export class CreateMedicationVariantDto {
  @ApiProperty({ example: '10 mL vial', maxLength: 120 })
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: 'label must not be blank' })
  @MaxLength(120)
  label!: string;

  @ApiProperty({ example: '10mL', maxLength: 64 })
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: 'packSize must not be blank' })
  @MaxLength(64)
  packSize!: string;

  @ApiProperty({ example: true, required: false })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
