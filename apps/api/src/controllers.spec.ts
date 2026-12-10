import { ChecklistsController } from './checklists/checklists.controller';
import { ChecklistsService } from './checklists/checklists.service';
import { ConsumablesController } from './consumables/consumables.controller';
import { ConsumablesService } from './consumables/consumables.service';
import { MedicationsController } from './medications/medications.controller';
import { MedicationsService } from './medications/medications.service';
import { PatientsController } from './patients/patients.controller';
import { PatientsService } from './patients/patients.service';
import { ProcessTemplatesController } from './process-templates/process-templates.controller';
import { ProcessTemplatesService } from './process-templates/process-templates.service';
import { UsersController } from './users/users.controller';
import { UsersService } from './users/users.service';

const actor = {
  id: 'clinician-1',
  email: 'clinician@phenol.local',
  role: 'CLINICIAN',
};
const request = { user: actor };
const audit = {
  ipAddress: '198.51.100.20',
  userAgent: 'Phenol web/1.0',
};

describe('ChecklistsController', () => {
  let service: jest.Mocked<ChecklistsService>;
  let controller: ChecklistsController;

  beforeEach(() => {
    service = {
      findAll: jest.fn(),
      findById: jest.fn(),
      create: jest.fn(),
      startChecklist: jest.fn(),
      completeStep: jest.fn(),
      completeChecklist: jest.fn(),
      cancelChecklist: jest.fn(),
      recordExtraConsumables: jest.fn(),
      administerChecklist: jest.fn(),
    } as unknown as jest.Mocked<ChecklistsService>;
    controller = new ChecklistsController(service);
  });

  it('delegates reads', async () => {
    await controller.findAll();
    await controller.findById('checklist-1');

    expect(service.findAll).toHaveBeenCalled();
    expect(service.findById).toHaveBeenCalledWith('checklist-1');
  });

  it('uses the authenticated clinician when creating a checklist', async () => {
    const data = {
      patientId: 'patient-1',
      templateId: 'template-1',
      notes: 'note',
    };

    await controller.create(data, request as never, audit);

    expect(service.create).toHaveBeenCalledWith(data, actor, audit);
  });

  it('delegates state transitions with the authenticated clinician', async () => {
    await controller.startChecklist('checklist-1', request as never, audit);
    await controller.completeStep(
      'checklist-1',
      'step-1',
      { notes: 'done', fieldValues: [{ fieldId: 'field-1', value: '37.2 C' }] },
      request as never,
      audit
    );
    await controller.completeChecklist('checklist-1', request as never, audit);
    await controller.cancelChecklist(
      'checklist-1',
      { reason: 'patient absent' },
      request as never,
      audit
    );
    const extraConsumables = {
      usedExtras: true,
      extraQuantities: [{ consumableId: 'consumable-1', quantity: 1 }],
      reason: 'Dropped needle',
    };
    await controller.recordExtraConsumables(
      'checklist-1',
      extraConsumables,
      request as never,
      audit
    );
    const selections = { selections: [{ vialId: 'vial-1' }] };
    await controller.administerChecklist(
      'checklist-1',
      selections,
      request as never,
      audit
    );

    expect(service.startChecklist).toHaveBeenCalledWith(
      'checklist-1',
      actor,
      audit
    );
    expect(service.completeStep).toHaveBeenCalledWith(
      'checklist-1',
      'step-1',
      actor,
      audit,
      'done',
      [{ fieldId: 'field-1', value: '37.2 C' }]
    );
    expect(service.completeChecklist).toHaveBeenCalledWith(
      'checklist-1',
      actor,
      audit
    );
    expect(service.cancelChecklist).toHaveBeenCalledWith(
      'checklist-1',
      actor,
      audit,
      'patient absent'
    );
    expect(service.recordExtraConsumables).toHaveBeenCalledWith(
      'checklist-1',
      extraConsumables,
      actor,
      audit
    );
    expect(service.administerChecklist).toHaveBeenCalledWith(
      'checklist-1',
      selections,
      actor,
      audit
    );
  });
});

