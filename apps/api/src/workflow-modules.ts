import { ChecklistsModule } from './checklists/checklists.module';
import { ConsumablesModule } from './consumables/consumables.module';
import { areWorkflowRoutesEnabled } from './config/environment';
import { MedicationsModule } from './medications/medications.module';
import { PatientsModule } from './patients/patients.module';
import { ProcessTemplatesModule } from './process-templates/process-templates.module';
import { UsersModule } from './users/users.module';

/** Modules exposed only when workflow routes are deliberately enabled. */
export function workflowModulesFor(
  config: Record<string, unknown> = process.env
) {
  return areWorkflowRoutesEnabled(config)
    ? [
        UsersModule,
        MedicationsModule,
        ConsumablesModule,
        PatientsModule,
        ProcessTemplatesModule,
        ChecklistsModule,
      ]
    : [];
}
