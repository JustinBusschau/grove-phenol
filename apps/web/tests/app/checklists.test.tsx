import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import ChecklistsPage from '../../src/app/checklists/page';
import NewChecklistPage from '../../src/app/checklists/new/page';
import ChecklistDetailPage from '../../src/app/checklists/detail/page';
import { getUser, isAuthenticated, logout } from '../../src/lib/auth';
import { apiRequest } from '../../src/lib/api-client';

jest.mock('next/navigation', () => {
  const push = jest.fn();
  let checklistId: string | null = 'checklist-1';

  return {
    useRouter: () => ({ push }),
    useSearchParams: () => ({
      get: (key: string) => (key === 'checklist' ? checklistId : null),
    }),
    __mockPush: push,
    __setChecklistId: (id: string | null) => {
      checklistId = id;
    },
  };
});

jest.mock('../../src/lib/auth', () => ({
  getUser: jest.fn(),
  isAuthenticated: jest.fn(),
  logout: jest.fn(),
  SESSION_EXPIRED_PATH: '/login?expired=1',
}));

jest.mock('../../src/lib/api-client', () => {
  class ApiError extends Error {
    status?: number;

    constructor(message: string, status?: number) {
      super(message);
      this.status = status;
    }
  }

  return { ApiError, apiRequest: jest.fn() };
});

const MockApiError = (
  jest.requireMock('../../src/lib/api-client') as unknown as {
    ApiError: new (message: string, status?: number) => Error;
  }
).ApiError;

const navigationMock = jest.requireMock('next/navigation') as unknown as {
  __mockPush: jest.Mock;
  __setChecklistId: (id: string | null) => void;
};
const mockPush = navigationMock.__mockPush;
const mockedGetUser = getUser as jest.MockedFunction<typeof getUser>;
const mockedIsAuthenticated = isAuthenticated as jest.MockedFunction<
  typeof isAuthenticated
>;
const mockedLogout = logout as jest.MockedFunction<typeof logout>;
const mockedApiRequest = apiRequest as unknown as jest.Mock;

const user = {
  id: 'user-1',
  email: 'clinician@phenol.local',
  firstName: 'Test',
  lastName: 'Clinician',
  role: 'CLINICIAN',
};

const patient = {
  id: 'patient-1',
  reference: 'PT-ABC123',
  displayLabel: 'JustinB',
  status: 'ACTIVE',
};

const secondPatient = {
  id: 'patient-2',
  reference: 'PT-XYZ789',
  displayLabel: 'AdaL',
  status: 'ACTIVE',
};

const template = {
  id: 'template-1',
  name: 'Immunoglobulin infusion',
  description: 'Standard protocol',
  version: 2,
  isActive: true,
  medication: {
    id: 'med-1',
    name: 'Immunoglobulin',
    concentration: '10g',
    unit: 'vial',
  },
  steps: [
    {
      id: 'template-step-1',
      title: 'Confirm patient reference',
      order: 1,
    },
  ],
};

const activeChecklist = {
  id: 'checklist-1',
  patient,
  template,
  status: 'ACTIVE' as const,
  createdAt: '2026-11-30T09:00:00.000Z',
};

const draftChecklist = {
  id: 'checklist-2',
  patient: secondPatient,
  template,
  status: 'DRAFT' as const,
  createdAt: '2026-11-30T09:30:00.000Z',
};

const detailChecklist = {
  id: 'checklist-1',
  patient,
  template,
  status: 'DRAFT' as const,
  createdAt: '2026-11-30T09:00:00.000Z',
  notes: 'Prepare according to local protocol.',
  extraConsumablesChecked: false,
  extraConsumablesReason: null,
  consumables: [],
  clinician: { firstName: 'Test', lastName: 'Clinician' },
  steps: [
    {
      id: 'step-1',
      title: 'Record baseline observations',
      order: 1,
      isCompleted: false,
      fields: [
        { id: 'field-1', label: 'Temperature', order: 1 },
        { id: 'field-2', label: 'Blood pressure', order: 2 },
      ],
    },
  ],
  auditEvents: [
    {
      id: 'audit-1',
      action: 'CREATE_CHECKLIST',
      resourceType: 'ChecklistRun',
      resourceId: 'checklist-1',
      createdAt: '2026-11-30T09:00:00.000Z',
      user: { firstName: 'Test', lastName: 'Clinician' },
      ipAddress: '203.0.113.4',
    },
  ],
};

const defaultApiImplementation = async (path: string) => {
  if (path === '/patients?status=ACTIVE') return [patient, secondPatient];
  if (path === '/process-templates') return [template];
  if (path === '/checklists') return [activeChecklist, draftChecklist];
  if (path === '/checklists/checklist-1') return detailChecklist;
  if (path === '/medications') return [template.medication];
  return {};
};

