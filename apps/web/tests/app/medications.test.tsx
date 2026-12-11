import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import MedicationsPage from '../../src/app/medications/page';
import NewMedicationPage from '../../src/app/medications/new/page';
import EditMedicationPage from '../../src/app/medications/edit/page';
import { getUser, isAuthenticated, logout } from '../../src/lib/auth';
import { apiRequest } from '../../src/lib/api-client';

jest.mock('next/navigation', () => {
  const push = jest.fn();
  let medicationId: string | null = 'med-1';
  return {
    useRouter: () => ({ push }),
    useSearchParams: () => ({
      get: (key: string) => (key === 'medication' ? medicationId : null),
    }),
    __mockPush: push,
    __setMedicationId: (id: string | null) => {
      medicationId = id;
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

const mockedGetUser = getUser as jest.Mock;
const mockedIsAuthenticated = isAuthenticated as jest.Mock;
const mockedLogout = logout as jest.Mock;
const mockedApiRequest = apiRequest as jest.Mock;
const MockApiError = (
  jest.requireMock('../../src/lib/api-client') as {
    ApiError: new (message: string, status?: number) => Error;
  }
).ApiError;
const mockPush = (
  jest.requireMock('next/navigation') as { __mockPush: jest.Mock }
).__mockPush;
const setMedicationId = (
  jest.requireMock('next/navigation') as {
    __setMedicationId: (id: string | null) => void;
  }
).__setMedicationId;

describe('Medications pages', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedIsAuthenticated.mockReturnValue(true);
    mockedGetUser.mockReturnValue({
      id: 'user-1',
      email: 'admin@phenol.local',
      firstName: 'System',
      lastName: 'Admin',
      role: 'ADMIN',
    });
    setMedicationId('med-1');
  });

  it('lists active medications and allows admin deactivate', async () => {
    mockedApiRequest
      .mockResolvedValueOnce([
        {
          id: 'med-1',
          name: 'Immunoglobulin',
          concentration: '20 g/200 mL',
          unit: 'g',
          description: 'SCIg',
          isActive: true,
          _count: { processTemplates: 2 },
        },
      ])
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce([]);

    render(<MedicationsPage />);

    expect(await screen.findByText('Immunoglobulin')).toBeInTheDocument();
    expect(screen.getByText(/Active templates: 2/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /deactivate/i }));

    await waitFor(() =>
      expect(mockedApiRequest).toHaveBeenCalledWith('/medications/med-1', {
        method: 'DELETE',
      })
    );
  });

  it('hides admin actions for non-admin users', async () => {
    mockedGetUser.mockReturnValue({
      id: 'user-2',
      role: 'CLINICIAN',
      email: 'c@p.local',
      firstName: 'C',
      lastName: 'U',
    });
    mockedApiRequest.mockResolvedValueOnce([
      {
        id: 'med-1',
        name: 'Immunoglobulin',
        concentration: '20 g/200 mL',
        unit: 'g',
        isActive: true,
      },
    ]);

    render(<MedicationsPage />);
    await screen.findByText('Immunoglobulin');
    expect(
      screen.queryByRole('link', { name: /new medication/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /^edit$/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /deactivate/i })
    ).not.toBeInTheDocument();
  });

  it('creates a medication', async () => {
    mockedApiRequest.mockResolvedValueOnce({ id: 'med-2' });

    render(<NewMedicationPage />);

    fireEvent.change(screen.getByLabelText(/^Name$/i), {
      target: { value: 'Epinephrine' },
    });
    fireEvent.change(screen.getByLabelText(/Concentration/i), {
      target: { value: '1 mg/mL' },
    });
    fireEvent.change(screen.getByLabelText(/^Unit$/i), {
      target: { value: 'mg' },
    });
    fireEvent.click(screen.getByRole('button', { name: /create medication/i }));

    await waitFor(() =>
      expect(mockedApiRequest).toHaveBeenCalledWith('/medications', {
        method: 'POST',
        body: {
          name: 'Epinephrine',
          concentration: '1 mg/mL',
          unit: 'mg',
        },
      })
    );
    expect(mockPush).toHaveBeenCalledWith('/medications');
  });

  it('blocks medication creation for non-admin users', async () => {
    mockedGetUser.mockReturnValue({
      id: 'user-2',
      role: 'CLINICIAN',
      email: 'c@p.local',
      firstName: 'C',
      lastName: 'U',
    });

    render(<NewMedicationPage />);

    expect(
      await screen.findByText(/only administrators can add medications/i)
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Name$/i)).not.toBeInTheDocument();
  });

  it('edits a medication', async () => {
    mockedApiRequest
      .mockResolvedValueOnce({
        id: 'med-1',
        name: 'Immunoglobulin',
        description: 'Old',
        concentration: '20 g/200 mL',
        unit: 'g',
        isActive: true,
        variants: [],
      })
      .mockResolvedValueOnce({ id: 'med-1' });

    render(<EditMedicationPage />);

    const nameInput = await screen.findByLabelText(/^Name$/i);
    fireEvent.change(nameInput, { target: { value: 'IVIg' } });
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() =>
      expect(mockedApiRequest).toHaveBeenCalledWith('/medications/med-1', {
        method: 'PUT',
        body: {
          name: 'IVIg',
          concentration: '20 g/200 mL',
          unit: 'g',
          description: 'Old',
        },
      })
    );
    expect(mockPush).toHaveBeenCalledWith('/medications');
  });

  it('corrects a variant label and pack size for existing stock', async () => {
    const variant = {
      id: 'var-1',
      label: '10 g vial',
      packSize: '10g',
      isActive: true,
    };
    const stockVial = {
      id: 'vial-1',
      deliveryId: 'delivery-1',
      variantId: 'var-1',
      lotNumber: 'PH-123Q',
      expiry: '04/2027',
      expiresAt: '2027-04-30T00:00:00.000Z',
      isAvailable: true,
      variant: { id: 'var-1', label: '10 g vial', packSize: '10g' },
    };
    const medication = {
      id: 'med-1',
      name: 'Preparation H',
      concentration: '10',
      unit: 'vial',
      isActive: true,
      variants: [variant],
      stockDeliveries: [],
      availableVials: [stockVial],
    };
    const updatedVariant = {
      ...variant,
      label: '10 mg vial',
      packSize: '10mg',
    };
    const updatedMedication = {
      ...medication,
      variants: [updatedVariant],
      availableVials: [
        {
          ...stockVial,
          variant: { id: 'var-1', label: '10 mg vial', packSize: '10mg' },
        },
      ],
    };
    mockedApiRequest
      .mockResolvedValueOnce(medication)
      .mockResolvedValueOnce(updatedVariant)
      .mockResolvedValueOnce(updatedMedication);

    render(<EditMedicationPage />);

    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Edit variant 10 g vial',
      })
    );
    fireEvent.change(screen.getByLabelText(/variant label/i), {
      target: { value: '10 mg vial' },
    });
    fireEvent.change(screen.getByLabelText(/variant pack size/i), {
      target: { value: '10mg' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save variant/i }));

    await waitFor(() =>
      expect(mockedApiRequest).toHaveBeenCalledWith(
        '/medications/med-1/variants/var-1',
        {
          method: 'PUT',
          body: { label: '10 mg vial', packSize: '10mg' },
        }
      )
    );
    expect(await screen.findByText('10 mg vial')).toBeInTheDocument();
    expect(screen.getAllByText('10 mg vial (10mg)')).toHaveLength(2);
    expect(
      screen.queryByRole('button', { name: /save variant/i })
    ).not.toBeInTheDocument();
  });

  it('blocks medication editing for non-admin users', async () => {
    mockedGetUser.mockReturnValue({
      id: 'user-2',
      role: 'CLINICIAN',
      email: 'c@p.local',
      firstName: 'C',
      lastName: 'U',
    });

    render(<EditMedicationPage />);

    expect(
      await screen.findByText(/only administrators can edit medications/i)
    ).toBeInTheDocument();
    expect(mockedApiRequest).not.toHaveBeenCalled();
    expect(screen.queryByLabelText(/^Name$/i)).not.toBeInTheDocument();
  });

  it('adds variants, records delivery vials, and deactivates a variant', async () => {
    const variant = {
      id: 'var-1',
      label: '10 mL vial',
      packSize: '10mL',
      isActive: true,
    };
    const medication = {
      id: 'med-1',
      name: 'Preparation H',
      concentration: '10g',
      unit: 'vial',
      isActive: true,
      variants: [variant],
      stockDeliveries: [],
      availableVials: [],
    };
    mockedApiRequest
      .mockResolvedValueOnce(medication)
      .mockResolvedValueOnce({ id: 'var-2' })
      .mockResolvedValueOnce(medication)
      .mockResolvedValueOnce({ id: 'delivery-1' })
      .mockResolvedValueOnce(medication)
      .mockResolvedValueOnce({ id: 'var-1' })
      .mockResolvedValueOnce({ ...medication, variants: [] });

    render(<EditMedicationPage />);

    await screen.findByText('10 mL vial');

    fireEvent.change(
      screen.getByPlaceholderText(/Label \(e.g. 10 mL vial\)/i),
      {
        target: { value: '8 mL vial' },
      }
    );
    fireEvent.change(screen.getByPlaceholderText(/Pack size \(e.g. 10mL\)/i), {
      target: { value: '8mL' },
    });
    fireEvent.click(screen.getByRole('button', { name: /add variant/i }));

    await waitFor(() =>
      expect(mockedApiRequest).toHaveBeenCalledWith(
        '/medications/med-1/variants',
        {
          method: 'POST',
          body: { label: '8 mL vial', packSize: '8mL' },
        }
      )
    );

    fireEvent.change(screen.getByLabelText(/Delivery received date/i), {
      target: { value: '2026-01-15' },
    });
    fireEvent.change(screen.getByLabelText(/Supplier reference/i), {
      target: { value: 'DEL-1' },
    });
    fireEvent.change(screen.getByLabelText(/Delivery variant/i), {
      target: { value: 'var-1' },
    });
    fireEvent.change(screen.getByLabelText(/Delivery lot number/i), {
      target: { value: 'PH-123Q' },
    });
    fireEvent.change(screen.getByLabelText(/Delivery expiry/i), {
      target: { value: '04/2027' },
    });
    fireEvent.change(screen.getByLabelText(/Delivery quantity/i), {
      target: { value: '12' },
    });
    fireEvent.click(screen.getByRole('button', { name: /record delivery/i }));

    await waitFor(() =>
      expect(mockedApiRequest).toHaveBeenCalledWith(
        '/medications/med-1/stock-deliveries',
        {
          method: 'POST',
          body: {
            receivedAt: '2026-01-15',
            supplierReference: 'DEL-1',
            vials: [
              {
                variantId: 'var-1',
                lotNumber: 'PH-123Q',
                expiry: '04/2027',
                quantity: 12,
              },
            ],
          },
        }
      )
    );

    fireEvent.click(screen.getByRole('button', { name: /deactivate/i }));

    await waitFor(() =>
      expect(mockedApiRequest).toHaveBeenCalledWith(
        '/medications/med-1/variants/var-1',
        { method: 'DELETE' }
      )
    );
  });

  it('redirects when the medication list load expires', async () => {
    mockedApiRequest.mockRejectedValue(new MockApiError('expired', 401));

    render(<MedicationsPage />);

    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith('/login?expired=1')
    );
  });

  it('redirects unauthenticated visitors and shows list load errors', async () => {
    mockedIsAuthenticated.mockReturnValue(false);
    const first = render(<MedicationsPage />);
    expect(mockPush).toHaveBeenCalledWith('/login');
    first.unmount();

    jest.clearAllMocks();
    mockedIsAuthenticated.mockReturnValue(true);
    mockedGetUser.mockReturnValue(null);
    const second = render(<MedicationsPage />);
    expect(mockedLogout).toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledWith('/login?expired=1');
    second.unmount();

    jest.clearAllMocks();
    mockedIsAuthenticated.mockReturnValue(true);
    mockedGetUser.mockReturnValue({
      id: 'user-1',
      email: 'admin@phenol.local',
      firstName: 'System',
      lastName: 'Admin',
      role: 'ADMIN',
    });
    mockedApiRequest.mockRejectedValue('offline');
    render(<MedicationsPage />);
    expect(
      await screen.findByText('Unable to load medications')
    ).toBeInTheDocument();
  });

  it('handles deactivate 401 and generic errors', async () => {
    const medication = {
      id: 'med-1',
      name: 'Immunoglobulin',
      concentration: '20 g/200 mL',
      unit: 'g',
      isActive: true,
    };
    mockedApiRequest.mockImplementation(
      async (path: string, options?: { method?: string }) => {
        if (path === '/medications' && !options?.method) return [medication];
        if (path === '/medications/med-1' && options?.method === 'DELETE') {
          throw new MockApiError('expired', 401);
        }
        return {};
      }
    );

    const { unmount } = render(<MedicationsPage />);
    fireEvent.click(
      await screen.findByRole('button', { name: /deactivate/i })
    );
    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith('/login?expired=1')
    );
    unmount();

    jest.clearAllMocks();
    mockedApiRequest.mockImplementation(
      async (path: string, options?: { method?: string }) => {
        if (path === '/medications' && !options?.method) return [medication];
        if (path === '/medications/med-1' && options?.method === 'DELETE') {
          throw new Error('offline');
        }
        return {};
      }
    );
    render(<MedicationsPage />);
    fireEvent.click(
      await screen.findByRole('button', { name: /deactivate/i })
    );
    expect(await screen.findByText('offline')).toBeInTheDocument();
  });

  it('validates the create form and handles submit errors', async () => {
    const fill = () => {
      fireEvent.change(screen.getByLabelText(/^Name$/i), {
        target: { value: 'Epinephrine' },
      });
      fireEvent.change(screen.getByLabelText(/Description \(optional\)/i), {
        target: { value: 'Resuscitation drug' },
      });
      fireEvent.change(screen.getByLabelText(/Concentration/i), {
        target: { value: '1 mg/mL' },
      });
      fireEvent.change(screen.getByLabelText(/^Unit$/i), {
        target: { value: 'mg' },
      });
    };

    const submit = () =>
      fireEvent.submit(
        screen
          .getByRole('button', { name: /create medication/i })
          .closest('form') as HTMLFormElement
      );

    const { unmount } = render(<NewMedicationPage />);
    submit();
    expect(
      await screen.findByText(/name, concentration and unit are required/i)
    ).toBeInTheDocument();
    unmount();

    jest.clearAllMocks();
    mockedApiRequest.mockRejectedValue(new MockApiError('expired', 401));
    const second = render(<NewMedicationPage />);
    fill();
    submit();
    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith('/login?expired=1')
    );
    second.unmount();

    jest.clearAllMocks();
    mockedApiRequest.mockReset();
    mockedApiRequest.mockRejectedValue('offline');
    render(<NewMedicationPage />);
    fill();
    submit();
    expect(
      await screen.findByText('Unable to create medication')
    ).toBeInTheDocument();
  });

  it('redirects when loading a medication expires, and reports a missing selection', async () => {
    mockedApiRequest.mockRejectedValue(new MockApiError('expired', 401));
    const { unmount } = render(<EditMedicationPage />);
    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith('/login?expired=1')
    );
    unmount();

    jest.clearAllMocks();
    setMedicationId(null);
    render(<EditMedicationPage />);
    expect(
      await screen.findByText(/no medication selected/i)
    ).toBeInTheDocument();
    expect(mockedApiRequest).not.toHaveBeenCalled();
  });

  it('sends unauthenticated visitors to login and reports generic load errors', async () => {
    mockedIsAuthenticated.mockReturnValue(false);
    const first = render(<EditMedicationPage />);
    expect(mockPush).toHaveBeenCalledWith('/login');
    first.unmount();

    jest.clearAllMocks();
    mockedIsAuthenticated.mockReturnValue(true);
    mockedGetUser.mockReturnValue(null);
    const second = render(<EditMedicationPage />);
    expect(mockedLogout).toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledWith('/login?expired=1');
    second.unmount();

    jest.clearAllMocks();
    mockedIsAuthenticated.mockReturnValue(true);
    mockedGetUser.mockReturnValue({
      id: 'user-1',
      email: 'admin@phenol.local',
      firstName: 'System',
      lastName: 'Admin',
      role: 'ADMIN',
    });
    mockedApiRequest.mockRejectedValue('offline');
    render(<EditMedicationPage />);
    expect(
      await screen.findByText('Unable to load medication')
    ).toBeInTheDocument();
  });

  it('handles medications without optional details and marks a vial unavailable', async () => {
    const bareVial = {
      id: 'vial-1',
      deliveryId: 'delivery-1',
      variantId: 'var-9',
      lotNumber: 'LOT-9',
      expiry: '04/2028',
      isAvailable: true,
    };
    const medication = {
      id: 'med-1',
      name: 'Bare medication',
      concentration: '10',
      unit: 'vial',
      isActive: true,
      stockDeliveries: [
        {
          id: 'delivery-1',
          receivedAt: '2026-01-01',
          supplierReference: null,
          vials: [{ ...bareVial, isAvailable: false }],
        },
      ],
      availableVials: [bareVial],
    };

    mockedApiRequest.mockImplementation(
      async (path: string, options?: { method?: string }) => {
        if (path === '/medications/med-1' && !options?.method) return medication;
        if (path === '/medications/med-1' && options?.method === 'PUT') {
          return {};
        }
        if (
          path === '/medications/med-1/stock-vials/vial-1' &&
          options?.method === 'PUT'
        ) {
          return {};
        }
        return {};
      }
    );

    render(<EditMedicationPage />);
    expect(
      await screen.findByText(/var-9 \(unknown size\)/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/vial LOT-9 04\/2028 \(unavailable\)/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));
    await waitFor(() =>
      expect(mockedApiRequest).toHaveBeenCalledWith('/medications/med-1', {
        method: 'PUT',
        body: {
          name: 'Bare medication',
          concentration: '10',
          unit: 'vial',
          description: undefined,
        },
      })
    );

    fireEvent.change(screen.getByLabelText(/reason for stock correction/i), {
      target: { value: 'Damaged in transit' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: /mark unavailable/i })
    );
    await waitFor(() =>
      expect(mockedApiRequest).toHaveBeenCalledWith(
        '/medications/med-1/stock-vials/vial-1',
        {
          method: 'PUT',
          body: { isAvailable: false, reason: 'Damaged in transit' },
        }
      )
    );
    await waitFor(() =>
      expect(mockedApiRequest).toHaveBeenCalledWith('/medications/med-1')
    );
  });

  it('requires a reason before marking a vial unavailable', async () => {
    mockedApiRequest.mockResolvedValueOnce({
      id: 'med-1',
      name: 'Preparation H',
      concentration: '10',
      unit: 'vial',
      isActive: true,
      variants: [],
      stockDeliveries: [],
      availableVials: [
        {
          id: 'vial-1',
          deliveryId: 'delivery-1',
          variantId: 'var-1',
          lotNumber: 'LOT-1',
          expiry: '04/2027',
          isAvailable: true,
        },
      ],
    });

    render(<EditMedicationPage />);
    fireEvent.click(
      await screen.findByRole('button', { name: /mark unavailable/i })
    );

    expect(
      await screen.findByText(/a reason is required to correct stock/i)
    ).toBeInTheDocument();
    expect(mockedApiRequest).not.toHaveBeenCalledWith(
      '/medications/med-1/stock-vials/vial-1',
      expect.anything()
    );
  });

  it('redirects when updating a variant expires', async () => {
    const variant = {
      id: 'var-1',
      label: '10 mL vial',
      packSize: '10mL',
      isActive: true,
    };
    mockedApiRequest.mockImplementation(
      async (path: string, options?: { method?: string }) => {
        if (path === '/medications/med-1' && !options?.method) {
          return {
            id: 'med-1',
            name: 'Preparation H',
            concentration: '10',
            unit: 'vial',
            isActive: true,
            variants: [variant],
            stockDeliveries: [],
            availableVials: [],
          };
        }
        if (
          path === '/medications/med-1/variants/var-1' &&
          options?.method === 'PUT'
        ) {
          throw new MockApiError('expired', 401);
        }
        return {};
      }
    );

    render(<EditMedicationPage />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Edit variant 10 mL vial' })
    );
    fireEvent.change(screen.getByLabelText(/variant label/i), {
      target: { value: '11 mL vial' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save variant/i }));

    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith('/login?expired=1')
    );
  });

  it('validates the edit form and handles submit 401 and generic errors', async () => {
    const medication = {
      id: 'med-1',
      name: 'Preparation H',
      description: 'Old',
      concentration: '10',
      unit: 'vial',
      isActive: true,
      variants: [],
      stockDeliveries: [],
      availableVials: [],
    };

    mockedApiRequest.mockImplementation(
      async (path: string, options?: { method?: string }) => {
        if (path === '/medications/med-1' && !options?.method) return medication;
        if (path === '/medications/med-1' && options?.method === 'PUT') {
          throw new MockApiError('expired', 401);
        }
        return {};
      }
    );

    const { unmount } = render(<EditMedicationPage />);
    await screen.findByDisplayValue('Preparation H');
    fireEvent.change(screen.getByLabelText(/^Name$/i), {
      target: { value: '' },
    });
    fireEvent.submit(
      screen
        .getByRole('button', { name: /save changes/i })
        .closest('form') as HTMLFormElement
    );
    expect(
      await screen.findByText(/name, concentration and unit are required/i)
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^Name$/i), {
      target: { value: 'Preparation H' },
    });
    fireEvent.change(screen.getByLabelText(/Description \(optional\)/i), {
      target: { value: 'New' },
    });
    fireEvent.change(screen.getByLabelText(/Concentration/i), {
      target: { value: '20' },
    });
    fireEvent.change(screen.getByLabelText(/^Unit$/i), {
      target: { value: 'tube' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));
    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith('/login?expired=1')
    );
    unmount();

    jest.clearAllMocks();
    mockedApiRequest.mockImplementation(
      async (path: string, options?: { method?: string }) => {
        if (path === '/medications/med-1' && !options?.method) return medication;
        if (path === '/medications/med-1' && options?.method === 'PUT') {
          throw new Error('offline');
        }
        return {};
      }
    );
    render(<EditMedicationPage />);
    await screen.findByDisplayValue('Preparation H');
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));
    expect(await screen.findByText('offline')).toBeInTheDocument();
  });

  it('shows a generic add-variant error', async () => {
    mockedApiRequest.mockImplementation(
      async (path: string, options?: { method?: string }) => {
        if (path === '/medications/med-1' && !options?.method) {
          return {
            id: 'med-1',
            name: 'Preparation H',
            concentration: '10',
            unit: 'vial',
            isActive: true,
            variants: [],
            stockDeliveries: [],
            availableVials: [],
          };
        }
        if (path === '/medications/med-1/variants' && options?.method === 'POST') {
          throw new Error('offline');
        }
        return {};
      }
    );

    render(<EditMedicationPage />);
    await screen.findByDisplayValue('Preparation H');
    fireEvent.change(
      screen.getByPlaceholderText(/Label \(e.g. 10 mL vial\)/i),
      { target: { value: '8 mL vial' } }
    );
    fireEvent.change(screen.getByPlaceholderText(/Pack size \(e.g. 10mL\)/i), {
      target: { value: '8mL' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^add variant$/i }));
    expect(await screen.findByText('offline')).toBeInTheDocument();
  });

  it('validates the add-variant form and redirects on a 401', async () => {
    mockedApiRequest.mockImplementation(
      async (path: string, options?: { method?: string }) => {
        if (path === '/medications/med-1' && !options?.method) {
          return {
            id: 'med-1',
            name: 'Preparation H',
            concentration: '10',
            unit: 'vial',
            isActive: true,
            variants: [],
            stockDeliveries: [],
            availableVials: [],
          };
        }
        if (path === '/medications/med-1/variants' && options?.method === 'POST') {
          throw new MockApiError('expired', 401);
        }
        return {};
      }
    );

    render(<EditMedicationPage />);
    await screen.findByDisplayValue('Preparation H');

    fireEvent.click(screen.getByRole('button', { name: /^add variant$/i }));
    expect(
      await screen.findByText(/label and pack size are required/i)
    ).toBeInTheDocument();

    fireEvent.change(
      screen.getByPlaceholderText(/Label \(e.g. 10 mL vial\)/i),
      { target: { value: '8 mL vial' } }
    );
    fireEvent.change(screen.getByPlaceholderText(/Pack size \(e.g. 10mL\)/i), {
      target: { value: '8mL' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^add variant$/i }));

    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith('/login?expired=1')
    );
  });

  it('validates the edit-variant form and reports update errors', async () => {
    const variant = {
      id: 'var-1',
      label: '10 mL vial',
      packSize: '10mL',
      isActive: true,
    };
    mockedApiRequest.mockImplementation(
      async (path: string, options?: { method?: string }) => {
        if (path === '/medications/med-1' && !options?.method) {
          return {
            id: 'med-1',
            name: 'Preparation H',
            concentration: '10',
            unit: 'vial',
            isActive: true,
            variants: [variant],
            stockDeliveries: [],
            availableVials: [],
          };
        }
        if (
          path === '/medications/med-1/variants/var-1' &&
          options?.method === 'PUT'
        ) {
          throw new MockApiError('Pack size rejected', 400);
        }
        return {};
      }
    );

    render(<EditMedicationPage />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Edit variant 10 mL vial' })
    );

    fireEvent.change(screen.getByLabelText(/variant label/i), {
      target: { value: '   ' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save variant/i }));
    expect(
      await screen.findByText(/variant label and pack size are required/i)
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/variant label/i), {
      target: { value: '10 mg vial' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save variant/i }));
    expect(await screen.findByText('Pack size rejected')).toBeInTheDocument();
  });

  it('handles deactivate-variant 401 and generic errors while editing', async () => {
    const variant = {
      id: 'var-1',
      label: '10 mL vial',
      packSize: '10mL',
      isActive: true,
    };
    const medication = {
      id: 'med-1',
      name: 'Preparation H',
      concentration: '10',
      unit: 'vial',
      isActive: true,
      variants: [variant],
      stockDeliveries: [],
      availableVials: [],
    };

    mockedApiRequest.mockImplementation(
      async (path: string, options?: { method?: string }) => {
        if (path === '/medications/med-1' && !options?.method) return medication;
        if (
          path === '/medications/med-1/variants/var-1' &&
          options?.method === 'DELETE'
        ) {
          throw new MockApiError('expired', 401);
        }
        return {};
      }
    );

    const { unmount } = render(<EditMedicationPage />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Edit variant 10 mL vial' })
    );
    fireEvent.click(screen.getByRole('button', { name: /^deactivate$/i }));
    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith('/login?expired=1')
    );
    unmount();

    jest.clearAllMocks();
    mockedApiRequest.mockImplementation(
      async (path: string, options?: { method?: string }) => {
        if (path === '/medications/med-1' && !options?.method) return medication;
        if (
          path === '/medications/med-1/variants/var-1' &&
          options?.method === 'DELETE'
        ) {
          throw new Error('offline');
        }
        return {};
      }
    );
    render(<EditMedicationPage />);
    await screen.findByText('10 mL vial');
    fireEvent.click(screen.getByRole('button', { name: /^deactivate$/i }));
    expect(await screen.findByText('offline')).toBeInTheDocument();
  });

  it('validates the delivery form and handles its errors', async () => {
    const medication = {
      id: 'med-1',
      name: 'Preparation H',
      concentration: '10',
      unit: 'vial',
      isActive: true,
      variants: [
        { id: 'var-1', label: '10 mL vial', packSize: '10mL', isActive: true },
      ],
      stockDeliveries: [],
      availableVials: [],
    };

    mockedApiRequest.mockImplementation(
      async (path: string, options?: { method?: string }) => {
        if (path === '/medications/med-1' && !options?.method) return medication;
        if (
          path === '/medications/med-1/stock-deliveries' &&
          options?.method === 'POST'
        ) {
          throw new MockApiError('expired', 401);
        }
        return {};
      }
    );

    const { unmount } = render(<EditMedicationPage />);
    await screen.findByText('10 mL vial');

    fireEvent.click(screen.getByRole('button', { name: /record delivery/i }));
    expect(
      await screen.findByText(
        /received date, variant, lot, expiry and a positive whole quantity are required/i
      )
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Delivery received date/i), {
      target: { value: '2026-01-15' },
    });
    fireEvent.change(screen.getByLabelText(/Delivery lot number/i), {
      target: { value: 'LOT-1' },
    });
    fireEvent.change(screen.getByLabelText(/Delivery expiry/i), {
      target: { value: '04/2027' },
    });
    fireEvent.click(screen.getByRole('button', { name: /record delivery/i }));

    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith('/login?expired=1')
    );
    unmount();

    jest.clearAllMocks();
    mockedApiRequest.mockImplementation(
      async (path: string, options?: { method?: string }) => {
        if (path === '/medications/med-1' && !options?.method) return medication;
        if (
          path === '/medications/med-1/stock-deliveries' &&
          options?.method === 'POST'
        ) {
          throw 'offline';
        }
        return {};
      }
    );
    render(<EditMedicationPage />);
    await screen.findByText('10 mL vial');
    fireEvent.change(screen.getByLabelText(/Delivery received date/i), {
      target: { value: '2026-01-15' },
    });
    fireEvent.change(screen.getByLabelText(/Delivery lot number/i), {
      target: { value: 'LOT-1' },
    });
    fireEvent.change(screen.getByLabelText(/Delivery expiry/i), {
      target: { value: '04/2027' },
    });
    fireEvent.click(screen.getByRole('button', { name: /record delivery/i }));
    expect(
      await screen.findByText('Unable to record stock delivery')
    ).toBeInTheDocument();
  });

  it('handles vial availability 401 and generic errors', async () => {
    const vial = {
      id: 'vial-1',
      deliveryId: 'delivery-1',
      variantId: 'var-1',
      lotNumber: 'LOT-1',
      expiry: '04/2027',
      isAvailable: true,
      variant: { id: 'var-1', label: '10 mL vial', packSize: '10mL' },
    };
    const medication = {
      id: 'med-1',
      name: 'Preparation H',
      concentration: '10',
      unit: 'vial',
      isActive: true,
      variants: [vial.variant],
      stockDeliveries: [],
      availableVials: [vial],
    };

    mockedApiRequest.mockImplementation(
      async (path: string, options?: { method?: string }) => {
        if (path === '/medications/med-1' && !options?.method) return medication;
        if (
          path === '/medications/med-1/stock-vials/vial-1' &&
          options?.method === 'PUT'
        ) {
          throw new MockApiError('expired', 401);
        }
        return {};
      }
    );

    const { unmount } = render(<EditMedicationPage />);
    await screen.findByRole('button', { name: /mark unavailable/i });
    fireEvent.change(screen.getByLabelText(/reason for stock correction/i), {
      target: { value: 'Damaged in transit' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: /mark unavailable/i })
    );
    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith('/login?expired=1')
    );
    unmount();

    jest.clearAllMocks();
    mockedApiRequest.mockImplementation(
      async (path: string, options?: { method?: string }) => {
        if (path === '/medications/med-1' && !options?.method) return medication;
        if (
          path === '/medications/med-1/stock-vials/vial-1' &&
          options?.method === 'PUT'
        ) {
          throw new Error('offline');
        }
        return {};
      }
    );
    render(<EditMedicationPage />);
    await screen.findByRole('button', { name: /mark unavailable/i });
    fireEvent.change(screen.getByLabelText(/reason for stock correction/i), {
      target: { value: 'Damaged in transit' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: /mark unavailable/i })
    );
    expect(await screen.findByText('offline')).toBeInTheDocument();
  });

  it('renders delivery counts, supplier references and unavailable vials', async () => {
    mockedApiRequest.mockResolvedValueOnce({
      id: 'med-1',
      name: 'Preparation H',
      concentration: '10',
      unit: 'vial',
      isActive: true,
      variants: [
        { id: 'var-1', label: '10 mL vial', packSize: '10mL', isActive: true },
      ],
      stockDeliveries: [
        {
          id: 'del-1',
          receivedAt: '2026-01-15T00:00:00.000Z',
          supplierReference: 'DEL-1',
          vials: [
            {
              id: 'vial-1',
              deliveryId: 'del-1',
              variantId: 'var-1',
              lotNumber: 'LOT-1',
              expiry: '04/2027',
              isAvailable: true,
              variant: { id: 'var-1', label: '10 mL vial', packSize: '10mL' },
            },
          ],
        },
        {
          id: 'del-2',
          receivedAt: '2026-02-15T00:00:00.000Z',
          supplierReference: null,
          vials: [
            {
              id: 'vial-2',
              deliveryId: 'del-2',
              variantId: 'var-1',
              lotNumber: 'LOT-2',
              expiry: '06/2027',
              isAvailable: false,
              variant: { id: 'var-1', label: '10 mL vial', packSize: '10mL' },
            },
            {
              id: 'vial-3',
              deliveryId: 'del-2',
              variantId: 'var-1',
              lotNumber: 'LOT-3',
              expiry: '06/2027',
              isAvailable: true,
              variant: { id: 'var-1', label: '10 mL vial', packSize: '10mL' },
            },
          ],
        },
      ],
      availableVials: [],
    });

    render(<EditMedicationPage />);

    expect(await screen.findByText('1 vial')).toBeInTheDocument();
    expect(screen.getByText('2 vials')).toBeInTheDocument();
    expect(screen.getByText(/supplier ref: DEL-1/i)).toBeInTheDocument();
    expect(screen.getByText(/LOT-2 06\/2027 \(unavailable\)/i)).toBeInTheDocument();
    expect(
      screen.getByText(/no available vials in stock/i)
    ).toBeInTheDocument();
  });
});
