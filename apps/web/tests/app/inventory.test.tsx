import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import InventoryPage from '../../src/app/inventory/page';
import { getUser, isAuthenticated } from '../../src/lib/auth';
import { apiRequest } from '../../src/lib/api-client';

jest.mock('next/navigation', () => {
  const push = jest.fn();
  return {
    useRouter: () => ({ push }),
    __mockPush: push,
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

const clinician = {
  id: 'user-1',
  email: 'clinician@phenol.local',
  firstName: 'Test',
  lastName: 'Clinician',
  role: 'CLINICIAN',
};

const inventory = {
  consumables: [
    {
      id: 'consumable-1',
      name: 'Alcohol swab',
      description: 'Single-use wipe',
      stockCount: 100,
      isActive: true,
      trackingMode: 'DISCRETE',
      isInUse: false,
    },
    {
      id: 'consumable-2',
      name: 'Glucose gel',
      description: null,
      stockCount: 1,
      isActive: true,
      trackingMode: 'CONTINUOUS',
      isInUse: true,
    },
  ],
  medications: [
    {
      id: 'medication-1',
      name: 'Immunoglobulin',
      description: 'SCIG infusion',
      concentration: '10g',
      unit: 'vial',
      variants: [
        { id: 'variant-1', label: '10 mL vial', packSize: '10mL', isActive: true },
      ],
      availableVialCount: 1,
      vials: [
        {
          id: 'vial-1',
          variantId: 'variant-1',
          variantLabel: '10 mL vial',
          packSize: '10mL',
          lotNumber: 'PH-123Q',
          expiry: '04/2027',
          expiresAt: '2027-04-01T00:00:00.000Z',
          isAvailable: true,
          deliveryId: 'delivery-1',
          receivedAt: '2026-01-15T00:00:00.000Z',
          supplierReference: 'DEL-1',
        },
        {
          id: 'vial-2',
          variantId: 'variant-1',
          variantLabel: '10 mL vial',
          packSize: '10mL',
          lotNumber: 'PH-156K',
          expiry: '06/2027',
          expiresAt: '2027-06-01T00:00:00.000Z',
          isAvailable: false,
          deliveryId: 'delivery-1',
          receivedAt: '2026-01-15T00:00:00.000Z',
          supplierReference: 'DEL-1',
        },
      ],
    },
  ],
};

describe('inventory page', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    mockedIsAuthenticated.mockReturnValue(true);
    mockedGetUser.mockReturnValue(clinician);
    mockedApiRequest.mockImplementation(
      async (path: string, options?: { method?: string; body?: unknown }) => {
        if (path === '/inventory' && !options?.method) return inventory;
        if (
          path === '/consumables/consumable-1/stock' &&
          options?.method === 'PUT'
        ) {
          return {};
        }
        if (
          path === '/medications/medication-1/stock-vials/vial-1' &&
          options?.method === 'PUT'
        ) {
          return {};
        }
        return {};
      }
    );
  });

  it('lists consumables and medication stock with available counts', async () => {
    render(<InventoryPage />);

    expect(await screen.findByText('Alcohol swab')).toBeInTheDocument();
    expect(screen.getByText('Glucose gel')).toBeInTheDocument();
    expect(screen.getByText('Immunoglobulin')).toBeInTheDocument();
    expect(screen.getByText(/1 of 2 vials available/i)).toBeInTheDocument();
    expect(mockedApiRequest).toHaveBeenCalledWith('/inventory');
  });

  it('corrects a consumable stock count with a reason', async () => {
    render(<InventoryPage />);
    await screen.findByText('Alcohol swab');

    fireEvent.change(screen.getByLabelText(/stock count for alcohol swab/i), {
      target: { value: '72' },
    });
    fireEvent.change(screen.getByLabelText(/reason for alcohol swab/i), {
      target: { value: 'Physical count' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: /save alcohol swab stock/i })
    );

    await waitFor(() =>
      expect(mockedApiRequest).toHaveBeenCalledWith(
        '/consumables/consumable-1/stock',
        {
          method: 'PUT',
          body: { stockCount: 72, reason: 'Physical count' },
        }
      )
    );
    expect(
      await screen.findByText(/stock for alcohol swab corrected/i)
    ).toBeInTheDocument();
  });

  it('requires a reason before correcting a stock count', async () => {
    render(<InventoryPage />);
    await screen.findByText('Alcohol swab');

    fireEvent.change(screen.getByLabelText(/stock count for alcohol swab/i), {
      target: { value: '72' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: /save alcohol swab stock/i })
    );

    expect(
      await screen.findByText(/a reason is required to correct stock/i)
    ).toBeInTheDocument();
    expect(mockedApiRequest).not.toHaveBeenCalledWith(
      '/consumables/consumable-1/stock',
      expect.anything()
    );
  });

  it('marks a medication vial unavailable with a reason', async () => {
    render(<InventoryPage />);
    await screen.findByText('Immunoglobulin');

    fireEvent.change(
      screen.getByLabelText(/reason for vial ph-123q of immunoglobulin/i),
      { target: { value: 'Damaged during stock take' } }
    );
    fireEvent.click(
      screen.getByRole('button', {
        name: /mark vial ph-123q of immunoglobulin unavailable/i,
      })
    );

    await waitFor(() =>
      expect(mockedApiRequest).toHaveBeenCalledWith(
        '/medications/medication-1/stock-vials/vial-1',
        {
          method: 'PUT',
          body: {
            isAvailable: false,
            reason: 'Damaged during stock take',
          },
        }
      )
    );
    expect(
      await screen.findByText(/vial ph-123q marked unavailable/i)
    ).toBeInTheDocument();
  });

  it('shows empty and error states', async () => {
    mockedApiRequest.mockResolvedValueOnce({
      consumables: [],
      medications: [],
    });

    const { unmount } = render(<InventoryPage />);
    expect(
      await screen.findByText(/no active consumables found/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/no active medications found/i)
    ).toBeInTheDocument();
    unmount();

    jest.clearAllMocks();
    mockedApiRequest.mockRejectedValue(new Error('Inventory unavailable'));
    render(<InventoryPage />);
    expect(
      await screen.findByText('Inventory unavailable')
    ).toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();
  });
});
