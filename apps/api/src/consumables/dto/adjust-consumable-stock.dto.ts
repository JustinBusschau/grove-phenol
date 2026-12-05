import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsOptional, Min } from 'class-validator';

export class AdjustConsumableStockDto {
  @ApiProperty({
    example: 10,
    minimum: 0,
    description: 'The new stock count for this consumable',
  })
  @IsInt()
  @Min(0)
  stockCount!: number;

  @ApiPropertyOptional({
    example: true,
    description:
      'For continuous supplies, whether one unit is currently open/in use',
  })
  @IsOptional()
  @IsBoolean()
  isInUse?: boolean;
}
