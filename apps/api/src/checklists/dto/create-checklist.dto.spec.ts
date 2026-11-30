import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateChecklistDto } from './create-checklist.dto';

describe('CreateChecklistDto', () => {
  it('accepts an opaque non-identifying patient reference', async () => {
    const dto = plainToInstance(CreateChecklistDto, {
      patientId: 'PT-ABC123',
      notes: 'Prepared for morning round',
    });

    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it('rejects patient names and other identifying text', async () => {
    const dto = plainToInstance(CreateChecklistDto, {
      patientId: 'Jane Doe 1980-01-01',
    });

    const errors = await validate(dto);
    expect(errors.map((error) => error.property)).toContain('patientId');
  });

  it('rejects a missing patient reference', async () => {
    const dto = plainToInstance(CreateChecklistDto, {});

    const errors = await validate(dto);
    expect(errors.map((error) => error.property)).toContain('patientId');
  });
});
