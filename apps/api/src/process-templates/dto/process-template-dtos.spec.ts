import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateProcessTemplateDto } from './create-process-template.dto';
import { ProcessTemplateQueryDto } from './process-template-query.dto';
import { UpdateProcessTemplateDto } from './update-process-template.dto';

describe('Process template DTOs', () => {
  it('accepts only active or archived status filters', async () => {
    await expect(
      validate(plainToInstance(ProcessTemplateQueryDto, {}))
    ).resolves.toHaveLength(0);
    await expect(
      validate(plainToInstance(ProcessTemplateQueryDto, { status: 'ARCHIVED' }))
    ).resolves.toHaveLength(0);

    const errors = await validate(
      plainToInstance(ProcessTemplateQueryDto, { status: 'DELETED' })
    );
    expect(errors.map((error) => error.property)).toContain('status');
  });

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

  it('accepts recordable fields on a step', async () => {
    const errors = await validate(
      plainToInstance(UpdateProcessTemplateDto, {
        name: 'Observation process',
        steps: [
          {
            title: 'Record baseline observations',
            order: 1,
            fields: [
              { label: 'Temperature', order: 1 },
              { label: 'Blood pressure', order: 2 },
            ],
          },
        ],
      })
    );

    expect(errors).toHaveLength(0);
  });

  it('rejects blank recordable field labels and invalid orders', async () => {
    const errors = await validate(
      plainToInstance(UpdateProcessTemplateDto, {
        name: 'Observation process',
        steps: [
          {
            title: 'Record baseline observations',
            order: 1,
            fields: [{ label: '  ', order: 0 }],
          },
        ],
      })
    );

    expect(errors.map((error) => error.property)).toContain('steps');
  });

  it('accepts a create payload with a medication link and ordered consumables', async () => {
    const dto = plainToInstance(CreateProcessTemplateDto, {
      name: 'Consumable process',
      description: 'Gather supplies before infusion',
      medicationId: 'med-1',
      steps: [{ title: 'Prepare consumables', order: 1 }],
      consumables: [
        {
          consumableId: 'consumable-1',
          quantity: 2,
          order: 1,
          stepOrder: 1,
        },
      ],
    });

    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it('accepts ordered consumables on an update payload', async () => {
    const dto = plainToInstance(UpdateProcessTemplateDto, {
      name: 'Consumable process',
      steps: [{ title: 'Prepare consumables', order: 1 }],
      consumables: [
        {
          consumableId: 'consumable-1',
          quantity: 1,
          order: 1,
          stepOrder: 1,
        },
      ],
    });

    await expect(validate(dto)).resolves.toHaveLength(0);
  });
});
