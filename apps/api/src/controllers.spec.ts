import { ChecklistsController } from './checklists/checklists.controller';
import { ChecklistsService } from './checklists/checklists.service';
import { MedicationsController } from './medications/medications.controller';
import { MedicationsService } from './medications/medications.service';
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

    await controller.findAll();
    await controller.findById('med-1');
    await controller.create(createData, request as never, audit);
    await controller.update('med-1', updateData, request as never, audit);
    await controller.deactivate('med-1', request as never, audit);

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
