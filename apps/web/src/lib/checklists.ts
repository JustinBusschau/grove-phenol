export type ChecklistStatus = 'DRAFT' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED';

export interface MedicationOption {
  id: string;
  name: string;
  description?: string;
  concentration: string;
  unit: string;
}

export interface ChecklistStep {
  id: string;
  title: string;
  description?: string;
  order: number;
  isCompleted: boolean;
  completedAt?: string | null;
  notes?: string | null;
}

export interface ChecklistAuditEvent {
  id: string;
  action: string;
  resourceType: string;
  resourceId: string;
  createdAt: string;
  user?: {
    firstName: string;
    lastName: string;
  };
}

export interface Checklist {
  id: string;
  patientId: string;
  status: ChecklistStatus;
  notes?: string | null;
  createdAt: string;
  startedAt?: string | null;
  completedAt?: string | null;
  medication?: MedicationOption | null;
  clinician?: {
    firstName: string;
    lastName: string;
  };
  steps?: ChecklistStep[];
  auditEvents?: ChecklistAuditEvent[];
}

export const OPAQUE_PATIENT_REFERENCE = /^PT-[A-Z0-9-]{6,32}$/;

export function isActiveChecklist(checklist: Checklist): boolean {
  return checklist.status === 'DRAFT' || checklist.status === 'ACTIVE';
}
