// Shared types for Phenol

export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: Role;
  createdAt: Date;
  updatedAt: Date;
}

export interface Role {
  id: string;
  name: 'ADMIN' | 'CLINICIAN';
  description: string;
  createdAt: Date;
  updatedAt: Date;
}

export type PatientStatus = 'ACTIVE' | 'ARCHIVED';

/**
 * displayLabel is the single signed-off MVP PII exception: preferred name plus
 * surname initial, for example "JustinB". Do not add further identifying data.
 */
export interface Patient {
  id: string;
  reference: string;
  displayLabel: string;
  status: PatientStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface MedicationVariant {
  id: string;
  medicationId: string;
  label: string;
  packSize: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface MedicationStockDelivery {
  id: string;
  medicationId: string;
  receivedAt: Date;
  supplierReference?: string;
  createdAt: Date;
  updatedAt: Date;
  vials?: MedicationStockVial[];
}

export interface MedicationStockVial {
  id: string;
  deliveryId: string;
  variantId: string;
  lotNumber: string;
  expiry: string;
  expiresAt: Date;
  isAvailable: boolean;
  administeredAt?: Date;
  administeredBy?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface Medication {
  id: string;
  name: string;
  description?: string;
  concentration: string;
  unit: string;
  isActive: boolean;
  variants?: MedicationVariant[];
  stockDeliveries?: MedicationStockDelivery[];
  createdAt: Date;
  updatedAt: Date;
}

export interface ProcessStepTemplate {
  id: string;
  templateId: string;
  title: string;
  description?: string;
  order: number;
  createdAt: Date;
}

export interface ProcessTemplate {
  id: string;
  name: string;
  description?: string;
  version: number;
  isActive: boolean;
  medicationId?: string;
  medication?: Medication;
  steps: ProcessStepTemplate[];
  createdAt: Date;
  updatedAt: Date;
}

export type ChecklistStatus = 'DRAFT' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED';

export interface ChecklistRunVialSelection {
  id: string;
  runId: string;
  vialId: string;
  variantId: string;
  deliveryId: string;
  label: string;
  packSize: string;
  lotNumber: string;
  expiry: string;
  expiresAt: Date;
  administeredAt: Date;
  administeredBy: string;
  createdAt: Date;
}

export interface ChecklistRun {
  id: string;
  patientId: string;
  templateId: string;
  templateVersion: number;
  status: ChecklistStatus;
  startedAt?: Date;
  completedAt?: Date;
  clinicianId: string;
  notes?: string;
  patient?: Patient;
  template?: ProcessTemplate;
  steps?: ChecklistRunStep[];
  vialSelections?: ChecklistRunVialSelection[];
  createdAt: Date;
  updatedAt: Date;
}

export interface ChecklistRunStep {
  id: string;
  runId: string;
  title: string;
  description?: string;
  order: number;
  isCompleted: boolean;
  completedAt?: Date;
  completedBy?: string;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuditEvent {
  id: string;
  userId: string;
  action: string;
  resourceType: string;
  resourceId: string;
  checklistRunId?: string;
  checklistRunStepId?: string;
  oldValues?: Record<string, any>;
  newValues?: Record<string, any>;
  ipAddress: string;
  userAgent: string;
  createdAt: Date;
}

// API Response types
export interface ApiResponse<T = any> {
  data: T;
  message: string;
  success: boolean;
}

export interface PaginatedResponse<T> extends ApiResponse<T[]> {
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

// Auth types
export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  user: User;
  token: string;
}

export interface JwtPayload {
  sub: string;
  email: string;
  role: string;
  iat: number;
  exp: number;
}
