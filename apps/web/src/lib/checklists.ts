export type ChecklistStatus = 'DRAFT' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED';

export type PatientStatus = 'ACTIVE' | 'ARCHIVED';

export interface Patient {
  id: string;
  reference: string;
  displayLabel: string;
  status: PatientStatus;
}

export interface MedicationOption {
  id: string;
  name: string;
  concentration: string;
  unit: string;
}

export interface MedicationVariant {
  id: string;
  medicationId: string;
  label: string;
  packSize: string;
  isActive: boolean;
}

export interface MedicationStockVial {
  id: string;
  deliveryId: string;
  variantId: string;
  lotNumber: string;
  expiry: string;
  expiresAt: string;
  isAvailable: boolean;
  administeredAt?: string | null;
  administeredBy?: string | null;
  variant?: Pick<MedicationVariant, 'id' | 'label' | 'packSize'>;
  delivery?: {
    id: string;
    receivedAt: string;
    supplierReference?: string | null;
  };
}

export interface MedicationStockDelivery {
  id: string;
  medicationId: string;
  receivedAt: string;
  supplierReference?: string | null;
  vials: MedicationStockVial[];
}

export interface Medication extends MedicationOption {
  description?: string | null;
  isActive: boolean;
  variants?: MedicationVariant[];
  stockDeliveries?: MedicationStockDelivery[];
  availableVials?: MedicationStockVial[];
  _count?: { processTemplates: number };
}

export type ConsumableTrackingMode = 'DISCRETE' | 'CONTINUOUS';

export interface Consumable {
  id: string;
  name: string;
  description?: string | null;
  stockCount: number;
  isActive: boolean;
  trackingMode: ConsumableTrackingMode;
  isInUse: boolean;
}

export interface ProcessTemplateConsumable {
  id: string;
  consumableId: string;
  quantity: number;
  order: number;
  stepOrder?: number | null;
  consumable: Consumable;
}

export interface ChecklistRunConsumable {
  id: string;
  consumableId: string;
  name: string;
  plannedQuantity: number;
  extraQuantity: number;
  order: number;
  stepOrder?: number | null;
  trackingMode: ConsumableTrackingMode;
  enoughForAnotherTreatment?: boolean | null;
  unitConsumed?: boolean;
  consumable?: Pick<
    Consumable,
    'id' | 'stockCount' | 'isInUse' | 'trackingMode' | 'isActive'
  >;
}

export interface ProcessStepFieldTemplate {
  id: string;
  label: string;
  order: number;
}

export interface ProcessStepTemplate {
  id: string;
  title: string;
  description?: string;
  order: number;
  fields?: ProcessStepFieldTemplate[];
}

export interface ProcessTemplate {
  id: string;
  name: string;
  description?: string;
  version: number;
  isActive: boolean;
  medication?: MedicationOption | null;
  steps: ProcessStepTemplate[];
  consumables?: ProcessTemplateConsumable[];
}

export interface ChecklistRunStepField {
  id: string;
  label: string;
  order: number;
  value?: string | null;
}

export interface ChecklistRunStep {
  id: string;
  title: string;
  description?: string;
  order: number;
  isCompleted: boolean;
  completedAt?: string | null;
  notes?: string | null;
  fields?: ChecklistRunStepField[];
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

export interface ChecklistRunVialSelection {
  id: string;
  vialId: string;
  variantId: string;
  deliveryId: string;
  label: string;
  packSize: string;
  lotNumber: string;
  expiry: string;
  expiresAt: string;
  administeredAt: string;
  administeredBy: string;
}

export interface ChecklistRun {
  id: string;
  status: ChecklistStatus;
  notes?: string | null;
  createdAt: string;
  startedAt?: string | null;
  completedAt?: string | null;
  patient: Patient;
  template: ProcessTemplate;
  clinician?: {
    firstName: string;
    lastName: string;
  };
  steps?: ChecklistRunStep[];
  consumables?: ChecklistRunConsumable[];
  extraConsumablesChecked?: boolean;
  extraConsumablesReason?: string | null;
  plannedConsumablesDeductedAt?: string | null;
  auditEvents?: ChecklistAuditEvent[];
  vialSelections?: ChecklistRunVialSelection[];
}

export const OPAQUE_PATIENT_REFERENCE = /^PT-[A-Z0-9-]{6,29}$/;

export function isActiveChecklist(checklist: ChecklistRun): boolean {
  return checklist.status === 'DRAFT' || checklist.status === 'ACTIVE';
}

// Client-side validation helpers (per instruction)
const PREFERRED_NAME_RE = /^[A-Za-z](?:[A-Za-z'-]{0,28}[A-Za-z])?$/;

export function validatePreferredName(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return 'Preferred name is required.';
  if (trimmed.length < 2 || trimmed.length > 30) {
    return 'Preferred name must be 2–30 characters.';
  }
  if (!PREFERRED_NAME_RE.test(trimmed)) {
    return 'Preferred name may contain letters, hyphen or apostrophe only.';
  }
  return null;
}

export function validateSurnameInitial(value: string): string | null {
  const trimmed = value.trim().toUpperCase();
  if (!trimmed) return 'Surname initial is required.';
  if (!/^[A-Z]$/.test(trimmed)) {
    return 'Surname initial must be a single letter A–Z.';
  }
  return null;
}

export function buildDisplayLabelPreview(
  preferredName: string,
  surnameInitial: string
): string {
  const pn = preferredName.trim();
  const si = surnameInitial.trim().toUpperCase();
  if (!pn && !si) return '';
  if (!pn) return si;
  if (!si) return pn;
  return `${pn}${si}`;
}
