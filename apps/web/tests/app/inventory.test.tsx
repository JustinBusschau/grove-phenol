import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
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
        {
          id: 'variant-1',
          label: '10 mL vial',
          packSize: '10mL',
          isActive: true,
        },
      ],
      availableVialCount: 2,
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
          lotNumber: 'PH-123Q',
          expiry: '04/2027',
          expiresAt: '2027-04-01T00:00:00.000Z',
          isAvailable: true,
          deliveryId: 'delivery-1',
          receivedAt: '2026-01-15T00:00:00.000Z',
          supplierReference: 'DEL-1',
        },
        {
          id: 'vial-3',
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
        if (path.startsWith('/consumables/') && options?.method === 'PUT') {
          return {};
        }
        if (path.startsWith('/medications/') && options?.method === 'PUT') {
          return {};
        }
        return {};
      }
    );
  });

  it('lists consumables and grouped medication stock without visible controls', async () => {
    render(<InventoryPage />);

    expect(await screen.findByText('Alcohol swab')).toBeInTheDocument();
    expect(screen.getByText('Single-use wipe')).toBeInTheDocument();
    expect(screen.getByText('100')).toBeInTheDocument();
    expect(screen.getByText('Glucose gel')).toBeInTheDocument();
    expect(screen.getByText('1 in use')).toBeInTheDocument();

    expect(screen.getByText('Immunoglobulin')).toBeInTheDocument();
    expect(screen.getByText('SCIG infusion')).toBeInTheDocument();
    expect(screen.getAllByText('10 mL vial (10mL)')).toHaveLength(2);
    expect(
      screen.getByText(/lot ph-123q, expiry 04\/2027/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/lot ph-156k, expiry 06\/2027/i)
    ).toBeInTheDocument();
    const fullLot = screen.getByText(/lot ph-123q, expiry 04\/2027/i).closest('li');
    expect(fullLot).not.toBeNull();
    expect(within(fullLot as HTMLElement).getByText('2')).toBeInTheDocument();
    expect(
      within(fullLot as HTMLElement).getByText('available')
    ).toBeInTheDocument();

    const usedLot = screen.getByText(/lot ph-156k, expiry 06\/2027/i).closest('li');
    expect(usedLot).not.toBeNull();
    expect(within(usedLot as HTMLElement).getByText('0')).toBeInTheDocument();
    expect(
      within(usedLot as HTMLElement).getByText('available of 1')
    ).toBeInTheDocument();

    expect(
      screen.queryByLabelText(/stock count for alcohol swab/i)
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /save stock/i })
    ).not.toBeInTheDocument();
    expect(mockedApiRequest).toHaveBeenCalledWith('/inventory');
  });

  it('reveals and hides the consumable editor from the pencil button', async () => {
    render(<InventoryPage />);
    await screen.findByText('Alcohol swab');

    fireEvent.click(
      screen.getByRole('button', { name: /correct stock for alcohol swab/i })
    );

    expect(
      screen.getByLabelText(/stock count for alcohol swab/i)
    ).toHaveValue(100);

    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));

    expect(
      screen.queryByLabelText(/stock count for alcohol swab/i)
    ).not.toBeInTheDocument();
  });

  it('corrects a consumable stock count with a reason', async () => {
    render(<InventoryPage />);
    await screen.findByText('Alcohol swab');

    fireEvent.click(
      screen.getByRole('button', { name: /correct stock for alcohol swab/i })
    );
    fireEvent.change(screen.getByLabelText(/stock count for alcohol swab/i), {
      target: { value: '72' },
    });
    fireEvent.change(
      screen.getByLabelText(/reason for correcting alcohol swab/i),
      { target: { value: 'Physical count' } }
    );
    fireEvent.click(screen.getByRole('button', { name: /save stock/i }));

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

  it('requires a reason before correcting stock', async () => {
    render(<InventoryPage />);
    await screen.findByText('Alcohol swab');

    fireEvent.click(
      screen.getByRole('button', { name: /correct stock for alcohol swab/i })
    );
    fireEvent.change(screen.getByLabelText(/stock count for alcohol swab/i), {
      target: { value: '72' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save stock/i }));

    expect(
      await screen.findByText(/a reason is required to correct stock/i)
    ).toBeInTheDocument();
    expect(mockedApiRequest).not.toHaveBeenCalledWith(
      '/consumables/consumable-1/stock',
      expect.anything()
    );
  });

  it('records whether a continuous consumable is in use', async () => {
    render(<InventoryPage />);
    await screen.findByText('Glucose gel');

    fireEvent.click(
      screen.getByRole('button', { name: /correct stock for glucose gel/i })
    );
    const inUse = screen.getByLabelText(/one unit in use/i);
    expect(inUse).toBeChecked();
    fireEvent.click(inUse);
    fireEvent.change(
      screen.getByLabelText(/reason for correcting glucose gel/i),
      { target: { value: 'Opened a new tube' } }
    );
    fireEvent.click(screen.getByRole('button', { name: /save stock/i }));

    await waitFor(() =>
      expect(mockedApiRequest).toHaveBeenCalledWith(
        '/consumables/consumable-2/stock',
        {
          method: 'PUT',
          body: {
            stockCount: 1,
            isInUse: false,
            reason: 'Opened a new tube',
          },
        }
      )
    );
  });

  it('reduces a medication lot count by marking the right vials unavailable', async () => {
    render(<InventoryPage />);
    await screen.findByText('Immunoglobulin');

    fireEvent.click(
      screen.getByRole('button', {
        name: /correct stock for immunoglobulin lot ph-123q/i,
      })
    );
    const stock = screen.getByLabelText(
      /stock count for immunoglobulin lot ph-123q/i
    );
    expect(stock).toHaveValue(2);
    fireEvent.change(stock, { target: { value: '1' } });
    fireEvent.change(
      screen.getByLabelText(/reason for correcting immunoglobulin lot ph-123q/i),
      { target: { value: 'One vial damaged' } }
    );
    fireEvent.click(screen.getByRole('button', { name: /save stock/i }));

    await waitFor(() =>
      expect(mockedApiRequest).toHaveBeenCalledWith(
        '/medications/medication-1/stock-vials/vial-2',
        {
          method: 'PUT',
          body: { isAvailable: false, reason: 'One vial damaged' },
        }
      )
    );
    expect(
      await screen.findByText(
        /stock for immunoglobulin lot ph-123q corrected/i
      )
    ).toBeInTheDocument();
  });

  it('increases a medication lot count by marking an unavailable vial available', async () => {
    render(<InventoryPage />);
    await screen.findByText('Immunoglobulin');

    fireEvent.click(
      screen.getByRole('button', {
        name: /correct stock for immunoglobulin lot ph-156k/i,
      })
    );
    fireEvent.change(
      screen.getByLabelText(/stock count for immunoglobulin lot ph-156k/i),
      { target: { value: '1' } }
    );
    fireEvent.change(
      screen.getByLabelText(/reason for correcting immunoglobulin lot ph-156k/i),
      { target: { value: 'Found during stock take' } }
    );
    fireEvent.click(screen.getByRole('button', { name: /save stock/i }));

    await waitFor(() =>
      expect(mockedApiRequest).toHaveBeenCalledWith(
        '/medications/medication-1/stock-vials/vial-3',
        {
          method: 'PUT',
          body: { isAvailable: true, reason: 'Found during stock take' },
        }
      )
    );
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
