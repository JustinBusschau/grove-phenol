import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateMedicationDto } from './create-medication.dto';
import { CreateMedicationStockDeliveryDto } from './create-medication-stock-delivery.dto';
import { CreateMedicationVariantDto } from './create-medication-variant.dto';
import { UpdateMedicationDto } from './update-medication.dto';
import { UpdateMedicationStockVialDto } from './update-medication-stock-vial.dto';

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

  it('accepts a pack-size variant definition and rejects blank definitions', async () => {
    await expect(
      validate(
        plainToInstance(CreateMedicationVariantDto, {
          label: '10 mL vial',
          packSize: '10mL',
        })
      )
    ).resolves.toHaveLength(0);

    const errors = await validate(
      plainToInstance(CreateMedicationVariantDto, {
        label: '   ',
        packSize: '',
      })
    );
    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['label', 'packSize'])
    );
  });

  it('accepts a delivery with multiple vial lines and rejects invalid lines', async () => {
    await expect(
      validate(
        plainToInstance(CreateMedicationStockDeliveryDto, {
          receivedAt: '2026-01-15',
          supplierReference: 'DEL-1',
          vials: [
            {
              variantId: 'variant-1',
              lotNumber: 'PH-123Q',
              expiry: '04/2027',
              quantity: 12,
            },
            {
              variantId: 'variant-2',
              lotNumber: 'PH-156K',
              expiry: '06/2027',
              quantity: 2,
            },
          ],
        })
      )
    ).resolves.toHaveLength(0);

    const errors = await validate(
      plainToInstance(CreateMedicationStockDeliveryDto, {
        receivedAt: 'not-a-date',
        vials: [
          {
            variantId: 'variant-1',
            lotNumber: '',
            expiry: '',
            quantity: 0,
          },
        ],
      })
    );
    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['receivedAt', 'vials'])
    );
  });

  it('accepts only boolean vial availability updates', async () => {
    await expect(
      validate(
        plainToInstance(UpdateMedicationStockVialDto, {
          isAvailable: false,
          reason: 'Damaged during stock take',
        })
      )
    ).resolves.toHaveLength(0);

    const errors = await validate(
      plainToInstance(UpdateMedicationStockVialDto, {
        isAvailable: 'false',
        reason: 'Damaged during stock take',
      })
    );
    expect(errors.map((error) => error.property)).toContain('isAvailable');
  });

  it('requires a reason for a vial availability correction', async () => {
    const errors = await validate(
      plainToInstance(UpdateMedicationStockVialDto, { isAvailable: false })
    );
    expect(errors.map((error) => error.property)).toContain('reason');
  });

  it('accepts a vial availability correction reason', async () => {
    await expect(
      validate(
        plainToInstance(UpdateMedicationStockVialDto, {
          isAvailable: false,
          reason: 'Damaged during stock take',
        })
      )
    ).resolves.toHaveLength(0);
  });

  it('rejects blank and overlong vial availability reasons', async () => {
    const blank = await validate(
      plainToInstance(UpdateMedicationStockVialDto, {
        isAvailable: false,
        reason: '   ',
      })
    );
    expect(blank.map((error) => error.property)).toContain('reason');

    const overlong = await validate(
      plainToInstance(UpdateMedicationStockVialDto, {
        isAvailable: false,
        reason: 'x'.repeat(501),
      })
    );
    expect(overlong.map((error) => error.property)).toContain('reason');
  });
});
