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

  it('adds, updates and deactivates a medication variant', async () => {
    const variant = {
      id: 'var-1',
      label: '5 mL vial',
      packSize: '5mL',
      lotNumber: 'LOT-1',
      expiry: '2027-06-30',
      stockCount: 5,
      isActive: true,
    };
    mockedApiRequest
      .mockResolvedValueOnce({
        id: 'med-1',
        name: 'Epinephrine',
        concentration: '1 mg/mL',
        unit: 'mg',
        isActive: true,
        variants: [variant],
      })
      .mockResolvedValueOnce({ id: 'var-2' }) // create variant
      .mockResolvedValueOnce({
        id: 'med-1',
        name: 'Epinephrine',
        concentration: '1 mg/mL',
        unit: 'mg',
        isActive: true,
        variants: [variant],
      })
      .mockResolvedValueOnce({ id: 'var-1' }) // update variant
      .mockResolvedValueOnce({
        id: 'med-1',
        name: 'Epinephrine',
        concentration: '1 mg/mL',
        unit: 'mg',
        isActive: true,
        variants: [variant],
      })
      .mockResolvedValueOnce({}) // deactivate
      .mockResolvedValueOnce({
        id: 'med-1',
        name: 'Epinephrine',
        concentration: '1 mg/mL',
        unit: 'mg',
        isActive: true,
        variants: [],
      });

    render(<EditMedicationPage />);

    await screen.findByDisplayValue('5 mL vial');

    fireEvent.change(screen.getByPlaceholderText(/Label \(e.g. 5 mL vial\)/i), {
      target: { value: '3 mL vial' },
    });
    fireEvent.change(screen.getByPlaceholderText(/Pack size \(e.g. 5mL\)/i), {
      target: { value: '3mL' },
    });
    fireEvent.change(screen.getByPlaceholderText(/Lot number/i), {
      target: { value: 'LOT-2' },
    });
    fireEvent.change(
      screen.getByPlaceholderText(/Expiry \(e.g. 2027-06-30\)/i),
      {
        target: { value: '2028-01-01' },
      }
    );
    fireEvent.change(screen.getByPlaceholderText(/Stock count/i), {
      target: { value: '3' },
    });
    fireEvent.click(screen.getByRole('button', { name: /add variant/i }));

    await waitFor(() =>
      expect(mockedApiRequest).toHaveBeenCalledWith(
        '/medications/med-1/variants',
        {
          method: 'POST',
          body: {
            label: '3 mL vial',
            packSize: '3mL',
            lotNumber: 'LOT-2',
            expiry: '2028-01-01',
            stockCount: 3,
          },
        }
      )
    );

    fireEvent.change(screen.getByLabelText('Stock count for var-1'), {
      target: { value: '10' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save variant/i }));

    await waitFor(() =>
      expect(mockedApiRequest).toHaveBeenCalledWith(
        '/medications/med-1/variants/var-1',
        {
          method: 'PUT',
          body: {
            label: '5 mL vial',
            packSize: '5mL',
            lotNumber: 'LOT-1',
            expiry: '2027-06-30',
            stockCount: 10,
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
