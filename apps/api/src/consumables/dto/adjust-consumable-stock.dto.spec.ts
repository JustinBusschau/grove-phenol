import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { AdjustConsumableStockDto } from './adjust-consumable-stock.dto';

describe('AdjustConsumableStockDto', () => {
  it('accepts a stock count with a correction reason', async () => {
    const errors = await validate(
      plainToInstance(AdjustConsumableStockDto, {
        stockCount: 12,
        reason: 'Physical count in the stock cupboard',
        isInUse: false,
      })
    );

    expect(errors).toHaveLength(0);
  });

  it('rejects negative stock, blank reasons, and overlong reasons', async () => {
    const errors = await validate(
      plainToInstance(AdjustConsumableStockDto, {
        stockCount: -1,
        reason: '   ',
      })
    );
    expect(errors.map((error) => error.property)).toContain('stockCount');
    expect(errors.map((error) => error.property)).toContain('reason');

    const overlong = await validate(
      plainToInstance(AdjustConsumableStockDto, {
        stockCount: 1,
        reason: 'x'.repeat(501),
      })
    );
    expect(overlong.map((error) => error.property)).toContain('reason');
  });

  it('requires a correction reason', async () => {
    const errors = await validate(
      plainToInstance(AdjustConsumableStockDto, { stockCount: 1 })
    );
    expect(errors.map((error) => error.property)).toContain('reason');
  });
});