describe('MedicationsController', () => {
  let service: jest.Mocked<MedicationsService>;
  let controller: MedicationsController;

  beforeEach(() => {
    service = {
      findAll: jest.fn(),
      findById: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      deactivate: jest.fn(),
      createVariant: jest.fn(),
      updateVariant: jest.fn(),
      deactivateVariant: jest.fn(),
      createStockDelivery: jest.fn(),
      updateStockVial: jest.fn(),
    } as unknown as jest.Mocked<MedicationsService>;
    controller = new MedicationsController(service);
  });

  it('delegates every medication operation', async () => {
    const createData = {
      name: 'Immunoglobulin',
      concentration: '10g',
      unit: 'vial',
    };
    const updateData = { isActive: false };
    const variantData = { label: '10g vial', packSize: 1 };
    const variantUpdateData = { label: '10g vial (updated)' };
    const deliveryData = {
      variantId: 'variant-1',
      lotNumber: 'LOT-1',
      expiryDate: '2027-01-01',
      quantity: 1,
    };
    const vialData = { isAvailable: false };

    await controller.findAll();
    await controller.findById('med-1');
    await controller.create(createData, request as never, audit);
    await controller.update('med-1', updateData, request as never, audit);
    await controller.deactivate('med-1', request as never, audit);
    await controller.createVariant(
      'med-1',
      variantData as never,
      request as never,
      audit
    );
    await controller.updateVariant(
      'med-1',
      'variant-1',
      variantUpdateData as never,
      request as never,
      audit
    );
    await controller.deactivateVariant(
      'med-1',
      'variant-1',
      request as never,
      audit
    );
    await controller.createStockDelivery(
      'med-1',
      deliveryData as never,
      request as never,
      audit
    );
    await controller.updateStockVial(
      'med-1',
      'vial-1',
      vialData as never,
      request as never,
      audit
    );

    expect(service.findAll).toHaveBeenCalled();
    expect(service.findById).toHaveBeenCalledWith('med-1');
    expect(service.create).toHaveBeenCalledWith(createData, actor, audit);
    expect(service.update).toHaveBeenCalledWith(
      'med-1',
      updateData,
      actor,
      audit
    );
    expect(service.deactivate).toHaveBeenCalledWith('med-1', actor, audit);
    expect(service.createVariant).toHaveBeenCalledWith(
      'med-1',
      variantData,
      actor,
      audit
    );
    expect(service.updateVariant).toHaveBeenCalledWith(
      'med-1',
      'variant-1',
      variantUpdateData,
      actor,
      audit
    );
    expect(service.deactivateVariant).toHaveBeenCalledWith(
      'med-1',
      'variant-1',
      actor,
      audit
    );
    expect(service.createStockDelivery).toHaveBeenCalledWith(
      'med-1',
      deliveryData,
      actor,
      audit
    );
    expect(service.updateStockVial).toHaveBeenCalledWith(
      'med-1',
      'vial-1',
      vialData,
      actor,
      audit
    );
  });
});

describe('PatientsController', () => {
  let service: jest.Mocked<PatientsService>;
  let controller: PatientsController;

  beforeEach(() => {
    service = {
      findAll: jest.fn(),
      findById: jest.fn(),
      create: jest.fn(),
      setStatus: jest.fn(),
    } as unknown as jest.Mocked<PatientsService>;
    controller = new PatientsController(service);
  });

  it('delegates reads and audited writes for patients', async () => {
    const query = { query: 'Alex', status: 'ACTIVE' as const };
    const createData = { preferredName: 'Justin', surnameInitial: 'B' };
    const statusData = { status: 'ARCHIVED' as const };

    await controller.findAll(query);
    await controller.findById('patient-1');
    await controller.create(createData, request as never, audit);
    await controller.setStatus('patient-1', statusData, request as never, audit);

    expect(service.findAll).toHaveBeenCalledWith(query);
    expect(service.findById).toHaveBeenCalledWith('patient-1');
    expect(service.create).toHaveBeenCalledWith(createData, actor, audit);
    expect(service.setStatus).toHaveBeenCalledWith(
      'patient-1',
      statusData.status,
      actor,
      audit
    );
  });
});

