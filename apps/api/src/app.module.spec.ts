import { ChecklistsModule } from './checklists/checklists.module';
import { ConsumablesModule } from './consumables/consumables.module';
import { InventoryModule } from './inventory/inventory.module';
import { MedicationsModule } from './medications/medications.module';
import { PatientsModule } from './patients/patients.module';
import { ProcessTemplatesModule } from './process-templates/process-templates.module';
import { UsersModule } from './users/users.module';
import { workflowModulesFor } from './workflow-modules';

const workflowModules = [
  UsersModule,
  MedicationsModule,
  ConsumablesModule,
  InventoryModule,
  PatientsModule,
  ProcessTemplatesModule,
  ChecklistsModule,
];

describe('workflowModulesFor', () => {
  it('registers workflow modules outside production', () => {
    expect(workflowModulesFor({ NODE_ENV: 'development' })).toEqual(
      workflowModules
    );
    expect(workflowModulesFor({})).toEqual(workflowModules);
  });

  it('omits workflow modules in production by default', () => {
    expect(workflowModulesFor({ NODE_ENV: 'production' })).toEqual([]);
  });

  it('registers workflow modules in production with an explicit opt-in', () => {
    expect(
      workflowModulesFor({
        NODE_ENV: 'production',
        ENABLE_WORKFLOW_ROUTES: 'true',
      })
    ).toEqual(workflowModules);
    expect(
      workflowModulesFor({
        NODE_ENV: 'production',
        ENABLE_WORKFLOW_ROUTES: ' 1 ',
      })
    ).toEqual(workflowModules);
  });

  it('does not enable workflow routes for an unrecognised opt-in', () => {
    expect(
      workflowModulesFor({
        NODE_ENV: 'production',
        ENABLE_WORKFLOW_ROUTES: 'yes',
      })
    ).toEqual([]);
  });
});
