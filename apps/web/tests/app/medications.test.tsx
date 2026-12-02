import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import MedicationsPage from '../../src/app/medications/page';
import NewMedicationPage from '../../src/app/medications/new/page';
import EditMedicationPage from '../../src/app/medications/edit/page';
import { getUser, isAuthenticated } from '../../src/lib/auth';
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
const mockedApiRequest = apiRequest as jest.Mock;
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

  it('hides deactivate for non-admin users', async () => {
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

  it('hides variant editing from non-admin users', async () => {
    mockedGetUser.mockReturnValue({
      id: 'user-2',
      role: 'CLINICIAN',
      email: 'c@p.local',
      firstName: 'C',
      lastName: 'U',
    });
    mockedApiRequest.mockResolvedValueOnce({
      id: 'med-1',
      name: 'Preparation H',
      concentration: '10',
      unit: 'vial',
      isActive: true,
      variants: [
        {
          id: 'var-1',
          label: '10 mL vial',
          packSize: '10mL',
          isActive: true,
        },
      ],
      stockDeliveries: [],
      availableVials: [],
    });

    render(<EditMedicationPage />);

    await screen.findByText('10 mL vial');
    expect(
      screen.queryByRole('button', { name: /edit variant/i })
    ).not.toBeInTheDocument();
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
});
