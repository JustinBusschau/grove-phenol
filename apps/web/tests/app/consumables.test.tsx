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
const MockApiError = (
  jest.requireMock('../../src/lib/api-client') as {
    ApiError: new (message: string, status?: number) => Error;
  }
).ApiError;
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
    mockedGetUser.mockReturnValue(clinician);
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
    fireEvent.change(screen.getByLabelText(/reason for correcting/i), {
      target: { value: 'Physical count' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save stock/i }));

    await waitFor(() =>
      expect(mockedApiRequest).toHaveBeenCalledWith('/consumables/con-1/stock', {
        method: 'PUT',
        body: { stockCount: 72, reason: 'Physical count' },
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

  it('requires a reason before correcting consumable stock', async () => {
    mockedGetUser.mockReturnValue(clinician);
    mockedApiRequest.mockResolvedValue([consumable]);

    render(<ConsumablesPage />);
    await screen.findByText('Alcohol swab');

    fireEvent.change(screen.getByLabelText(/stock count/i), {
      target: { value: '72' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save stock/i }));

    expect(
      await screen.findByText(/a reason is required to correct stock/i)
    ).toBeInTheDocument();
    expect(mockedApiRequest).not.toHaveBeenCalledWith(
      '/consumables/con-1/stock',
      expect.anything()
    );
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

  it('redirects when the consumables list expires', async () => {
    mockedApiRequest.mockRejectedValue(new MockApiError('expired', 401));

    render(<ConsumablesPage />);

    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith('/login?expired=1')
    );
  });

  it('tracks a continuous supply as in use', async () => {
    const continuous = {
      ...consumable,
      name: 'Emollient cream',
      trackingMode: 'CONTINUOUS',
      isInUse: false,
    };
    mockedApiRequest.mockImplementation(
      async (path: string, options?: { method?: string }) => {
        if (path === '/consumables' && !options?.method) return [continuous];
        if (path === '/consumables/con-1/stock' && options?.method === 'PUT') {
          return {};
        }
        return {};
      }
    );

    render(<ConsumablesPage />);
    await screen.findByText('Emollient cream');

    expect(screen.getByText('Continuous supply')).toBeInTheDocument();
    expect(screen.getByText('None in use')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(/one unit in use/i));
    fireEvent.change(screen.getByLabelText(/stock count/i), {
      target: { value: '5' },
    });
    fireEvent.change(screen.getByLabelText(/reason for correcting/i), {
      target: { value: 'Physical count' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save stock/i }));

    await waitFor(() =>
      expect(mockedApiRequest).toHaveBeenCalledWith('/consumables/con-1/stock', {
        method: 'PUT',
        body: { stockCount: 5, isInUse: true, reason: 'Physical count' },
      })
    );
  });

  it('handles stock 401s and generic errors', async () => {
    mockedApiRequest.mockImplementation(
      async (path: string, options?: { method?: string }) => {
        if (path === '/consumables' && !options?.method) return [consumable];
        if (path === '/consumables/con-1/stock' && options?.method === 'PUT') {
          throw new MockApiError('expired', 401);
        }
        return {};
      }
    );

    const first = render(<ConsumablesPage />);
    await screen.findByText('Alcohol swab');
    fireEvent.change(screen.getByLabelText(/reason for correcting/i), {
      target: { value: 'Physical count' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save stock/i }));
    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith('/login?expired=1')
    );
    first.unmount();

    jest.clearAllMocks();
    mockedApiRequest.mockImplementation(
      async (path: string, options?: { method?: string }) => {
        if (path === '/consumables' && !options?.method) return [consumable];
        if (path === '/consumables/con-1/stock' && options?.method === 'PUT') {
          throw 'offline';
        }
        return {};
      }
    );
    render(<ConsumablesPage />);
    await screen.findByText('Alcohol swab');
    fireEvent.change(screen.getByLabelText(/reason for correcting/i), {
      target: { value: 'Physical count' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save stock/i }));
    expect(
      await screen.findByText('Unable to update stock')
    ).toBeInTheDocument();
  });

  it('handles deactivate 401s and generic errors', async () => {
    mockedApiRequest.mockImplementation(
      async (path: string, options?: { method?: string }) => {
        if (path === '/consumables' && !options?.method) return [consumable];
        if (path === '/consumables/con-1' && options?.method === 'DELETE') {
          throw new MockApiError('expired', 401);
        }
        return {};
      }
    );

    const first = render(<ConsumablesPage />);
    fireEvent.click(
      await screen.findByRole('button', { name: /deactivate/i })
    );
    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith('/login?expired=1')
    );
    first.unmount();

    jest.clearAllMocks();
    mockedApiRequest.mockImplementation(
      async (path: string, options?: { method?: string }) => {
        if (path === '/consumables' && !options?.method) return [consumable];
        if (path === '/consumables/con-1' && options?.method === 'DELETE') {
          throw 'offline';
        }
        return {};
      }
    );
    render(<ConsumablesPage />);
    fireEvent.click(
      await screen.findByRole('button', { name: /deactivate/i })
    );
    expect(
      await screen.findByText('Unable to deactivate consumable')
    ).toBeInTheDocument();
  });

  it('creates a continuous-supply consumable with an in-use unit', async () => {
    mockedApiRequest.mockResolvedValue({ id: 'con-2' });

    render(<NewConsumablePage />);
    fireEvent.change(screen.getByLabelText(/^name$/i), {
      target: { value: 'Emollient cream' },
    });
    fireEvent.change(screen.getByLabelText(/tracking type/i), {
      target: { value: 'CONTINUOUS' },
    });
    expect(
      screen.getByLabelText(/total units on hand/i)
    ).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText(/one unit is currently in use/i));
    fireEvent.change(screen.getByLabelText(/total units on hand/i), {
      target: { value: '3' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: /create consumable/i })
    );

    await waitFor(() =>
      expect(mockedApiRequest).toHaveBeenCalledWith('/consumables', {
        method: 'POST',
        body: {
          name: 'Emollient cream',
          stockCount: 3,
          trackingMode: 'CONTINUOUS',
          isInUse: true,
        },
      })
    );
    expect(mockPush).toHaveBeenCalledWith('/consumables');
  });

  it('handles create 401s and generic errors', async () => {
    mockedApiRequest.mockRejectedValue(new MockApiError('expired', 401));
    const first = render(<NewConsumablePage />);
    fireEvent.change(screen.getByLabelText(/^name$/i), {
      target: { value: 'Needle' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: /create consumable/i })
    );
    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith('/login?expired=1')
    );
    first.unmount();

    jest.clearAllMocks();
    mockedApiRequest.mockReset();
    mockedApiRequest.mockRejectedValue('offline');
    render(<NewConsumablePage />);
    fireEvent.change(screen.getByLabelText(/^name$/i), {
      target: { value: 'Needle' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: /create consumable/i })
    );
    expect(
      await screen.findByText('Unable to create consumable')
    ).toBeInTheDocument();
  });

  it('redirects when loading a consumable expires and reports a missing selection', async () => {
    mockedApiRequest.mockRejectedValue(new MockApiError('expired', 401));
    const first = render(<EditConsumablePage />);
    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith('/login?expired=1')
    );
    first.unmount();

    jest.clearAllMocks();
    mockedApiRequest.mockReset();
    navigationMock.__setConsumableId(null);
    render(<EditConsumablePage />);
    expect(
      await screen.findByText(/no consumable was selected/i)
    ).toBeInTheDocument();
    expect(mockedApiRequest).not.toHaveBeenCalled();
  });

  it('redirects unauthenticated and inconsistent users from the edit page', async () => {
    mockedIsAuthenticated.mockReturnValue(false);
    const first = render(<EditConsumablePage />);
    expect(mockPush).toHaveBeenCalledWith('/login');
    first.unmount();

    jest.clearAllMocks();
    mockedIsAuthenticated.mockReturnValue(true);
    mockedGetUser.mockReturnValue(null);
    render(<EditConsumablePage />);
    expect(mockedLogout).toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledWith('/login?expired=1');
  });

  it('validates and submits a continuous consumable', async () => {
    const continuous = {
      ...consumable,
      trackingMode: 'CONTINUOUS',
      isInUse: true,
    };
    mockedApiRequest.mockImplementation(
      async (path: string, options?: { method?: string }) => {
        if (path === '/consumables/con-1' && !options?.method) return continuous;
        if (path === '/consumables/con-1' && options?.method === 'PUT') {
          return {};
        }
        return {};
      }
    );

    render(<EditConsumablePage />);
    await screen.findByDisplayValue('Alcohol swab');

    fireEvent.change(screen.getByLabelText(/description \(optional\)/i), {
      target: { value: '   ' },
    });
    fireEvent.change(screen.getByLabelText(/tracking type/i), {
      target: { value: 'DISCRETE' },
    });
    expect(
      screen.queryByLabelText(/one unit is currently in use/i)
    ).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/tracking type/i), {
      target: { value: 'CONTINUOUS' },
    });
    fireEvent.click(screen.getByLabelText(/one unit is currently in use/i));
    fireEvent.click(screen.getByLabelText(/one unit is currently in use/i));

    fireEvent.change(screen.getByLabelText(/^name$/i), {
      target: { value: '   ' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save consumable/i }));
    expect(
      await screen.findByText(/consumable name is required/i)
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^name$/i), {
      target: { value: 'Alcohol wipe' },
    });
    fireEvent.change(screen.getByLabelText(/total units on hand/i), {
      target: { value: '-1' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save consumable/i }));
    expect(
      await screen.findByText(/stock must be a whole number of 0 or more/i)
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/total units on hand/i), {
      target: { value: '5' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save consumable/i }));

    await waitFor(() =>
      expect(mockedApiRequest).toHaveBeenCalledWith('/consumables/con-1', {
        method: 'PUT',
        body: {
          name: 'Alcohol wipe',
          description: null,
          stockCount: 5,
          trackingMode: 'CONTINUOUS',
          isInUse: true,
        },
      })
    );
  });

  it('handles edit submit 401s and generic errors', async () => {
    const discrete = { ...consumable };
    mockedApiRequest.mockImplementation(
      async (path: string, options?: { method?: string }) => {
        if (path === '/consumables/con-1' && !options?.method) return discrete;
        if (path === '/consumables/con-1' && options?.method === 'PUT') {
          throw new MockApiError('expired', 401);
        }
        return {};
      }
    );

    const first = render(<EditConsumablePage />);
    await screen.findByDisplayValue('Alcohol swab');
    fireEvent.click(screen.getByRole('button', { name: /save consumable/i }));
    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith('/login?expired=1')
    );
    first.unmount();

    jest.clearAllMocks();
    mockedApiRequest.mockImplementation(
      async (path: string, options?: { method?: string }) => {
        if (path === '/consumables/con-1' && !options?.method) return discrete;
        if (path === '/consumables/con-1' && options?.method === 'PUT') {
          throw 'offline';
        }
        return {};
      }
    );
    render(<EditConsumablePage />);
    await screen.findByDisplayValue('Alcohol swab');
    fireEvent.click(screen.getByRole('button', { name: /save consumable/i }));
    expect(
      await screen.findByText('Unable to update consumable')
    ).toBeInTheDocument();
  });

  it('falls back when loading a consumable fails without a message', async () => {
    mockedApiRequest.mockRejectedValue('offline');

    render(<EditConsumablePage />);

    expect(
      await screen.findByText('Unable to load consumable')
    ).toBeInTheDocument();
  });

  it('reports a generic load error for the list', async () => {
    mockedApiRequest.mockRejectedValue('offline');

    render(<ConsumablesPage />);

    expect(
      await screen.findByText('Unable to load consumables')
    ).toBeInTheDocument();
  });

  it('renders continuous supplies that are in use and defaults a missing flag', async () => {
    const inUse = {
      ...consumable,
      id: 'con-in-use',
      name: 'Adhesive tape',
      trackingMode: 'CONTINUOUS',
      isInUse: true,
    };
    const missing = {
      ...consumable,
      id: 'con-missing',
      name: 'Emollient cream',
      trackingMode: 'CONTINUOUS',
      isInUse: undefined,
    };
    mockedApiRequest.mockImplementation(
      async (path: string, options?: { method?: string }) => {
        if (path === '/consumables' && !options?.method) {
          return [inUse, missing];
        }
        return {};
      }
    );

    render(<ConsumablesPage />);
    await screen.findByText('Adhesive tape');

    expect(screen.getByText('1 currently in use')).toBeInTheDocument();
    expect(screen.getByText('None in use')).toBeInTheDocument();
  });
});
