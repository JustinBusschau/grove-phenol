import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { AdministerChecklistDto } from './administer-checklist.dto';
import { CancelChecklistDto } from './cancel-checklist.dto';
import { CompleteChecklistStepDto } from './complete-checklist-step.dto';
import { RecordExtraConsumablesDto } from './record-extra-consumables.dto';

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
      selections: [{ vialId: 'vial-1' }, { vialId: 'vial-2' }],
    });
    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it('accepts optional recorded field values on a completed step', async () => {
    const dto = plainToInstance(CompleteChecklistStepDto, {
      notes: 'Observed',
      fieldValues: [
        { fieldId: 'field-1', value: '37.2 C' },
        { fieldId: 'field-2', value: '' },
      ],
    });

    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it('rejects malformed recorded field values', async () => {
    const dto = plainToInstance(CompleteChecklistStepDto, {
      fieldValues: [{ fieldId: '  ', value: 42 }],
    });

    const errors = await validate(dto);
    expect(errors.map((error) => error.property)).toContain('fieldValues');
  });

  it('rejects invalid administer selections', async () => {
    const empty = await validate(
      plainToInstance(AdministerChecklistDto, { selections: [] })
    );
    expect(empty.map((e) => e.property)).toContain('selections');

    const blankId = await validate(
      plainToInstance(AdministerChecklistDto, {
        selections: [{ vialId: '   ' }],
      })
    );
    expect(blankId.length).toBeGreaterThan(0);

    const badId = await validate(
      plainToInstance(AdministerChecklistDto, {
        selections: [{ vialId: 123 }],
      })
    );
    expect(badId.length).toBeGreaterThan(0);
  });

  it('accepts extra consumable quantities and continuous sufficiency checks', async () => {
    const dto = plainToInstance(RecordExtraConsumablesDto, {
      usedExtras: true,
      reason: 'Dropped needle while preparing syringe',
      extraQuantities: [{ consumableId: 'consumable-1', quantity: 2 }],
      continuousChecks: [
        { consumableId: 'consumable-2', enoughForAnotherTreatment: false },
      ],
    });

    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it('rejects malformed extra consumable quantities and continuous checks', async () => {
    const dto = plainToInstance(RecordExtraConsumablesDto, {
      usedExtras: true,
      extraQuantities: [{ consumableId: '  ', quantity: -1 }],
      continuousChecks: [
        { consumableId: 'consumable-2', enoughForAnotherTreatment: 'yes' },
      ],
    });

    const errors = await validate(dto);

    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['extraQuantities', 'continuousChecks'])
    );
  });
});
