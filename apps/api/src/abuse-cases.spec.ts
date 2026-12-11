import {
  ConflictException,
  INestApplication,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { JwtStrategy } from './auth/jwt.strategy';
import { RolesGuard } from './auth/roles.guard';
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

const JWT_SECRET = 'abuse-case-only-secret-long-enough-to-sign-test-tokens';

const checklistsService = {
  findAll: jest.fn(),
  findById: jest.fn(),
  create: jest.fn(),
  startChecklist: jest.fn(),
  completeStep: jest.fn(),
  completeChecklist: jest.fn(),
  cancelChecklist: jest.fn(),
};

const medicationsService = {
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
};

const consumablesService = {
  findAll: jest.fn(),
  findById: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  adjustStock: jest.fn(),
  deactivate: jest.fn(),
};

const processTemplatesService = {
  findAll: jest.fn(),
  findById: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  archive: jest.fn(),
  deactivate: jest.fn(),
};

const patientsService = {
  findAll: jest.fn(),
  findById: jest.fn(),
  create: jest.fn(),
  setStatus: jest.fn(),
};

describe('Abuse cases (HTTP)', () => {
  let app: INestApplication;
  let jwt: JwtService;

  const tokenFor = (role: string, options?: { expiresIn?: number }) =>
    jwt.sign(
      { sub: `${role}-1`, email: `${role}@phenol.local`, role },
      options
    );

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        PassportModule,
        JwtModule.register({
          secret: JWT_SECRET,
          signOptions: { expiresIn: '1h' },
        }),
      ],
      controllers: [
        ChecklistsController,
        ConsumablesController,
        MedicationsController,
        PatientsController,
        ProcessTemplatesController,
      ],
      providers: [
        JwtStrategy,
        RolesGuard,
        { provide: ConfigService, useValue: { getOrThrow: () => JWT_SECRET } },
        { provide: ChecklistsService, useValue: checklistsService },
        { provide: ConsumablesService, useValue: consumablesService },
        { provide: MedicationsService, useValue: medicationsService },
        { provide: PatientsService, useValue: patientsService },
        {
          provide: ProcessTemplatesService,
          useValue: processTemplatesService,
        },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      })
    );
    await app.init();
    jwt = app.get(JwtService);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('authentication and role checks', () => {
    it('rejects unauthenticated access to a checklist route', async () => {
      await request(app.getHttpServer()).get('/checklists').expect(401);
      expect(checklistsService.findAll).not.toHaveBeenCalled();
    });

    it('rejects an invalid bearer token', async () => {
      await request(app.getHttpServer())
        .get('/checklists')
        .set('Authorization', 'Bearer not-a-jwt')
        .expect(401);
      expect(checklistsService.findAll).not.toHaveBeenCalled();
    });

    it('rejects an expired bearer token', async () => {
      await request(app.getHttpServer())
        .get('/checklists')
        .set(
          'Authorization',
          `Bearer ${tokenFor('CLINICIAN', { expiresIn: -1 })}`
        )
        .expect(401);
      expect(checklistsService.findAll).not.toHaveBeenCalled();
    });

    it('rejects an unknown role on a clinician route', async () => {
      await request(app.getHttpServer())
        .get('/checklists')
        .set('Authorization', `Bearer ${tokenFor('OBSERVER')}`)
        .expect(403);
      expect(checklistsService.findAll).not.toHaveBeenCalled();
    });

    it('rejects a clinician on an admin-only route', async () => {
      await request(app.getHttpServer())
        .delete('/medications/med-1')
        .set('Authorization', `Bearer ${tokenFor('CLINICIAN')}`)
        .expect(403);
      expect(medicationsService.deactivate).not.toHaveBeenCalled();
    });

    it('rejects a clinician archiving a patient', async () => {
      await request(app.getHttpServer())
        .put('/patients/patient-1/status')
        .set('Authorization', `Bearer ${tokenFor('CLINICIAN')}`)
        .send({ status: 'ARCHIVED' })
        .expect(403);
      expect(patientsService.setStatus).not.toHaveBeenCalled();
    });
  });

  describe('catalogue administration', () => {
    const clinicianToken = () => `Bearer ${tokenFor('CLINICIAN')}`;
    const adminToken = () => `Bearer ${tokenFor('ADMIN')}`;
    const medicationBody = {
      name: 'Immunoglobulin',
      concentration: '10g',
      unit: 'vial',
    };
    const variantBody = { label: '10 mL vial', packSize: '10mL' };
    const deliveryBody = {
      receivedAt: '2026-01-15',
      vials: [
        {
          variantId: 'variant-1',
          lotNumber: 'LOT-1',
          expiry: '04/2027',
          quantity: 1,
        },
      ],
    };
    const templateBody = {
      name: 'SCIg infusion',
      steps: [{ title: 'Confirm patient', order: 1 }],
    };

    it('lets a clinician read the catalogue', async () => {
      await request(app.getHttpServer())
        .get('/medications')
        .set('Authorization', clinicianToken())
        .expect(200);
      expect(medicationsService.findAll).toHaveBeenCalled();
    });

    it('rejects a clinician creating a medication', async () => {
      await request(app.getHttpServer())
        .post('/medications')
        .set('Authorization', clinicianToken())
        .send(medicationBody)
        .expect(403);
      expect(medicationsService.create).not.toHaveBeenCalled();
    });

    it('rejects a clinician updating a medication', async () => {
      await request(app.getHttpServer())
        .put('/medications/med-1')
        .set('Authorization', clinicianToken())
        .send({ name: 'Updated' })
        .expect(403);
      expect(medicationsService.update).not.toHaveBeenCalled();
    });

    it('rejects a clinician creating a medication variant', async () => {
      await request(app.getHttpServer())
        .post('/medications/med-1/variants')
        .set('Authorization', clinicianToken())
        .send(variantBody)
        .expect(403);
      expect(medicationsService.createVariant).not.toHaveBeenCalled();
    });

    it('rejects a clinician updating a medication variant', async () => {
      await request(app.getHttpServer())
        .put('/medications/med-1/variants/variant-1')
        .set('Authorization', clinicianToken())
        .send({ label: 'Updated' })
        .expect(403);
      expect(medicationsService.updateVariant).not.toHaveBeenCalled();
    });

    it('rejects a clinician recording a stock delivery', async () => {
      await request(app.getHttpServer())
        .post('/medications/med-1/stock-deliveries')
        .set('Authorization', clinicianToken())
        .send(deliveryBody)
        .expect(403);
      expect(medicationsService.createStockDelivery).not.toHaveBeenCalled();
    });

    it('rejects a clinician creating a consumable', async () => {
      await request(app.getHttpServer())
        .post('/consumables')
        .set('Authorization', clinicianToken())
        .send({ name: 'Alcohol swab', stockCount: 100 })
        .expect(403);
      expect(consumablesService.create).not.toHaveBeenCalled();
    });

    it('rejects a clinician updating a consumable', async () => {
      await request(app.getHttpServer())
        .put('/consumables/consumable-1')
        .set('Authorization', clinicianToken())
        .send({ name: 'Alcohol wipe' })
        .expect(403);
      expect(consumablesService.update).not.toHaveBeenCalled();
    });

    it('rejects a clinician creating a process template', async () => {
      await request(app.getHttpServer())
        .post('/process-templates')
        .set('Authorization', clinicianToken())
        .send(templateBody)
        .expect(403);
      expect(processTemplatesService.create).not.toHaveBeenCalled();
    });

    it('allows an admin to create a medication', async () => {
      await request(app.getHttpServer())
        .post('/medications')
        .set('Authorization', adminToken())
        .send(medicationBody)
        .expect(201);
      expect(medicationsService.create).toHaveBeenCalled();
    });

    it('allows a clinician to create a patient and a checklist', async () => {
      await request(app.getHttpServer())
        .post('/patients')
        .set('Authorization', clinicianToken())
        .send({ preferredName: 'Justin', surnameInitial: 'B' })
        .expect(201);
      expect(patientsService.create).toHaveBeenCalled();

      await request(app.getHttpServer())
        .post('/checklists')
        .set('Authorization', clinicianToken())
        .send({ patientId: 'patient-1', templateId: 'template-1' })
        .expect(201);
      expect(checklistsService.create).toHaveBeenCalled();
    });
  });

  describe('stock correction reasons', () => {
    const clinicianToken = () => `Bearer ${tokenFor('CLINICIAN')}`;

    it('rejects a consumable stock correction without a reason', async () => {
      await request(app.getHttpServer())
        .put('/consumables/consumable-1/stock')
        .set('Authorization', clinicianToken())
        .send({ stockCount: 5 })
        .expect(400);
      expect(consumablesService.adjustStock).not.toHaveBeenCalled();
    });

    it('rejects a blank consumable stock correction reason', async () => {
      await request(app.getHttpServer())
        .put('/consumables/consumable-1/stock')
        .set('Authorization', clinicianToken())
        .send({ stockCount: 5, reason: '   ' })
        .expect(400);
      expect(consumablesService.adjustStock).not.toHaveBeenCalled();
    });

    it('accepts a clinician consumable stock correction with a reason', async () => {
      await request(app.getHttpServer())
        .put('/consumables/consumable-1/stock')
        .set('Authorization', clinicianToken())
        .send({ stockCount: 5, reason: 'Physical count' })
        .expect(200);
      expect(consumablesService.adjustStock).toHaveBeenCalled();
    });

    it('rejects a vial stock correction without a reason', async () => {
      await request(app.getHttpServer())
        .put('/medications/med-1/stock-vials/vial-1')
        .set('Authorization', clinicianToken())
        .send({ isAvailable: false })
        .expect(400);
      expect(medicationsService.updateStockVial).not.toHaveBeenCalled();
    });

    it('accepts a clinician vial stock correction with a reason', async () => {
      await request(app.getHttpServer())
        .put('/medications/med-1/stock-vials/vial-1')
        .set('Authorization', clinicianToken())
        .send({ isAvailable: false, reason: 'Vial damaged' })
        .expect(200);
      expect(medicationsService.updateStockVial).toHaveBeenCalled();
    });
  });

  describe('input abuse', () => {
    it.each(['Jane Doe', 'J', 'Justin123'])(
      'rejects an invalid preferred name %p',
      async (preferredName) => {
        await request(app.getHttpServer())
          .post('/patients')
          .set('Authorization', `Bearer ${tokenFor('CLINICIAN')}`)
          .send({ preferredName, surnameInitial: 'B' })
          .expect(400);
        expect(patientsService.create).not.toHaveBeenCalled();
      }
    );

    it.each(['b', 'BB', '1'])(
      'rejects an invalid surname initial %p',
      async (surnameInitial) => {
        await request(app.getHttpServer())
          .post('/patients')
          .set('Authorization', `Bearer ${tokenFor('CLINICIAN')}`)
          .send({ preferredName: 'Justin', surnameInitial })
          .expect(400);
        expect(patientsService.create).not.toHaveBeenCalled();
      }
    );

    it('rejects identifying fields on checklist creation', async () => {
      await request(app.getHttpServer())
        .post('/checklists')
        .set('Authorization', `Bearer ${tokenFor('CLINICIAN')}`)
        .send({
          patientId: 'patient-1',
          templateId: 'template-1',
          patientReference: 'Jane Doe 1980-01-01',
        })
        .expect(400);
      expect(checklistsService.create).not.toHaveBeenCalled();
    });

    it('rejects a checklist run without a process template', async () => {
      await request(app.getHttpServer())
        .post('/checklists')
        .set('Authorization', `Bearer ${tokenFor('CLINICIAN')}`)
        .send({ patientId: 'patient-1' })
        .expect(400);
      expect(checklistsService.create).not.toHaveBeenCalled();
    });

    it('rejects an unknown negative stock field on medication create', async () => {
      await request(app.getHttpServer())
        .post('/medications')
        .set('Authorization', `Bearer ${tokenFor('ADMIN')}`)
        .send({
          name: 'Immunoglobulin',
          concentration: '10g',
          unit: 'vial',
          stock: -5,
        })
        .expect(400);
      expect(medicationsService.create).not.toHaveBeenCalled();
    });
  });

  describe('workflow abuse', () => {
    it('maps an invalid state transition to 409 without a write', async () => {
      checklistsService.startChecklist.mockRejectedValueOnce(
        new ConflictException(
          'Cannot change checklist from COMPLETED to ACTIVE'
        )
      );

      await request(app.getHttpServer())
        .put('/checklists/checklist-1/start')
        .set('Authorization', `Bearer ${tokenFor('CLINICIAN')}`)
        .expect(409);
    });

    it('maps a step from another checklist to 404 without a write', async () => {
      checklistsService.completeStep.mockRejectedValueOnce(
        new NotFoundException(
          'Step step-9 was not found on checklist checklist-1'
        )
      );

      await request(app.getHttpServer())
        .put('/checklists/checklist-1/steps/step-9/complete')
        .set('Authorization', `Bearer ${tokenFor('CLINICIAN')}`)
        .send({})
        .expect(404);
    });
  });
});