describe('ConsumablesController', () => {
  let service: jest.Mocked<ConsumablesService>;
  let controller: ConsumablesController;

  beforeEach(() => {
    service = {
      findAll: jest.fn(),
      findById: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      adjustStock: jest.fn(),
      deactivate: jest.fn(),
    } as unknown as jest.Mocked<ConsumablesService>;
    controller = new ConsumablesController(service);
  });

  it('delegates every consumable operation with the authenticated user', async () => {
    const createData = {
      name: 'Alcohol swab',
      stockCount: 100,
    };
    const updateData = { stockCount: 90 };
    const stockData = { stockCount: 72, reason: 'Physical count' };

    await controller.findAll();
    await controller.findById('consumable-1');
    await controller.create(createData, request as never, audit);
    await controller.update('consumable-1', updateData, request as never, audit);
    await controller.adjustStock(
      'consumable-1',
      stockData,
      request as never,
      audit
    );
    await controller.deactivate('consumable-1', request as never, audit);

    expect(service.findAll).toHaveBeenCalled();
    expect(service.findById).toHaveBeenCalledWith('consumable-1');
    expect(service.create).toHaveBeenCalledWith(createData, actor, audit);
    expect(service.update).toHaveBeenCalledWith(
      'consumable-1',
      updateData,
      actor,
      audit
    );
    expect(service.adjustStock).toHaveBeenCalledWith(
      'consumable-1',
      stockData,
      actor,
      audit
    );
    expect(service.deactivate).toHaveBeenCalledWith('consumable-1', actor, audit);
  });
});

describe('ProcessTemplatesController', () => {
  let service: jest.Mocked<ProcessTemplatesService>;
  let controller: ProcessTemplatesController;

  beforeEach(() => {
    service = {
      findAll: jest.fn(),
      findById: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      archive: jest.fn(),
      deactivate: jest.fn(),
    } as unknown as jest.Mocked<ProcessTemplatesService>;
    controller = new ProcessTemplatesController(service);
  });

  it('delegates reads and versioned writes with the authenticated admin', async () => {
    const createData = {
      name: 'SCIg infusion',
      steps: [{ title: 'Confirm patient', order: 1 }],
    };
    const updateData = {
      name: 'SCIg infusion',
      description: 'Updated protocol',
      steps: [{ title: 'Confirm patient', order: 1 }],
    };

    const query = { status: 'ARCHIVED' as const };

    await controller.findAll(query);
    await controller.findById('template-1');
    await controller.create(createData, request as never, audit);
    await controller.update('template-1', updateData, request as never, audit);
    await controller.archive('template-1', request as never, audit);
    await controller.deactivate('template-1', request as never, audit);

    expect(service.findAll).toHaveBeenCalledWith(query);
    expect(service.findById).toHaveBeenCalledWith('template-1');
    expect(service.create).toHaveBeenCalledWith(createData, actor, audit);
    expect(service.update).toHaveBeenCalledWith(
      'template-1',
      updateData,
      actor,
      audit
    );
    expect(service.archive).toHaveBeenCalledWith('template-1', actor, audit);
    expect(service.deactivate).toHaveBeenCalledWith('template-1', actor, audit);
  });
});

describe('UsersController', () => {
  it('returns the users service result', async () => {
    const users = [{ id: '1' }];
    const service = {
      findAll: jest.fn().mockResolvedValue(users),
    } as unknown as UsersService;
    const controller = new UsersController(service);

    await expect(controller.findAll()).resolves.toEqual(users);
  });
});
