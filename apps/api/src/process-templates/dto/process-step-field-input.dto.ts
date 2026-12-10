import { ApiProperty } from '@nestjs/swagger';
import {
  IsInt,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class ProcessStepFieldInputDto {
  @ApiProperty({
    example: 'Temperature',
    description: 'Label for an optional text value recorded at this step',
    maxLength: 80,
  })
  @IsString()
  @MinLength(1)
  @Matches(/\S/, { message: 'label must not be blank' })
  @MaxLength(80)
  label!: string;

  @ApiProperty({ example: 1, minimum: 1 })
  @IsInt()
  @Min(1)
  order!: number;
}
