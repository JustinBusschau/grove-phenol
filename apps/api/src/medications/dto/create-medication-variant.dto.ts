import { ApiProperty } from '@nestjs/swagger';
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

export class CreateMedicationVariantDto {
  @ApiProperty({ example: '5 mL vial', maxLength: 120 })
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: 'label must not be blank' })
  @MaxLength(120)
  label!: string;

  @ApiProperty({ example: '5mL', maxLength: 64 })
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: 'packSize must not be blank' })
  @MaxLength(64)
  packSize!: string;

  @ApiProperty({ example: 'LOT-12345', maxLength: 120 })
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: 'lotNumber must not be blank' })
  @MaxLength(120)
  lotNumber!: string;

  @ApiProperty({ example: '2027-06-30', maxLength: 32 })
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: 'expiry must not be blank' })
  @MaxLength(32)
  expiry!: string;

  @ApiProperty({ example: 5, minimum: 0 })
  @IsInt()
  @Min(0)
  stockCount!: number;

  @ApiProperty({ example: true, required: false })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
