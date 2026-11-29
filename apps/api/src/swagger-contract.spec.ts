import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AuthController } from './auth/auth.controller';
import { AuthService } from './auth/auth.service';
import { ChecklistsController } from './checklists/checklists.controller';
import { ChecklistsService } from './checklists/checklists.service';
import { MedicationsController } from './medications/medications.controller';
import { MedicationsService } from './medications/medications.service';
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
        ChecklistsController,
        MedicationsController,
        UsersController,
      ],
      providers: [
        { provide: AuthService, useValue: { login: jest.fn() } },
        { provide: ChecklistsService, useValue: {} },
        { provide: MedicationsService, useValue: {} },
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

  it('documents validated request schemas for write bodies', () => {
    const schemas = document.components?.schemas ?? {};
    const createChecklist = schemas.CreateChecklistDto as {
      required?: string[];
    };
    const createMedication = schemas.CreateMedicationDto as {
      required?: string[];
    };

    expect(createChecklist.required).toContain('patientId');
    expect(createMedication.required).toEqual(
      expect.arrayContaining(['name', 'concentration', 'unit'])
    );
  });

  it('documents login validation and credential errors', () => {
    const login = document.paths['/auth/login']?.post;

    expect(Object.keys(login?.responses ?? {})).toEqual(
      expect.arrayContaining(['400', '401'])
    );
    expect(login?.security).toBeUndefined();
  });
});
