import { ChecklistsModule } from './checklists/checklists.module';
import { areWorkflowRoutesEnabled } from './config/environment';
import { MedicationsModule } from './medications/medications.module';
import { UsersModule } from './users/users.module';

/** Modules exposed only when workflow routes are deliberately enabled. */
export function workflowModulesFor(
  config: Record<string, unknown> = process.env
) {
  return areWorkflowRoutesEnabled(config)
    ? [UsersModule, MedicationsModule, ChecklistsModule]
    : [];
}
