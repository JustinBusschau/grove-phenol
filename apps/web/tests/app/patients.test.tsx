import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import PatientsPage from '../../src/app/patients/page';
import NewPatientPage from '../../src/app/patients/new/page';
import { getUser, isAuthenticated, logout } from '../../src/lib/auth';
import { apiRequest } from '../../src/lib/api-client';

jest.mock('next/navigation', () => {
  const push = jest.fn();
  return { useRouter: () => ({ push }), __mockPush: push };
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

const mockPush = (
  jest.requireMock('next/navigation') as unknown as { __mockPush: jest.Mock }
).__mockPush;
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

const patients = [
  {
    id: 'patient-1',
    reference: 'PT-ABC123',
    displayLabel: 'JustinB',
    status: 'ACTIVE',
  },
  {
    id: 'patient-2',
    reference: 'PT-XYZ789',
    displayLabel: 'AdaL',
    status: 'ACTIVE',
  },
];

describe('patient pages', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    mockedIsAuthenticated.mockReturnValue(true);
    mockedGetUser.mockReturnValue(user);
    mockedApiRequest.mockResolvedValue(patients);
  });

  describe('PatientsPage', () => {
    it('redirects unauthenticated visitors and clears inconsistent auth state', () => {
      mockedIsAuthenticated.mockReturnValue(false);
      const { unmount } = render(<PatientsPage />);
      expect(mockPush).toHaveBeenCalledWith('/login');
      unmount();

      jest.clearAllMocks();
      mockedIsAuthenticated.mockReturnValue(true);
      mockedGetUser.mockReturnValue(null);
      render(<PatientsPage />);
      expect(mockedLogout).toHaveBeenCalled();
      expect(mockPush).toHaveBeenCalledWith('/login?expired=1');
    });

    it('lists active patients and filters by label or reference', async () => {
      render(<PatientsPage />);

      expect(await screen.findByText('JustinB')).toBeInTheDocument();
      expect(screen.getByText('PT-ABC123')).toBeInTheDocument();
      expect(mockedApiRequest).toHaveBeenCalledWith('/patients?status=ACTIVE');

      fireEvent.change(screen.getByLabelText(/search patients/i), {
        target: { value: 'xyz' },
      });

      expect(screen.queryByText('JustinB')).toBeNull();
      expect(screen.getByText('AdaL')).toBeInTheDocument();
    });

    it('links to the create form when no patients exist', async () => {
      mockedApiRequest.mockResolvedValue([]);

      render(<PatientsPage />);

      expect(
        await screen.findByText(/no active patients found/i)
      ).toBeInTheDocument();
      expect(
        screen.getByRole('link', { name: /create a patient/i })
      ).toHaveAttribute('href', '/patients/new');
    });

    it('reports when a search matches no active patient', async () => {
      render(<PatientsPage />);
      await screen.findByText('JustinB');

      fireEvent.change(screen.getByLabelText(/search patients/i), {
        target: { value: 'nobody' },
      });

      expect(
        screen.getByText(/no active patients match that search/i)
      ).toBeInTheDocument();
      expect(
        screen.getByRole('link', { name: /create a patient/i })
      ).toBeInTheDocument();
    });

    it('preserves auth and generic error behaviour', async () => {
      mockedApiRequest.mockRejectedValueOnce(new MockApiError('Denied', 403));
      const { unmount } = render(<PatientsPage />);
      expect(await screen.findByText('Denied')).toBeInTheDocument();
      expect(mockPush).not.toHaveBeenCalled();
      unmount();

      jest.clearAllMocks();
      mockedApiRequest.mockRejectedValue(new MockApiError('expired', 401));
      render(<PatientsPage />);
      await waitFor(() =>
        expect(mockPush).toHaveBeenCalledWith('/login?expired=1')
      );
    });
  });

  describe('NewPatientPage', () => {
    it('redirects unauthenticated visitors and clears inconsistent auth state', () => {
      mockedIsAuthenticated.mockReturnValue(false);
      const { unmount } = render(<NewPatientPage />);
      expect(mockPush).toHaveBeenCalledWith('/login');
      unmount();

      jest.clearAllMocks();
      mockedIsAuthenticated.mockReturnValue(true);
      mockedGetUser.mockReturnValue(null);
      render(<NewPatientPage />);
      expect(mockedLogout).toHaveBeenCalled();
      expect(mockPush).toHaveBeenCalledWith('/login?expired=1');
    });

    it('shows a live display-label preview from the two allowed fields', () => {
      render(<NewPatientPage />);

      expect(screen.getByText('Enter a name to preview')).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText(/preferred name/i), {
        target: { value: 'Justin' },
      });
      fireEvent.change(screen.getByLabelText(/surname initial/i), {
        target: { value: 'b' },
      });

      expect(screen.getByText('JustinB')).toBeInTheDocument();
      expect(screen.queryByLabelText(/date of birth/i)).toBeNull();
      expect(screen.queryByLabelText(/nhs/i)).toBeNull();
      expect(screen.queryByLabelText(/hospital/i)).toBeNull();
      expect(screen.queryByLabelText(/mrn/i)).toBeNull();
    });

    it('validates preferred name and surname initial before posting', async () => {
      render(<NewPatientPage />);

      fireEvent.change(screen.getByLabelText(/preferred name/i), {
        target: { value: 'J' },
      });
      fireEvent.change(screen.getByLabelText(/surname initial/i), {
        target: { value: '1' },
      });
      fireEvent.click(screen.getByRole('button', { name: /create patient/i }));

      expect(
        await screen.findByText(/preferred name must be 2/i)
      ).toBeInTheDocument();
      expect(mockedApiRequest).not.toHaveBeenCalled();

      fireEvent.change(screen.getByLabelText(/preferred name/i), {
        target: { value: 'Justin' },
      });
      fireEvent.click(screen.getByRole('button', { name: /create patient/i }));

      expect(
        await screen.findByText(/surname initial must be a single letter/i)
      ).toBeInTheDocument();
      expect(mockedApiRequest).not.toHaveBeenCalled();
    });

    it('posts only preferredName and surnameInitial', async () => {
      mockedApiRequest.mockResolvedValue(patients[0]);

      render(<NewPatientPage />);
      fireEvent.change(screen.getByLabelText(/preferred name/i), {
        target: { value: 'Justin' },
      });
      fireEvent.change(screen.getByLabelText(/surname initial/i), {
        target: { value: 'b' },
      });
      fireEvent.click(screen.getByRole('button', { name: /create patient/i }));

      await waitFor(() =>
        expect(mockedApiRequest).toHaveBeenCalledWith('/patients', {
          method: 'POST',
          body: { preferredName: 'Justin', surnameInitial: 'B' },
        })
      );
      expect(mockPush).toHaveBeenCalledWith('/patients?created=PT-ABC123');
    });

    it('preserves auth and generic error behaviour', async () => {
      mockedApiRequest.mockRejectedValueOnce(new MockApiError('Denied', 403));
      render(<NewPatientPage />);
      fireEvent.change(screen.getByLabelText(/preferred name/i), {
        target: { value: 'Justin' },
      });
      fireEvent.change(screen.getByLabelText(/surname initial/i), {
        target: { value: 'B' },
      });
      fireEvent.click(screen.getByRole('button', { name: /create patient/i }));

      expect(await screen.findByText('Denied')).toBeInTheDocument();
      expect(mockPush).not.toHaveBeenCalled();
    });

    it('redirects on a 401 and falls back for non-Error create failures', async () => {
      mockedApiRequest.mockRejectedValueOnce(new MockApiError('expired', 401));
      const { unmount } = render(<NewPatientPage />);
      fireEvent.change(screen.getByLabelText(/preferred name/i), {
        target: { value: 'Justin' },
      });
      fireEvent.change(screen.getByLabelText(/surname initial/i), {
        target: { value: 'B' },
      });
      fireEvent.click(screen.getByRole('button', { name: /create patient/i }));

      await waitFor(() =>
        expect(mockPush).toHaveBeenCalledWith('/login?expired=1')
      );
      unmount();

      jest.clearAllMocks();
      mockedApiRequest.mockRejectedValueOnce('offline');
      render(<NewPatientPage />);
      fireEvent.change(screen.getByLabelText(/preferred name/i), {
        target: { value: 'Justin' },
      });
      fireEvent.change(screen.getByLabelText(/surname initial/i), {
        target: { value: 'B' },
      });
      fireEvent.click(screen.getByRole('button', { name: /create patient/i }));

      expect(
        await screen.findByText('Unable to create patient')
      ).toBeInTheDocument();
    });
  });
});
