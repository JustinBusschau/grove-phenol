import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Min } from 'class-validator';

export class AdjustConsumableStockDto {
  @ApiProperty({
    example: 10,
    minimum: 0,
    description: 'The new stock count for this consumable',
  })
  @IsInt()
  @Min(0)
  stockCount!: number;
}
