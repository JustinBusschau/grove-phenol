import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateMedicationDto } from './create-medication.dto';
import { UpdateMedicationDto } from './update-medication.dto';

describe('Medication DTOs', () => {
  const validCreate = {
    name: 'Immunoglobulin',
    concentration: '10g',
    unit: 'vial',
  };

  it('accepts a valid create payload', async () => {
    await expect(
      validate(plainToInstance(CreateMedicationDto, validCreate))
    ).resolves.toHaveLength(0);
  });

  it('rejects missing and blank required create fields', async () => {
    const errors = await validate(
      plainToInstance(CreateMedicationDto, {
        name: '   ',
        concentration: '',
      })
    );

    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['name', 'concentration', 'unit'])
    );
  });

  it('accepts a partial update payload', async () => {
    await expect(
      validate(plainToInstance(UpdateMedicationDto, { isActive: false }))
    ).resolves.toHaveLength(0);
  });

  it('rejects invalid update types and overlong strings', async () => {
    const errors = await validate(
      plainToInstance(UpdateMedicationDto, {
        isActive: 'false',
        unit: 'x'.repeat(33),
      })
    );

    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['isActive', 'unit'])
    );
  });
});
