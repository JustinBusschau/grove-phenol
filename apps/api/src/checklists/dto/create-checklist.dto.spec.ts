import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateChecklistDto } from './create-checklist.dto';

describe('CreateChecklistDto', () => {
  it('accepts patient and template IDs with optional notes', async () => {
    const dto = plainToInstance(CreateChecklistDto, {
      patientId: 'patient-1',
      templateId: 'template-1',
      notes: 'Prepared for morning round',
    });

    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it.each(['patientId', 'templateId'])(
    'requires %s so runs always reference both records',
    async (field) => {
      const dto = plainToInstance(CreateChecklistDto, {
        patientId: 'patient-1',
        templateId: 'template-1',
      });
      delete (dto as unknown as Record<string, unknown>)[field];

      const errors = await validate(dto);
      expect(errors.map((error) => error.property)).toContain(field);
    }
  );

  it('rejects notes that are too long for the audit record', async () => {
    const dto = plainToInstance(CreateChecklistDto, {
      patientId: 'patient-1',
      templateId: 'template-1',
      notes: 'x'.repeat(1001),
    });

    const errors = await validate(dto);
    expect(errors.map((error) => error.property)).toEqual(['notes']);
  });
});
