import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateProcessTemplateDto } from './update-process-template.dto';

describe('Process template DTOs', () => {
  it('accepts an update payload with cleared optional links', async () => {
    const dto = plainToInstance(UpdateProcessTemplateDto, {
      name: 'SCIg infusion',
      description: null,
      medicationId: null,
      steps: [
        { title: 'Confirm patient', order: 1 },
        {
          title: 'Prepare infusion',
          description: 'Gather equipment',
          order: 2,
        },
      ],
    });

    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it('rejects blank names and empty steps', async () => {
    const errors = await validate(
      plainToInstance(UpdateProcessTemplateDto, {
        name: '   ',
        steps: [],
      })
    );

    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['name', 'steps'])
    );
  });

  it('rejects invalid step fields', async () => {
    const errors = await validate(
      plainToInstance(UpdateProcessTemplateDto, {
        name: 'SCIg infusion',
        steps: [{ title: '', order: 0 }],
      })
    );

    expect(errors.map((error) => error.property)).toContain('steps');
  });
});
