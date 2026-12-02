import { ApiProperty } from '@nestjs/swagger';
import {
  IsInt,
  IsNotEmpty,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateMedicationStockVialDto {
  @ApiProperty({ example: 'variant-1' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  variantId!: string;

  @ApiProperty({ example: 'PH-123Q', maxLength: 120 })
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: 'lotNumber must not be blank' })
  @MaxLength(120)
  lotNumber!: string;

  @ApiProperty({
    example: '04/2027',
    maxLength: 32,
    description: 'Use MM/YYYY, YYYY-MM or YYYY-MM-DD',
  })
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: 'expiry must not be blank' })
  @MaxLength(32)
  expiry!: string;

  @ApiProperty({ example: 12, minimum: 1, maximum: 1000 })
  @IsInt()
  @Min(1)
  @Max(1000)
  quantity!: number;
}
