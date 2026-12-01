import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { AdministerChecklistDto } from './administer-checklist.dto';
import { CancelChecklistDto } from './cancel-checklist.dto';
import { CompleteChecklistStepDto } from './complete-checklist-step.dto';

describe('Checklist action DTOs', () => {
  it('accepts empty step and cancellation bodies', async () => {
    await expect(
      validate(plainToInstance(CompleteChecklistStepDto, {}))
    ).resolves.toHaveLength(0);
    await expect(
      validate(plainToInstance(CancelChecklistDto, {}))
    ).resolves.toHaveLength(0);
  });

  it('accepts bounded step notes and cancellation reasons', async () => {
    await expect(
      validate(plainToInstance(CompleteChecklistStepDto, { notes: 'Observed' }))
    ).resolves.toHaveLength(0);
    await expect(
      validate(
        plainToInstance(CancelChecklistDto, { reason: 'Patient absent' })
      )
    ).resolves.toHaveLength(0);
  });

  it('rejects non-string and overlong values', async () => {
    const stepErrors = await validate(
      plainToInstance(CompleteChecklistStepDto, { notes: 'x'.repeat(1001) })
    );
    const cancelErrors = await validate(
      plainToInstance(CancelChecklistDto, { reason: 42 })
    );

    expect(stepErrors.map((error) => error.property)).toContain('notes');
    expect(cancelErrors.map((error) => error.property)).toContain('reason');
  });

  it('accepts valid administer selections', async () => {
    const dto = plainToInstance(AdministerChecklistDto, {
      selections: [{ variantId: 'variant-1', quantity: 2 }],
    });
    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it('rejects invalid administer selections', async () => {
    const empty = await validate(
      plainToInstance(AdministerChecklistDto, { selections: [] })
    );
    expect(empty.map((e) => e.property)).toContain('selections');

    const badQuantity = await validate(
      plainToInstance(AdministerChecklistDto, {
        selections: [{ variantId: 'variant-1', quantity: 0 }],
      })
    );
    expect(badQuantity.length).toBeGreaterThan(0);

    const badId = await validate(
      plainToInstance(AdministerChecklistDto, {
        selections: [{ variantId: 123, quantity: 1 }],
      })
    );
    expect(badId.length).toBeGreaterThan(0);
  });
});
