import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class AdministerVialSelectionDto {
  @ApiProperty({
    example: 'vial-1',
    description: 'ID of the exact available stock vial to administer',
  })
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: 'vialId must not be blank' })
  @MaxLength(64)
  vialId!: string;
}

export class AdministerChecklistDto {
  @ApiProperty({
    type: [AdministerVialSelectionDto],
    description: 'One selection per physical vial being administered',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => AdministerVialSelectionDto)
  selections!: AdministerVialSelectionDto[];
}
