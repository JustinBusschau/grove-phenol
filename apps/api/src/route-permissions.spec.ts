import { ROLES_KEY } from './auth/roles.decorator';
import { ChecklistsController } from './checklists/checklists.controller';
import { ConsumablesController } from './consumables/consumables.controller';
import { MedicationsController } from './medications/medications.controller';
import { PatientsController } from './patients/patients.controller';
import { ProcessTemplatesController } from './process-templates/process-templates.controller';

type RolesFor = { handler: object; roles: string[] };

const ADMIN_ONLY = ['ADMIN'];
const CLINICAL_ROLES = ['ADMIN', 'CLINICIAN'];

/**
 * The role matrix is a clinical-safety control, so it is asserted per route
 * rather than inferred from a shared decorator. A missing @Roles entry means
 * any authenticated user reaches the handler, which must never be accidental.
 */
const matrix: Record<string, RolesFor> = {
  'medications.create': {
    handler: MedicationsController.prototype.create,
    roles: ADMIN_ONLY,
  },
  'medications.update': {
    handler: MedicationsController.prototype.update,
    roles: ADMIN_ONLY,
  },
  'medications.deactivate': {
    handler: MedicationsController.prototype.deactivate,
    roles: ADMIN_ONLY,
  },
  'medications.createVariant': {
    handler: MedicationsController.prototype.createVariant,
    roles: ADMIN_ONLY,
  },
  'medications.updateVariant': {
    handler: MedicationsController.prototype.updateVariant,
    roles: ADMIN_ONLY,
  },
  'medications.deactivateVariant': {
    handler: MedicationsController.prototype.deactivateVariant,
    roles: ADMIN_ONLY,
  },
  'medications.createStockDelivery': {
    handler: MedicationsController.prototype.createStockDelivery,
    roles: ADMIN_ONLY,
  },
  'medications.updateStockVial': {
    handler: MedicationsController.prototype.updateStockVial,
    roles: CLINICAL_ROLES,
  },
  'consumables.create': {
    handler: ConsumablesController.prototype.create,
    roles: ADMIN_ONLY,
  },
  'consumables.update': {
    handler: ConsumablesController.prototype.update,
    roles: ADMIN_ONLY,
  },
  'consumables.deactivate': {
    handler: ConsumablesController.prototype.deactivate,
    roles: ADMIN_ONLY,
  },
  'consumables.adjustStock': {
    handler: ConsumablesController.prototype.adjustStock,
    roles: CLINICAL_ROLES,
  },
  'processTemplates.create': {
    handler: ProcessTemplatesController.prototype.create,
    roles: ADMIN_ONLY,
  },
  'processTemplates.update': {
    handler: ProcessTemplatesController.prototype.update,
    roles: ADMIN_ONLY,
  },
  'processTemplates.archive': {
    handler: ProcessTemplatesController.prototype.archive,
    roles: ADMIN_ONLY,
  },
  'processTemplates.deactivate': {
    handler: ProcessTemplatesController.prototype.deactivate,
    roles: ADMIN_ONLY,
  },
  'patients.create': {
    handler: PatientsController.prototype.create,
    roles: CLINICAL_ROLES,
  },
  'patients.setStatus': {
    handler: PatientsController.prototype.setStatus,
    roles: ADMIN_ONLY,
  },
  'checklists.create': {
    handler: ChecklistsController.prototype.create,
    roles: CLINICAL_ROLES,
  },
  'checklists.startChecklist': {
    handler: ChecklistsController.prototype.startChecklist,
    roles: CLINICAL_ROLES,
  },
  'checklists.completeStep': {
    handler: ChecklistsController.prototype.completeStep,
    roles: CLINICAL_ROLES,
  },
  'checklists.recordExtraConsumables': {
    handler: ChecklistsController.prototype.recordExtraConsumables,
    roles: CLINICAL_ROLES,
  },
  'checklists.completeChecklist': {
    handler: ChecklistsController.prototype.completeChecklist,
    roles: CLINICAL_ROLES,
  },
  'checklists.cancelChecklist': {
    handler: ChecklistsController.prototype.cancelChecklist,
    roles: CLINICAL_ROLES,
  },
  'checklists.administerChecklist': {
    handler: ChecklistsController.prototype.administerChecklist,
    roles: CLINICAL_ROLES,
  },
};

describe('route role matrix', () => {
  it.each(Object.entries(matrix))(
    '%s requires its documented roles',
    (_name, { handler, roles }) => {
      expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual(roles);
    }
  );
});
