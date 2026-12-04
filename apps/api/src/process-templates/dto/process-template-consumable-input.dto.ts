import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsNotEmpty, IsString, Matches, MaxLength, Min } from 'class-validator';

export class ProcessTemplateConsumableInputDto {
  @ApiProperty({ example: 'consumable-1', maxLength: 64 })
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: 'consumableId must not be blank' })
  @MaxLength(64)
  consumableId!: string;

  @ApiProperty({ example: 1, minimum: 1 })
  @IsInt()
  @Min(1)
  quantity!: number;

  @ApiProperty({ example: 1, minimum: 1 })
  @IsInt()
  @Min(1)
  order!: number;
}
