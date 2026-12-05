import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ConsumablesPage from '../../src/app/consumables/page';
import NewConsumablePage from '../../src/app/consumables/new/page';
import EditConsumablePage from '../../src/app/consumables/edit/page';
import { getUser, isAuthenticated, logout } from '../../src/lib/auth';
import { apiRequest } from '../../src/lib/api-client';

jest.mock('next/navigation', () => {
  const push = jest.fn();
  let consumableId: string | null = 'con-1';
  return {
    useRouter: () => ({ push }),
    useSearchParams: () => ({
      get: (key: string) => (key === 'consumable' ? consumableId : null),
    }),
    __mockPush: push,
    __setConsumableId: (id: string | null) => {
      consumableId = id;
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
const navigationMock = jest.requireMock('next/navigation') as {
  __mockPush: jest.Mock;
  __setConsumableId: (id: string | null) => void;
};
const mockPush = navigationMock.__mockPush;

const admin = {
  id: 'user-1',
  email: 'admin@phenol.local',
  firstName: 'System',
  lastName: 'Admin',
  role: 'ADMIN',
};

const clinician = {
  id: 'user-2',
  email: 'clinician@phenol.local',
  firstName: 'Test',
  lastName: 'Clinician',
  role: 'CLINICIAN',
};

const consumable = {
  id: 'con-1',
  name: 'Alcohol swab',
  description: 'Single-use wipe',
  stockCount: 100,
  isActive: true,
  trackingMode: 'DISCRETE',
  isInUse: false,
};

describe('consumables pages', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    navigationMock.__setConsumableId('con-1');
    mockedIsAuthenticated.mockReturnValue(true);
    mockedGetUser.mockReturnValue(admin);
  });

  it('lists consumables and lets any clinician set the stock count', async () => {
    let stockCount = consumable.stockCount;
    mockedApiRequest.mockImplementation(
      async (path: string, options?: { method?: string; body?: unknown }) => {
        if (path === '/consumables' && !options?.method) {
          return [{ ...consumable, stockCount }];
        }
        if (path === '/consumables/con-1/stock' && options?.method === 'PUT') {
          stockCount = (options.body as { stockCount: number }).stockCount;
          return { ...consumable, stockCount };
        }
        return {};
      }
    );

    render(<ConsumablesPage />);

    expect(await screen.findByText('Alcohol swab')).toBeInTheDocument();
    expect(screen.getByText('Single-use wipe')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/stock count/i), {
      target: { value: '72' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save stock/i }));

    await waitFor(() =>
      expect(mockedApiRequest).toHaveBeenCalledWith('/consumables/con-1/stock', {
        method: 'PUT',
        body: { stockCount: 72 },
      })
    );
    expect(
      await screen.findByText(/stock for alcohol swab updated/i)
    ).toBeInTheDocument();
  });

  it('validates stock input and hides admin actions from clinicians', async () => {
    mockedGetUser.mockReturnValue(clinician);
    mockedApiRequest.mockResolvedValue([consumable]);

    render(<ConsumablesPage />);
    await screen.findByText('Alcohol swab');

    expect(
      screen.queryByRole('link', { name: /new consumable/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /deactivate/i })
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /edit/i })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/stock count/i), {
      target: { value: '-1' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save stock/i }));

    expect(
      await screen.findByText(/stock must be a whole number of 0 or more/i)
    ).toBeInTheDocument();
  });

  it('deactivates a consumable as an admin', async () => {
    mockedApiRequest.mockImplementation(
      async (path: string, options?: { method?: string }) => {
        if (path === '/consumables' && !options?.method) return [consumable];
        if (path === '/consumables/con-1' && options?.method === 'DELETE') {
          return {};
        }
        return {};
      }
    );

    render(<ConsumablesPage />);
    fireEvent.click(
      await screen.findByRole('button', { name: /deactivate/i })
    );

    await waitFor(() =>
      expect(mockedApiRequest).toHaveBeenCalledWith('/consumables/con-1', {
        method: 'DELETE',
      })
    );
  });

  it('creates a consumable from the admin form', async () => {
    mockedApiRequest.mockResolvedValue({ id: 'con-2' });

    render(<NewConsumablePage />);

    fireEvent.change(screen.getByLabelText(/^name$/i), {
      target: { value: '  Needle  ' },
    });
    fireEvent.change(screen.getByLabelText(/description \(optional\)/i), {
      target: { value: ' 25G needle ' },
    });
    fireEvent.change(screen.getByLabelText(/starting stock count/i), {
      target: { value: '40' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: /create consumable/i })
    );

    await waitFor(() =>
      expect(mockedApiRequest).toHaveBeenCalledWith('/consumables', {
        method: 'POST',
        body: {
          name: 'Needle',
          description: '25G needle',
          stockCount: 40,
          trackingMode: 'DISCRETE',
        },
      })
    );
    expect(mockPush).toHaveBeenCalledWith('/consumables');
  });

  it('validates the create form before posting', async () => {
    render(<NewConsumablePage />);

    fireEvent.click(
      screen.getByRole('button', { name: /create consumable/i })
    );
    expect(
      await screen.findByText(/consumable name is required/i)
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^name$/i), {
      target: { value: 'Needle' },
    });
    fireEvent.change(screen.getByLabelText(/starting stock count/i), {
      target: { value: '-4' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: /create consumable/i })
    );
    expect(
      await screen.findByText(/stock must be a whole number of 0 or more/i)
    ).toBeInTheDocument();
    expect(mockedApiRequest).not.toHaveBeenCalled();
  });

  it('blocks non-admin users from creating consumables', () => {
    mockedGetUser.mockReturnValue(clinician);

    render(<NewConsumablePage />);

    expect(
      screen.getByText(/only administrators can add consumables/i)
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /create consumable/i })
    ).not.toBeInTheDocument();
  });

  it('loads and edits an existing consumable', async () => {
    mockedApiRequest.mockImplementation(
      async (path: string, options?: { method?: string }) => {
        if (path === '/consumables/con-1' && !options?.method) return consumable;
        if (path === '/consumables/con-1' && options?.method === 'PUT') return {};
        return {};
      }
    );

    render(<EditConsumablePage />);

    expect(await screen.findByDisplayValue('Alcohol swab')).toBeInTheDocument();
    expect(screen.getByLabelText(/description \(optional\)/i)).toHaveValue(
      'Single-use wipe'
    );
    expect(screen.getByLabelText(/stock count/i)).toHaveValue(100);

    fireEvent.change(screen.getByLabelText(/^name$/i), {
      target: { value: 'Alcohol wipe' },
    });
    fireEvent.change(screen.getByLabelText(/stock count/i), {
      target: { value: '90' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save consumable/i }));

    await waitFor(() =>
      expect(mockedApiRequest).toHaveBeenCalledWith('/consumables/con-1', {
        method: 'PUT',
        body: {
          name: 'Alcohol wipe',
          description: 'Single-use wipe',
          stockCount: 90,
          trackingMode: 'DISCRETE',
          isInUse: false,
        },
      })
    );
    expect(mockPush).toHaveBeenCalledWith('/consumables');
  });

  it('shows access and load errors without redirecting', async () => {
    mockedGetUser.mockReturnValue(clinician);
    const { unmount } = render(<EditConsumablePage />);
    expect(
      screen.getByText(/only administrators can edit consumables/i)
    ).toBeInTheDocument();
    unmount();

    mockedGetUser.mockReturnValue(admin);
    mockedApiRequest.mockRejectedValue(new Error('offline'));
    render(<EditConsumablePage />);
    expect(await screen.findByText('offline')).toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('redirects unauthenticated visitors and clears inconsistent auth state', () => {
    mockedIsAuthenticated.mockReturnValue(false);
    const { unmount } = render(<ConsumablesPage />);
    expect(mockPush).toHaveBeenCalledWith('/login');
    unmount();

    jest.clearAllMocks();
    mockedIsAuthenticated.mockReturnValue(true);
    mockedGetUser.mockReturnValue(null);
    render(<ConsumablesPage />);
    expect(mockedLogout).toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledWith('/login?expired=1');
  });
});