describe('checklist pages', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    navigationMock.__setChecklistId('checklist-1');
    mockedIsAuthenticated.mockReturnValue(true);
    mockedGetUser.mockReturnValue(user);
    mockedApiRequest.mockImplementation(defaultApiImplementation);
  });

  describe('ChecklistsPage', () => {
    it('redirects unauthenticated visitors to login', () => {
      mockedIsAuthenticated.mockReturnValue(false);

      render(<ChecklistsPage />);

      expect(mockPush).toHaveBeenCalledWith('/login');
      expect(mockedApiRequest).not.toHaveBeenCalled();
    });

    it('clears inconsistent auth state', () => {
      mockedGetUser.mockReturnValue(null);

      render(<ChecklistsPage />);

      expect(mockedLogout).toHaveBeenCalled();
      expect(mockPush).toHaveBeenCalledWith('/login?expired=1');
      expect(mockedApiRequest).not.toHaveBeenCalled();
    });

    it('lists runs with patient, template and detail links', async () => {
      render(<ChecklistsPage />);

      expect(await screen.findByText('JustinB')).toBeInTheDocument();
      expect(screen.getByText('PT-ABC123')).toBeInTheDocument();
      expect(screen.getByText('AdaL')).toBeInTheDocument();
      expect(screen.getByText('PT-XYZ789')).toBeInTheDocument();
      expect(
        screen.getAllByText(/immunoglobulin infusion \(v2\)/i)
      ).toHaveLength(2);
      expect(screen.getAllByRole('link', { name: /view/i })[0]).toHaveAttribute(
        'href',
        '/checklists/detail?checklist=checklist-1'
      );
    });

    it('shows empty states when there are no runs', async () => {
      mockedApiRequest.mockResolvedValue([]);

      render(<ChecklistsPage />);

      expect(
        await screen.findByText(/no active checklists found/i)
      ).toBeInTheDocument();
      expect(
        screen.getByText(/no completed or cancelled/i)
      ).toBeInTheDocument();
    });

    it('redirects on 401 during load', async () => {
      mockedApiRequest.mockRejectedValue(new MockApiError('expired', 401));

      render(<ChecklistsPage />);

      await waitFor(() =>
        expect(mockPush).toHaveBeenCalledWith('/login?expired=1')
      );
    });

    it('shows permission and generic load errors', async () => {
      mockedApiRequest.mockRejectedValueOnce(
        new MockApiError('No permission', 403)
      );

      const { unmount } = render(<ChecklistsPage />);
      expect(await screen.findByText('No permission')).toBeInTheDocument();
      unmount();

      mockedApiRequest.mockRejectedValueOnce(new Error('offline'));
      render(<ChecklistsPage />);
      expect(await screen.findByText('offline')).toBeInTheDocument();
    });

    it('uses a fallback message for non-Error load failures', async () => {
      mockedApiRequest.mockRejectedValue('offline');

      render(<ChecklistsPage />);

      expect(
        await screen.findByText('Unable to load checklists')
      ).toBeInTheDocument();
    });
  });

  describe('NewChecklistPage', () => {
    it('redirects unauthenticated visitors and inconsistent auth state', () => {
      mockedIsAuthenticated.mockReturnValue(false);
      const { unmount } = render(<NewChecklistPage />);
      expect(mockPush).toHaveBeenCalledWith('/login');
      unmount();

      jest.clearAllMocks();
      mockedIsAuthenticated.mockReturnValue(true);
      mockedGetUser.mockReturnValue(null);
      render(<NewChecklistPage />);
      expect(mockedLogout).toHaveBeenCalled();
      expect(mockPush).toHaveBeenCalledWith('/login?expired=1');
    });

    it('redirects on a 401 while loading options or creating a run', async () => {
      mockedApiRequest.mockRejectedValue(new MockApiError('expired', 401));
      const { unmount } = render(<NewChecklistPage />);
      await waitFor(() =>
        expect(mockPush).toHaveBeenCalledWith('/login?expired=1')
      );
      unmount();

      jest.clearAllMocks();
      mockedApiRequest.mockImplementation(
        async (path: string, options?: { method?: string }) => {
          if (path === '/patients?status=ACTIVE') return [patient];
          if (path === '/process-templates') return [template];
          if (path === '/checklists' && options?.method === 'POST') {
            throw new MockApiError('expired', 401);
          }
          return {};
        }
      );
      render(<NewChecklistPage />);
      await screen.findByText(/justinb \(pt-abc123\)/i);
      fireEvent.click(screen.getByLabelText(/justinb \(pt-abc123\)/i));
      fireEvent.change(screen.getByLabelText(/process template/i), {
        target: { value: 'template-1' },
      });
      fireEvent.click(
        screen.getByRole('button', { name: /create checklist/i })
      );
      await waitFor(() =>
        expect(mockPush).toHaveBeenCalledWith('/login?expired=1')
      );
    });

    it('filters patients by display label or reference and never asks for a raw reference', async () => {      render(<NewChecklistPage />);
      await screen.findByText(/justinb \(pt-abc123\)/i);

      expect(screen.queryByLabelText(/patient reference/i)).toBeNull();

      fireEvent.change(screen.getByLabelText(/find a patient/i), {
        target: { value: 'xyz' },
      });

      expect(screen.queryByText(/justinb \(pt-abc123\)/i)).toBeNull();
      expect(screen.getByText(/adal \(pt-xyz789\)/i)).toBeInTheDocument();
    });

    it('shows links when there are no active patients or templates', async () => {
      mockedApiRequest.mockImplementation(async (path: string) => {
        if (path === '/patients?status=ACTIVE') return [];
        if (path === '/process-templates') return [];
        return {};
      });

      render(<NewChecklistPage />);

      expect(
        await screen.findByRole('link', { name: /create a patient/i })
      ).toHaveAttribute('href', '/patients/new');
      expect(
        screen.getByRole('link', { name: /create a process template/i })
      ).toHaveAttribute('href', '/process-templates/new');
    });

    it('requires an existing patient and template before posting', async () => {
      render(<NewChecklistPage />);
      await screen.findByText(/justinb \(pt-abc123\)/i);

      fireEvent.click(
        screen.getByRole('button', { name: /create checklist/i })
      );
      expect(
        await screen.findByText(/select an existing patient/i)
      ).toBeInTheDocument();
      expect(mockedApiRequest).not.toHaveBeenCalledWith(
        '/checklists',
        expect.anything()
      );

      fireEvent.click(screen.getByLabelText(/justinb \(pt-abc123\)/i));
      fireEvent.click(
        screen.getByRole('button', { name: /create checklist/i })
      );
      expect(
        await screen.findByText(/select an existing process template/i)
      ).toBeInTheDocument();
      expect(mockedApiRequest).not.toHaveBeenCalledWith(
        '/checklists',
        expect.anything()
      );
    });

    it('creates a run with patientId, templateId and optional notes', async () => {
      mockedApiRequest.mockImplementation(async (path: string, options?) => {
        if (path === '/patients?status=ACTIVE') return [patient, secondPatient];
        if (path === '/process-templates') return [template];
        if (path === '/checklists' && options?.method === 'POST') {
          return { id: 'checklist-1' };
        }
        return {};
      });

      render(<NewChecklistPage />);
      await screen.findByText(/justinb \(pt-abc123\)/i);

      fireEvent.click(screen.getByLabelText(/justinb \(pt-abc123\)/i));
      fireEvent.change(screen.getByLabelText(/process template/i), {
        target: { value: 'template-1' },
      });
      fireEvent.change(screen.getByLabelText(/notes \(optional\)/i), {
        target: { value: '  Prepare carefully  ' },
      });
      fireEvent.click(
        screen.getByRole('button', { name: /create checklist/i })
      );

      await waitFor(() =>
        expect(mockPush).toHaveBeenCalledWith(
          '/checklists/detail?checklist=checklist-1'
        )
      );
      expect(mockedApiRequest).toHaveBeenCalledWith('/checklists', {
        method: 'POST',
        body: {
          patientId: 'patient-1',
          templateId: 'template-1',
          notes: 'Prepare carefully',
        },
      });
    });

    it('creates a run without optional notes and handles create errors', async () => {
      render(<NewChecklistPage />);
      await screen.findByText(/justinb \(pt-abc123\)/i);

      fireEvent.click(screen.getByLabelText(/adal \(pt-xyz789\)/i));
      fireEvent.change(screen.getByLabelText(/process template/i), {
        target: { value: 'template-1' },
      });
      fireEvent.click(
        screen.getByRole('button', { name: /create checklist/i })
      );

      await waitFor(() =>
        expect(mockedApiRequest).toHaveBeenCalledWith('/checklists', {
          method: 'POST',
          body: { patientId: 'patient-2', templateId: 'template-1' },
        })
      );

      mockedApiRequest.mockImplementation(async (path: string, options?) => {
        if (path === '/patients?status=ACTIVE') return [patient];
        if (path === '/process-templates') return [template];
        if (path === '/checklists' && options?.method === 'POST') {
          throw new MockApiError('Not allowed', 403);
        }
        return {};
      });

      render(<NewChecklistPage />);
      await screen.findByText(/justinb \(pt-abc123\)/i);
      fireEvent.click(screen.getByLabelText(/justinb \(pt-abc123\)/i));
      fireEvent.change(screen.getByLabelText(/process template/i), {
        target: { value: 'template-1' },
      });
      fireEvent.click(
        screen.getByRole('button', { name: /create checklist/i })
      );

      expect(await screen.findByText('Not allowed')).toBeInTheDocument();
    });
  });

  describe('ChecklistDetailPage', () => {
    it('redirects unauthenticated visitors and inconsistent auth state', () => {
      mockedIsAuthenticated.mockReturnValue(false);
      const { unmount } = render(<ChecklistDetailPage />);
      expect(mockPush).toHaveBeenCalledWith('/login');
      unmount();

      jest.clearAllMocks();
      mockedIsAuthenticated.mockReturnValue(true);
      mockedGetUser.mockReturnValue(null);
      render(<ChecklistDetailPage />);
      expect(mockedLogout).toHaveBeenCalled();
      expect(mockPush).toHaveBeenCalledWith('/login?expired=1');
    });

    it('warns when no checklist is selected', () => {
      navigationMock.__setChecklistId(null);

      render(<ChecklistDetailPage />);

      expect(
        screen.getByText(/no checklist was selected/i)
      ).toBeInTheDocument();
      expect(mockedApiRequest).not.toHaveBeenCalled();
    });

    it('shows patient, template, clinician, steps and audit events without IP addresses', async () => {
      render(<ChecklistDetailPage />);

      expect(await screen.findByText('JustinB')).toBeInTheDocument();
      expect(screen.getByText('PT-ABC123')).toBeInTheDocument();
      expect(
        screen.getByText('Immunoglobulin infusion (v2)')
      ).toBeInTheDocument();
      expect(screen.getByText('Test Clinician')).toBeInTheDocument();
      expect(
        screen.getByText('Record baseline observations')
      ).toBeInTheDocument();
      expect(screen.getByText('CREATE_CHECKLIST')).toBeInTheDocument();
      expect(screen.queryByText('203.0.113.4')).toBeNull();
      expect(
        screen.getByRole('button', { name: /start checklist/i })
      ).toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: /complete step/i })
      ).not.toBeInTheDocument();
    });

    it('completes a step and then the checklist', async () => {
      let stepCompleted = false;
      mockedApiRequest.mockImplementation(
        async (path: string, options?: { method?: string }) => {
          if (
            path === '/checklists/checklist-1/steps/step-1/complete' &&
            options?.method === 'PUT'
          ) {
            stepCompleted = true;
            return {};
          }
          if (
            path === '/checklists/checklist-1/complete' &&
            options?.method === 'PUT'
          ) {
            return {};
          }
          if (path === '/checklists/checklist-1') {
            return {
              ...detailChecklist,
              status: 'ACTIVE',
              steps: detailChecklist.steps.map((step) => ({
                ...step,
                isCompleted: stepCompleted,
              })),
            };
          }
          return {};
        }
      );

      render(<ChecklistDetailPage />);

      fireEvent.click(
        await screen.findByRole('button', { name: /complete step/i })
      );

      await waitFor(() =>
        expect(mockedApiRequest).toHaveBeenCalledWith(
          '/checklists/checklist-1/steps/step-1/complete',
          { method: 'PUT', body: {} }
        )
      );
      const completeButton = await screen.findByRole('button', {
        name: /complete checklist/i,
      });
      expect(completeButton).toBeEnabled();

      fireEvent.click(completeButton);
      await waitFor(() =>
        expect(mockedApiRequest).toHaveBeenCalledWith(
          '/checklists/checklist-1/complete',
          { method: 'PUT' }
        )
      );
    });

    it('records optional step fields when completing a step', async () => {
      let stepCompleted = false;
      mockedApiRequest.mockImplementation(
        async (path: string, options?: { method?: string }) => {
          if (
            path === '/checklists/checklist-1/steps/step-1/complete' &&
            options?.method === 'PUT'
          ) {
            stepCompleted = true;
            return {};
          }
          if (path === '/checklists/checklist-1') {
            return {
              ...detailChecklist,
              status: 'ACTIVE',
              steps: detailChecklist.steps.map((step) => ({
                ...step,
                isCompleted: stepCompleted,
                fields: step.fields?.map((field) => ({
                  ...field,
                  value:
                    stepCompleted && field.id === 'field-1' ? '37.2 C' : null,
                })),
              })),
            };
          }
          return {};
        }
      );

      render(<ChecklistDetailPage />);

      fireEvent.change(await screen.findByLabelText('Temperature'), {
        target: { value: '37.2 C' },
      });
      fireEvent.click(screen.getByRole('button', { name: /complete step/i }));

      await waitFor(() =>
        expect(mockedApiRequest).toHaveBeenCalledWith(
          '/checklists/checklist-1/steps/step-1/complete',
          {
            method: 'PUT',
            body: { fieldValues: [{ fieldId: 'field-1', value: '37.2 C' }] },
          }
        )
      );
      expect(await screen.findByText('37.2 C')).toBeInTheDocument();
      expect(screen.getByText('Not recorded')).toBeInTheDocument();
    });

    it('cancels a draft checklist', async () => {
      render(<ChecklistDetailPage />);

      fireEvent.click(
        await screen.findByRole('button', { name: /cancel checklist/i })
      );

      await waitFor(() =>
        expect(mockedApiRequest).toHaveBeenCalledWith(
          '/checklists/checklist-1/cancel',
          { method: 'PUT' }
        )
      );
    });

    it('handles load and action errors', async () => {
      mockedApiRequest.mockRejectedValueOnce(new MockApiError('Denied', 403));
      const { unmount } = render(<ChecklistDetailPage />);
      expect(await screen.findByText('Denied')).toBeInTheDocument();
      unmount();

      jest.clearAllMocks();
      mockedApiRequest.mockImplementation(
        async (_path: string, options?: { method?: string }) => {
          if (options?.method === 'PUT') throw new Error('offline');
          return detailChecklist;
        }
      );

      render(<ChecklistDetailPage />);
      fireEvent.click(
        await screen.findByRole('button', { name: /start checklist/i })
      );

      expect(await screen.findByText('offline')).toBeInTheDocument();
    });

    it('records medication administration for active runs with available vials', async () => {
      let administered = false;
      const selection = {
        id: 'sel-1',
        vialId: 'vial-1',
        variantId: 'var-1',
        deliveryId: 'delivery-1',
        label: '5 mL vial',
        packSize: '5mL',
        lotNumber: 'LOT-1',
        expiry: '2027-06-30',
        expiresAt: '2027-06-30T00:00:00.000Z',
        administeredAt: '2026-01-02T10:00:00.000Z',
        administeredBy: 'user-1',
      };
      mockedApiRequest.mockImplementation(
        async (path: string, options?: { method?: string }) => {
          if (path === '/checklists/checklist-1' && !options?.method)
            return {
              ...detailChecklist,
              status: 'ACTIVE',
              steps: [{ ...detailChecklist.steps[0], isCompleted: true }],
              template: {
                ...detailChecklist.template,
                medication: {
                  id: 'med-1',
                  name: 'Epinephrine',
                  concentration: '1 mg/mL',
                  unit: 'mg',
                },
              },
              vialSelections: administered ? [selection] : [],
            };
          if (path === '/medications/med-1' && !options?.method)
            return {
              id: 'med-1',
              availableVials: administered
                ? []
                : [
                    {
                      id: 'vial-1',
                      deliveryId: 'delivery-1',
                      variantId: 'var-1',
                      lotNumber: 'LOT-1',
                      expiry: '2027-06-30',
                      expiresAt: '2027-06-30T00:00:00.000Z',
                      isAvailable: true,
                      variant: {
                        id: 'var-1',
                        label: '5 mL vial',
                        packSize: '5mL',
                      },
                      delivery: { id: 'delivery-1', receivedAt: '2026-01-01' },
                    },
                  ],
            };
          if (
            path === '/checklists/checklist-1/administer' &&
            options?.method === 'POST'
          ) {
            administered = true;
            return {};
          }
          return {};
        }
      );

      render(<ChecklistDetailPage />);

      expect(
        await screen.findByText(/Medication Administration/i)
      ).toBeInTheDocument();
      fireEvent.change(await screen.findByLabelText(/Medication 1/i), {
        target: { value: 'var-1:LOT-1' },
      });
      fireEvent.click(
        screen.getByRole('button', { name: /record administration/i })
      );

      await waitFor(() =>
        expect(mockedApiRequest).toHaveBeenCalledWith(
          '/checklists/checklist-1/administer',
          {
            method: 'POST',
            body: { selections: [{ vialId: 'vial-1' }] },
          }
        )
      );
      expect(
        await screen.findByText(/Medication administration recorded/i)
      ).toBeInTheDocument();
      expect(
        await screen.findByText(/Recorded administrations/i)
      ).toBeInTheDocument();
      expect(screen.getAllByText(/LOT-1/).length).toBeGreaterThan(0);
    });

    it('requires the extra-consumables check and records quantities with a reason', async () => {
      let extrasRecorded = false;
      const runConsumable = {
        id: 'run-consumable-1',
        consumableId: 'consumable-1',
        name: 'Alcohol swab',
        plannedQuantity: 3,
        extraQuantity: 0,
        order: 1,
        stepOrder: 1,
        trackingMode: 'DISCRETE',
        enoughForAnotherTreatment: null,
        unitConsumed: false,
      };
      mockedApiRequest.mockImplementation(
        async (path: string, options?: { method?: string; body?: unknown }) => {
          if (path === '/checklists/checklist-1' && !options?.method) {
            return {
              ...detailChecklist,
              status: 'ACTIVE',
              steps: [{ ...detailChecklist.steps[0], isCompleted: true }],
              extraConsumablesChecked: extrasRecorded,
              extraConsumablesReason: extrasRecorded
                ? 'Dropped needle while preparing syringe'
                : null,
              consumables: [
                {
                  ...runConsumable,
                  extraQuantity: extrasRecorded ? 2 : 0,
                },
              ],
            };
          }
          if (
            path === '/checklists/checklist-1/consumables/extra' &&
            options?.method === 'PUT'
          ) {
            extrasRecorded = true;
            return {};
          }
          return {};
        }
      );

      render(<ChecklistDetailPage />);

      expect(await screen.findByText('Alcohol swab')).toBeInTheDocument();
      expect(
        screen.getByText('Step 1: Record baseline observations')
      ).toBeInTheDocument();
      const completeButton = screen.getByRole('button', {
        name: /complete checklist/i,
      });
      expect(completeButton).toBeDisabled();
      expect(
        screen.getByText(/record whether any extra consumables were used/i)
      ).toBeInTheDocument();

      fireEvent.click(screen.getByRole('radio', { name: /^no$/i }));
      expect(
        screen.getByRole('button', { name: /record consumables check/i })
      ).toBeEnabled();

      fireEvent.click(screen.getByRole('radio', { name: /^yes$/i }));
      expect(
        screen.getByRole('button', { name: /record consumables check/i })
      ).toBeDisabled();

      fireEvent.change(screen.getByLabelText(/extra alcohol swab used/i), {
        target: { value: '2' },
      });
      fireEvent.change(
        screen.getByLabelText(/reason for the extra consumables/i),
        {
          target: { value: 'Dropped needle while preparing syringe' },
        }
      );
      fireEvent.click(
        screen.getByRole('button', { name: /record consumables check/i })
      );

      await waitFor(() =>
        expect(mockedApiRequest).toHaveBeenCalledWith(
          '/checklists/checklist-1/consumables/extra',
          {
            method: 'PUT',
            body: {
              usedExtras: true,
              extraQuantities: [
                { consumableId: 'consumable-1', quantity: 2 },
              ],
              reason: 'Dropped needle while preparing syringe',
            },
          }
        )
      );

      await waitFor(() =>
        expect(
          screen.getByRole('button', { name: /complete checklist/i })
        ).toBeEnabled()
      );
    });

    const discreteRunConsumable = {
      id: 'run-consumable-1',
      consumableId: 'consumable-1',
      name: 'Alcohol swab',
      plannedQuantity: 3,
      extraQuantity: 0,
      order: 1,
      stepOrder: 1,
      trackingMode: 'DISCRETE',
      enoughForAnotherTreatment: null,
      unitConsumed: false,
    };

    const continuousRunConsumable = {
      id: 'run-consumable-2',
      consumableId: 'consumable-2',
      name: 'Infusion tape',
      plannedQuantity: 1,
      extraQuantity: 0,
      order: 2,
      stepOrder: 1,
      trackingMode: 'CONTINUOUS',
      enoughForAnotherTreatment: null,
      consumable: {
        id: 'consumable-2',
        stockCount: 2,
        isInUse: false,
        trackingMode: 'CONTINUOUS',
        isActive: true,
      },
    };

    it('renders every consumable group with continuous supply context', async () => {
      mockedApiRequest.mockImplementation(
        async (path: string, options?: { method?: string }) => {
          if (path === '/checklists/checklist-1' && !options?.method) {
            return {
              ...detailChecklist,
              status: 'ACTIVE',
              clinician: { firstName: '', lastName: '' },
              template: { ...template, medication: null },
              extraConsumablesChecked: true,
              extraConsumablesReason: 'Two extra swabs used',
              steps: [
                {
                  id: 'step-1',
                  title: 'Prepare tray',
                  order: 1,
                  isCompleted: true,
                  fields: [],
                },
                {
                  id: 'step-2',
                  title: 'Give infusion',
                  order: 2,
                  isCompleted: false,
                },
              ],
              consumables: [
                { ...discreteRunConsumable },
                {
                  ...continuousRunConsumable,
                  enoughForAnotherTreatment: true,
                  consumable: {
                    id: 'consumable-2',
                    stockCount: 1,
                    isInUse: true,
                    trackingMode: 'CONTINUOUS',
                    isActive: true,
                  },
                },
                {
                  ...continuousRunConsumable,
                  id: 'run-consumable-3',
                  consumableId: 'consumable-3',
                  name: 'Emollient cream',
                  order: 3,
                  stepOrder: null,
                  enoughForAnotherTreatment: false,
                  unitConsumed: true,
                  consumable: {
                    id: 'consumable-3',
                    stockCount: 2,
                    isInUse: false,
                    trackingMode: 'CONTINUOUS',
                    isActive: true,
                  },
                },
                {
                  ...continuousRunConsumable,
                  id: 'run-consumable-5',
                  consumableId: 'consumable-5',
                  name: 'Barrier cream',
                  order: 5,
                  stepOrder: 1,
                  enoughForAnotherTreatment: false,
                  unitConsumed: false,
                  consumable: {
                    id: 'consumable-5',
                    stockCount: 1,
                    isInUse: false,
                    trackingMode: 'CONTINUOUS',
                    isActive: true,
                  },
                },
                {
                  ...continuousRunConsumable,
                  id: 'run-consumable-4',
                  consumableId: 'consumable-4',
                  name: 'Sterile gloves',
                  order: 4,
                  stepOrder: 9,
                  enoughForAnotherTreatment: null,
                  consumable: undefined,
                },
              ],
              auditEvents: [
                {
                  id: 'audit-2',
                  action: 'UPDATE_CHECKLIST',
                  resourceType: 'ChecklistRun',
                  resourceId: 'checklist-1',
                  createdAt: '2026-11-30T10:00:00.000Z',
                },
              ],
            };
          }
          return {};
        }
      );

      render(<ChecklistDetailPage />);

      expect(await screen.findByText('Prepare tray')).toBeInTheDocument();
      expect(screen.getAllByText('Unknown').length).toBeGreaterThan(0);
      expect(screen.getByText('Step 1: Prepare tray')).toBeInTheDocument();
      expect(
        screen.getByText('Consumables for a step no longer on this run')
      ).toBeInTheDocument();
      expect(screen.getByText('Not linked to a step')).toBeInTheDocument();
      expect(screen.getByText(/Infusion tape \(continuous supply\)/i)).toBeInTheDocument();
      expect(
        screen.getByText(/You have 1 unit on hand, with 1 currently in use/i)
      ).toBeInTheDocument();
      expect(
        screen.getByText(/Enough for another treatment: Yes/i)
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          /Enough for another treatment: No \(in-use unit marked depleted\)/i
        )
      ).toBeInTheDocument();
      expect(
        screen.getAllByText(/Enough for another treatment: No/i).length
      ).toBeGreaterThan(1);
      expect(
        screen.getByText('Extra consumables recorded: Two extra swabs used')
      ).toBeInTheDocument();
      expect(
        screen.queryByText(/medication administration/i)
      ).not.toBeInTheDocument();
    });

    it('summarises recorded consumables checks without a reason', async () => {
      mockedApiRequest.mockImplementation(
        async (path: string, options?: { method?: string }) => {
          if (path === '/checklists/checklist-1' && !options?.method) {
            return {
              ...detailChecklist,
              status: 'ACTIVE',
              steps: [{ ...detailChecklist.steps[0], isCompleted: true }],
              extraConsumablesChecked: true,
              extraConsumablesReason: null,
              consumables: [{ ...discreteRunConsumable }],
            };
          }
          return {};
        }
      );

      const first = render(<ChecklistDetailPage />);
      expect(
        await screen.findByText('No extra discrete consumables were used.')
      ).toBeInTheDocument();
      first.unmount();

      jest.clearAllMocks();
      mockedApiRequest.mockImplementation(
        async (path: string, options?: { method?: string }) => {
          if (path === '/checklists/checklist-1' && !options?.method) {
            return {
              ...detailChecklist,
              status: 'ACTIVE',
              steps: [{ ...detailChecklist.steps[0], isCompleted: true }],
              extraConsumablesChecked: true,
              extraConsumablesReason: null,
              consumables: [{ ...continuousRunConsumable }],
            };
          }
          return {};
        }
      );

      render(<ChecklistDetailPage />);
      expect(
        await screen.findByText(
          'End-of-treatment consumables check recorded.'
        )
      ).toBeInTheDocument();
    });

    it('renders a run without steps', async () => {
      mockedApiRequest.mockImplementation(
        async (path: string, options?: { method?: string }) => {
          if (path === '/checklists/checklist-1' && !options?.method) {
            return {
              ...detailChecklist,
              status: 'ACTIVE',
              steps: [],
              consumables: [],
            };
          }
          return {};
        }
      );

      render(<ChecklistDetailPage />);

      expect(
        await screen.findByText(/no steps are available/i)
      ).toBeInTheDocument();
    });

    it('groups stock vials by lot and expiry and records one vial per row', async () => {
      const makeVial = (overrides: Record<string, unknown>) => ({
        deliveryId: 'delivery-1',
        expiresAt: '2027-01-01T00:00:00.000Z',
        isAvailable: true,
        delivery: { id: 'delivery-1', receivedAt: '2026-01-01' },
        ...overrides,
      });
      const a1 = makeVial({
        id: 'vial-a1',
        variantId: 'var-1',
        lotNumber: 'LOT-B',
        expiry: '2027-06-30',
        variant: { id: 'var-1', label: '5 mL vial', packSize: '5mL' },
      });
      const a2 = makeVial({
        id: 'vial-a2',
        variantId: 'var-1',
        lotNumber: 'LOT-B',
        expiry: '2027-06-30',
        variant: { id: 'var-1', label: '5 mL vial', packSize: '5mL' },
      });
      const b1 = makeVial({
        id: 'vial-b1',
        variantId: 'var-2',
        lotNumber: 'LOT-A',
        expiry: '2027-01-31',
        variant: { id: 'var-2', label: '10 mL vial', packSize: '10mL' },
      });
      const c1 = makeVial({
        id: 'vial-c1',
        variantId: 'var-3',
        lotNumber: 'LOT-C',
        expiry: '2026-12-31',
      });
      let administered = false;

      mockedApiRequest.mockImplementation(
        async (path: string, options?: { method?: string }) => {
          if (path === '/checklists/checklist-1' && !options?.method) {
            return {
              ...detailChecklist,
              status: 'ACTIVE',
              steps: [{ ...detailChecklist.steps[0], isCompleted: true }],
              vialSelections: [],
            };
          }
          if (path === '/medications/med-1' && !options?.method) {
            return {
              id: 'med-1',
              availableVials: administered ? [] : [a1, a2, b1, c1],
            };
          }
          if (
            path === '/checklists/checklist-1/administer' &&
            options?.method === 'POST'
          ) {
            administered = true;
            return {};
          }
          return {};
        }
      );

      render(<ChecklistDetailPage />);

      expect(
        await screen.findByText(/Medication Administration/i)
      ).toBeInTheDocument();
      const select = await screen.findByLabelText('Medication 1');
      expect(
        screen.getByRole('option', {
          name: /5 mL vial \(5mL\), lot LOT-B, expiry 2027-06-30 \(2 available\)/i,
        })
      ).toBeInTheDocument();
      expect(
        screen.getByRole('option', {
          name: /Stock vial \(unknown size\), lot LOT-C, expiry 2026-12-31 \(1 available\)/i,
        })
      ).toBeInTheDocument();
      const options = within(select)
        .getAllByRole('option')
        .map((option) => option.textContent ?? '');
      expect(options[1]).toContain('LOT-C');
      expect(options[2]).toContain('LOT-A');
      expect(options[3]).toContain('LOT-B');

      fireEvent.change(select, { target: { value: 'var-1:LOT-B' } });
      fireEvent.click(
        screen.getByRole('button', { name: /add another medication/i })
      );
      fireEvent.change(screen.getByLabelText('Medication 2'), {
        target: { value: 'var-1:LOT-B' },
      });
      fireEvent.click(
        screen.getByRole('button', { name: /record administration/i })
      );

      await waitFor(() =>
        expect(mockedApiRequest).toHaveBeenCalledWith(
          '/checklists/checklist-1/administer',
          {
            method: 'POST',
            body: { selections: [{ vialId: 'vial-a1' }, { vialId: 'vial-a2' }] },
          }
        )
      );
      expect(
        await screen.findByText(/Medication administration recorded/i)
      ).toBeInTheDocument();
    });

    it('validates medication selections before recording administration', async () => {
      const available = [
        {
          id: 'vial-1',
          variantId: 'var-1',
          lotNumber: 'LOT-1',
          expiry: '2027-01-01',
          isAvailable: true,
          variant: { id: 'var-1', label: '5 mL vial', packSize: '5mL' },
        },
      ];
      mockedApiRequest.mockImplementation(
        async (path: string, options?: { method?: string }) => {
          if (path === '/checklists/checklist-1' && !options?.method) {
            return {
              ...detailChecklist,
              status: 'ACTIVE',
              steps: [{ ...detailChecklist.steps[0], isCompleted: true }],
            };
          }
          if (path === '/medications/med-1' && !options?.method) {
            return { id: 'med-1', availableVials: available };
          }
          return {};
        }
      );

      render(<ChecklistDetailPage />);

      const form = (
        await screen.findByLabelText('Medication 1')
      ).closest('form') as HTMLFormElement;
      fireEvent.submit(form);
      expect(
        await screen.findByText(
          'Select at least one medication lot and pack size.'
        )
      ).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText('Medication 1'), {
        target: { value: 'var-1:LOT-1' },
      });
      fireEvent.click(
        screen.getByRole('button', { name: /add another medication/i })
      );
      fireEvent.change(screen.getByLabelText('Medication 2'), {
        target: { value: 'var-1:LOT-1' },
      });
      fireEvent.click(
        screen.getByRole('button', { name: /record administration/i })
      );
      expect(
        await screen.findByText(
          /Only 1 vial\(s\) of 5 mL vial \(5mL\) lot LOT-1 are available/i
        )
      ).toBeInTheDocument();

      fireEvent.click(screen.getAllByRole('button', { name: /remove/i })[1]);
      expect(
        screen.queryByLabelText('Medication 2')
      ).not.toBeInTheDocument();
    });

    it('shows no vials when the medication fetch fails', async () => {
      mockedApiRequest.mockImplementation(
        async (path: string, options?: { method?: string }) => {
          if (path === '/checklists/checklist-1' && !options?.method) {
            return {
              ...detailChecklist,
              status: 'ACTIVE',
              steps: [{ ...detailChecklist.steps[0], isCompleted: true }],
            };
          }
          if (path === '/medications/med-1' && !options?.method) {
            throw new Error('medication unavailable');
          }
          return {};
        }
      );

      render(<ChecklistDetailPage />);

      expect(
        await screen.findByText(/No available vials are in stock/i)
      ).toBeInTheDocument();
    });

    it('completes a step that declares no fields', async () => {
      mockedApiRequest.mockImplementation(
        async (path: string, options?: { method?: string }) => {
          if (path === '/checklists/checklist-1' && !options?.method) {
            return {
              ...detailChecklist,
              status: 'ACTIVE',
              steps: [
                {
                  id: 'step-1',
                  title: 'No fields here',
                  order: 1,
                  isCompleted: false,
                },
              ],
            };
          }
          if (
            path === '/checklists/checklist-1/steps/step-1/complete' &&
            options?.method === 'PUT'
          ) {
            return {};
          }
          return {};
        }
      );

      render(<ChecklistDetailPage />);

      fireEvent.click(
        await screen.findByRole('button', { name: /complete step/i })
      );

      await waitFor(() =>
        expect(mockedApiRequest).toHaveBeenCalledWith(
          '/checklists/checklist-1/steps/step-1/complete',
          { method: 'PUT', body: {} }
        )
      );
    });

    it('validates continuous and extra consumable checks before recording', async () => {
      let extrasRecorded = false;
      mockedApiRequest.mockImplementation(
        async (path: string, options?: { method?: string }) => {
          if (path === '/checklists/checklist-1' && !options?.method) {
            return {
              ...detailChecklist,
              status: 'ACTIVE',
              steps: [{ ...detailChecklist.steps[0], isCompleted: true }],
              extraConsumablesChecked: extrasRecorded,
              extraConsumablesReason: extrasRecorded
                ? 'Extra supplies used'
                : null,
              consumables: [
                {
                  ...discreteRunConsumable,
                  extraQuantity: extrasRecorded ? 2 : 0,
                },
                {
                  ...continuousRunConsumable,
                  enoughForAnotherTreatment: extrasRecorded ? true : null,
                },
              ],
            };
          }
          if (
            path === '/checklists/checklist-1/consumables/extra' &&
            options?.method === 'PUT'
          ) {
            extrasRecorded = true;
            return {};
          }
          return {};
        }
      );

      render(<ChecklistDetailPage />);
      await screen.findByText('Alcohol swab');
      const form = screen
        .getByRole('button', { name: /record consumables check/i })
        .closest('form') as HTMLFormElement;
      const discreteGroup = within(
        screen.getByRole('group', {
          name: /were any additional consumables used/i,
        })
      );
      const continuousGroup = within(
        screen.getByRole('group', { name: /continuous supplies/i })
      );

      fireEvent.submit(form);
      expect(
        await screen.findByText(
          'Record whether any extra consumables were used.'
        )
      ).toBeInTheDocument();

      fireEvent.click(discreteGroup.getByRole('radio', { name: /^yes$/i }));
      fireEvent.submit(form);
      expect(
        await screen.findByText(
          /Record whether there is enough Infusion tape for another treatment/i
        )
      ).toBeInTheDocument();

      fireEvent.click(continuousGroup.getByRole('radio', { name: /^yes$/i }));
      fireEvent.submit(form);
      expect(
        await screen.findByText(
          /Record at least one extra consumable quantity/i
        )
      ).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText(/extra alcohol swab used/i), {
        target: { value: '1.5' },
      });
      fireEvent.submit(form);
      expect(
        await screen.findByText(
          /Extra quantities must be whole numbers of 0 or more/i
        )
      ).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText(/extra alcohol swab used/i), {
        target: { value: '2' },
      });
      fireEvent.submit(form);
      expect(
        await screen.findByText(
          /A reason is required when extra consumables were used/i
        )
      ).toBeInTheDocument();

      fireEvent.change(
        screen.getByLabelText(/reason for the extra consumables/i),
        { target: { value: 'Extra supplies used' } }
      );
      fireEvent.click(continuousGroup.getByRole('radio', { name: /^no$/i }));
      fireEvent.click(continuousGroup.getByRole('radio', { name: /^yes$/i }));
      fireEvent.submit(form);

      await waitFor(() =>
        expect(mockedApiRequest).toHaveBeenCalledWith(
          '/checklists/checklist-1/consumables/extra',
          {
            method: 'PUT',
            body: {
              usedExtras: true,
              extraQuantities: [{ consumableId: 'consumable-1', quantity: 2 }],
              reason: 'Extra supplies used',
              continuousChecks: [
                {
                  consumableId: 'consumable-2',
                  enoughForAnotherTreatment: true,
                },
              ],
            },
          }
        )
      );
      expect(
        await screen.findByText('Consumables check recorded.')
      ).toBeInTheDocument();
    });

    it('handles consumables check 401s and generic errors', async () => {
      mockedApiRequest.mockImplementation(
        async (path: string, options?: { method?: string }) => {
          if (path === '/checklists/checklist-1' && !options?.method) {
            return {
              ...detailChecklist,
              status: 'ACTIVE',
              steps: [{ ...detailChecklist.steps[0], isCompleted: true }],
              consumables: [{ ...discreteRunConsumable }],
            };
          }
          if (
            path === '/checklists/checklist-1/consumables/extra' &&
            options?.method === 'PUT'
          ) {
            throw new MockApiError('expired', 401);
          }
          return {};
        }
      );

      const first = render(<ChecklistDetailPage />);
      await screen.findByText('Alcohol swab');
      fireEvent.click(screen.getByRole('radio', { name: /^no$/i }));
      fireEvent.click(
        screen.getByRole('button', { name: /record consumables check/i })
      );
      await waitFor(() =>
        expect(mockPush).toHaveBeenCalledWith('/login?expired=1')
      );
      first.unmount();

      jest.clearAllMocks();
      mockedApiRequest.mockImplementation(
        async (path: string, options?: { method?: string }) => {
          if (path === '/checklists/checklist-1' && !options?.method) {
            return {
              ...detailChecklist,
              status: 'ACTIVE',
              steps: [{ ...detailChecklist.steps[0], isCompleted: true }],
              consumables: [{ ...discreteRunConsumable }],
            };
          }
          if (
            path === '/checklists/checklist-1/consumables/extra' &&
            options?.method === 'PUT'
          ) {
            throw 'offline';
          }
          return {};
        }
      );

      render(<ChecklistDetailPage />);
      await screen.findByText('Alcohol swab');
      fireEvent.click(screen.getByRole('radio', { name: /^no$/i }));
      fireEvent.click(
        screen.getByRole('button', { name: /record consumables check/i })
      );
      expect(
        await screen.findByText('Unable to record consumables check')
      ).toBeInTheDocument();
    });

    it('redirects when the checklist load expires', async () => {
      mockedApiRequest.mockRejectedValue(new MockApiError('expired', 401));

      render(<ChecklistDetailPage />);

      await waitFor(() =>
        expect(mockPush).toHaveBeenCalledWith('/login?expired=1')
      );
    });

    it('redirects when an action expires', async () => {
      mockedApiRequest.mockImplementation(
        async (path: string, options?: { method?: string }) => {
          if (path === '/checklists/checklist-1' && !options?.method) {
            return detailChecklist;
          }
          if (
            path === '/checklists/checklist-1/start' &&
            options?.method === 'PUT'
          ) {
            throw new MockApiError('expired', 401);
          }
          return {};
        }
      );

      render(<ChecklistDetailPage />);
      fireEvent.click(
        await screen.findByRole('button', { name: /start checklist/i })
      );

      await waitFor(() =>
        expect(mockPush).toHaveBeenCalledWith('/login?expired=1')
      );
    });

    it('handles administration 401s and generic errors', async () => {
      const available = [
        {
          id: 'vial-1',
          variantId: 'var-1',
          lotNumber: 'LOT-1',
          expiry: '2027-01-01',
          isAvailable: true,
          variant: { id: 'var-1', label: '5 mL vial', packSize: '5mL' },
        },
      ];
      const activeRun = {
        ...detailChecklist,
        status: 'ACTIVE',
        steps: [{ ...detailChecklist.steps[0], isCompleted: true }],
      };

      mockedApiRequest.mockImplementation(
        async (path: string, options?: { method?: string }) => {
          if (path === '/checklists/checklist-1' && !options?.method) {
            return activeRun;
          }
          if (path === '/medications/med-1' && !options?.method) {
            return { id: 'med-1', availableVials: available };
          }
          if (
            path === '/checklists/checklist-1/administer' &&
            options?.method === 'POST'
          ) {
            throw new MockApiError('expired', 401);
          }
          return {};
        }
      );

      const first = render(<ChecklistDetailPage />);
      fireEvent.change(await screen.findByLabelText('Medication 1'), {
        target: { value: 'var-1:LOT-1' },
      });
      fireEvent.click(
        screen.getByRole('button', { name: /record administration/i })
      );
      await waitFor(() =>
        expect(mockPush).toHaveBeenCalledWith('/login?expired=1')
      );
      first.unmount();

      jest.clearAllMocks();
      mockedApiRequest.mockImplementation(
        async (path: string, options?: { method?: string }) => {
          if (path === '/checklists/checklist-1' && !options?.method) {
            return activeRun;
          }
          if (path === '/medications/med-1' && !options?.method) {
            return { id: 'med-1', availableVials: available };
          }
          if (
            path === '/checklists/checklist-1/administer' &&
            options?.method === 'POST'
          ) {
            throw 'offline';
          }
          return {};
        }
      );

      render(<ChecklistDetailPage />);
      fireEvent.change(await screen.findByLabelText('Medication 1'), {
        target: { value: 'var-1:LOT-1' },
      });
      fireEvent.click(
        screen.getByRole('button', { name: /record administration/i })
      );
      expect(
        await screen.findByText('Unable to record medication administration')
      ).toBeInTheDocument();
    });
  });
});
