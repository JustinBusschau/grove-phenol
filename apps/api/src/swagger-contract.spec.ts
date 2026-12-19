import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AuthController } from './auth/auth.controller';
import { AuthService } from './auth/auth.service';
import { AvailabilityController } from './availability/availability.controller';
import { AvailabilityService } from './availability/availability.service';
import { ChecklistsController } from './checklists/checklists.controller';
import { ChecklistsService } from './checklists/checklists.service';
import { MedicationsController } from './medications/medications.controller';
import { MedicationsService } from './medications/medications.service';
import { PatientsController } from './patients/patients.controller';
import { PatientsService } from './patients/patients.service';
import { ProcessTemplatesController } from './process-templates/process-templates.controller';
import { ProcessTemplatesService } from './process-templates/process-templates.service';
import { UsersController } from './users/users.controller';
import { UsersService } from './users/users.service';

type SwaggerDocument = ReturnType<typeof SwaggerModule.createDocument>;

describe('Swagger contract', () => {
  let app: INestApplication;
  let document: SwaggerDocument;

  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [
        AuthController,
        AvailabilityController,
        ChecklistsController,
        MedicationsController,
        PatientsController,
        ProcessTemplatesController,
        UsersController,
      ],
      providers: [
        { provide: AuthService, useValue: { login: jest.fn() } },
        { provide: AvailabilityService, useValue: {} },
        { provide: ChecklistsService, useValue: {} },
        { provide: MedicationsService, useValue: {} },
        { provide: PatientsService, useValue: {} },
        { provide: ProcessTemplatesService, useValue: {} },
        { provide: UsersService, useValue: { findAll: jest.fn() } },
      ],
    }).compile();

    app = module.createNestApplication();
    document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().addBearerAuth().build()
    );
  });

  afterAll(async () => {
    await app.close();
  });

  it('documents bearer auth and state errors on checklist transitions', () => {
    const operation = document.paths['/checklists/{id}/start']?.put;

    expect(operation?.security).toEqual([{ bearer: [] }]);
    expect(Object.keys(operation?.responses ?? {})).toEqual(
      expect.arrayContaining(['401', '403', '404', '409'])
    );
  });

  it('documents patient search, creation and archive routes', () => {
    expect(document.paths['/patients']?.get?.security).toEqual([
      { bearer: [] },
    ]);
    expect(document.paths['/patients']?.post?.security).toEqual([
      { bearer: [] },
    ]);
    expect(document.paths['/patients/{id}/status']?.put?.security).toEqual([
      { bearer: [] },
    ]);

    const schemas = document.components?.schemas ?? {};
    const createPatient = schemas.CreatePatientDto as {
      required?: string[];
    };

    expect(createPatient.required).toEqual(
      expect.arrayContaining(['preferredName', 'surnameInitial'])
    );
  });

  it('documents versioned process-template routes', () => {
    expect(document.paths['/process-templates']?.get?.security).toEqual([
      { bearer: [] },
    ]);
    expect(document.paths['/process-templates']?.post?.security).toEqual([
      { bearer: [] },
    ]);
    expect(document.paths['/process-templates/{id}']?.put?.security).toEqual([
      { bearer: [] },
    ]);
    expect(
      document.paths['/process-templates/{id}/archive']?.put?.security
    ).toEqual([{ bearer: [] }]);
    expect(
      document.paths['/process-templates/{id}/deactivate']?.put?.security
    ).toEqual([{ bearer: [] }]);

    const schemas = document.components?.schemas ?? {};
    const createTemplate = schemas.CreateProcessTemplateDto as {
      required?: string[];
    };
    const updateTemplate = schemas.UpdateProcessTemplateDto as {
      required?: string[];
    };

    expect(createTemplate.required).toEqual(
      expect.arrayContaining(['name', 'steps'])
    );
    expect(updateTemplate.required).toEqual(
      expect.arrayContaining(['name', 'steps'])
    );
  });

  it('documents validated request schemas for write bodies', () => {
    const schemas = document.components?.schemas ?? {};
    const createChecklist = schemas.CreateChecklistDto as {
      required?: string[];
    };
    const createMedication = schemas.CreateMedicationDto as {
      required?: string[];
    };

    expect(createChecklist.required).toEqual(
      expect.arrayContaining(['patientId', 'templateId'])
    );
    expect(createMedication.required).toEqual(
      expect.arrayContaining(['name', 'concentration', 'unit'])
    );
  });

  it('documents the public wake and keepalive routes', () => {
    expect(document.paths['/availability/wake']?.post?.security).toBeUndefined();
    expect(
      document.paths['/availability/keepalive']?.post?.security
    ).toBeUndefined();
    expect(
      Object.keys(document.paths['/availability/wake']?.post?.responses ?? {})
    ).toEqual(expect.arrayContaining(['200', '503']));
  });

  it('documents login validation and credential errors', () => {
    const login = document.paths['/auth/login']?.post;

    expect(Object.keys(login?.responses ?? {})).toEqual(
      expect.arrayContaining(['400', '401'])
    );
    expect(login?.security).toBeUndefined();
  });
});
