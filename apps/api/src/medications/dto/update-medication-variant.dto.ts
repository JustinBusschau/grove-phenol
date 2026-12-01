import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';

export class UpdateMedicationVariantDto {
  @ApiPropertyOptional({ example: '5 mL vial', maxLength: 120 })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: 'label must not be blank' })
  @MaxLength(120)
  label?: string;

  @ApiPropertyOptional({ example: '5mL', maxLength: 64 })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: 'packSize must not be blank' })
  @MaxLength(64)
  packSize?: string;

  @ApiPropertyOptional({ example: 'LOT-12345', maxLength: 120 })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: 'lotNumber must not be blank' })
  @MaxLength(120)
  lotNumber?: string;

  @ApiPropertyOptional({ example: '2027-06-30', maxLength: 32 })
  @ApiPropertyOptional()
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: 'expiry must not be blank' })
  @MaxLength(32)
  expiry?: string;

  @ApiPropertyOptional({ example: 5, minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  stockCount?: number;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
