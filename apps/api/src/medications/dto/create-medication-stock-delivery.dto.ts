import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { CreateMedicationStockVialDto } from './create-medication-stock-vial.dto';

export class CreateMedicationStockDeliveryDto {
  @ApiProperty({
    example: '2026-01-15',
    description: 'Date stock was received',
  })
  @IsDateString()
  receivedAt!: string;

  @ApiPropertyOptional({ example: 'DEL-8891', maxLength: 120 })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: 'supplierReference must not be blank' })
  @MaxLength(120)
  supplierReference?: string;

  @ApiProperty({
    type: [CreateMedicationStockVialDto],
    description: 'One line per pack size/lot/expiry in this delivery',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateMedicationStockVialDto)
  vials!: CreateMedicationStockVialDto[];
}
