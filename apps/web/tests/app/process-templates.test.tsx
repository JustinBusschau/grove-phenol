import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ProcessTemplatesPage from '../../src/app/process-templates/page';
import EditProcessTemplatePage from '../../src/app/process-templates/edit/page';
import NewProcessTemplatePage from '../../src/app/process-templates/new/page';
import { getUser, isAuthenticated, logout } from '../../src/lib/auth';
import { apiRequest } from '../../src/lib/api-client';

jest.mock('next/navigation', () => {
  const push = jest.fn();
  return {
    useRouter: () => ({ push }),
    useSearchParams: () => new URLSearchParams('template=template-1'),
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

const medications = [
  {
    id: 'med-1',
    name: 'Immunoglobulin',
    concentration: '10g',
    unit: 'vial',
  },
];

const template = {
  id: 'template-1',
  name: 'Immunoglobulin infusion',
  description: 'Standard protocol',
  version: 2,
  isActive: true,
  medication: medications[0],
  steps: [
    {
      id: 'step-2',
      title: 'Record batch',
      order: 2,
    },
    {
      id: 'step-1',
      title: 'Confirm patient reference',
      order: 1,
    },
  ],
};

describe('process template pages', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    mockedIsAuthenticated.mockReturnValue(true);
    mockedGetUser.mockReturnValue(user);
    mockedApiRequest.mockImplementation(async (path: string) => {
      if (path === '/medications') return medications;
      if (path === '/process-templates') return [template];
      if (path === '/process-templates/template-1') return template;
      return {};
    });
  });

  describe('ProcessTemplatesPage', () => {
    it('redirects unauthenticated visitors and clears inconsistent auth state', () => {
      mockedIsAuthenticated.mockReturnValue(false);
      const { unmount } = render(<ProcessTemplatesPage />);
      expect(mockPush).toHaveBeenCalledWith('/login');
      unmount();

      jest.clearAllMocks();
      mockedIsAuthenticated.mockReturnValue(true);
      mockedGetUser.mockReturnValue(null);
      render(<ProcessTemplatesPage />);
      expect(mockedLogout).toHaveBeenCalled();
      expect(mockPush).toHaveBeenCalledWith('/login?expired=1');
    });

    it('lists active templates with steps in order', async () => {
      render(<ProcessTemplatesPage />);

      expect(
        await screen.findByText(/immunoglobulin infusion \(v2\)/i)
      ).toBeInTheDocument();
      expect(screen.getByText('Confirm patient reference')).toBeInTheDocument();
      expect(screen.getByText('Record batch')).toBeInTheDocument();
      const items = screen.getAllByRole('listitem');
      expect(items[0]).toHaveTextContent('Confirm patient reference');
      expect(items[1]).toHaveTextContent('Record batch');
      expect(
        screen.queryByRole('link', { name: /^edit$/i })
      ).not.toBeInTheDocument();
    });

    it('shows admins a link to edit the active template version', async () => {
      mockedGetUser.mockReturnValue({ ...user, role: 'ADMIN' });

      render(<ProcessTemplatesPage />);

      const editLink = await screen.findByRole('link', { name: /^edit$/i });
      expect(editLink).toHaveAttribute(
        'href',
        '/process-templates/edit?template=template-1'
      );
    });

    it('shows empty and error states', async () => {
      mockedApiRequest.mockResolvedValue([]);
      const { unmount } = render(<ProcessTemplatesPage />);
      expect(
        await screen.findByText(/no active process templates found/i)
      ).toBeInTheDocument();
      unmount();

      jest.clearAllMocks();
      mockedApiRequest.mockRejectedValue(new MockApiError('Denied', 403));
      render(<ProcessTemplatesPage />);
      expect(await screen.findByText('Denied')).toBeInTheDocument();
      expect(mockPush).not.toHaveBeenCalled();
    });
  });

  describe('EditProcessTemplatePage', () => {
    beforeEach(() => {
      mockedGetUser.mockReturnValue({ ...user, role: 'ADMIN' });
    });

    it('loads the active template and submits a new version', async () => {
      render(<EditProcessTemplatePage />);

      expect(
        await screen.findByDisplayValue('Immunoglobulin infusion')
      ).toBeInTheDocument();
      expect(
        screen.getByLabelText(/template description \(optional\)/i)
      ).toHaveValue('Standard protocol');
      expect(screen.getByLabelText(/medication \(optional\)/i)).toHaveValue(
        'med-1'
      );
      expect(
        screen.getByText(/saving creates a new active version/i)
      ).toBeInTheDocument();

      fireEvent.change(
        screen.getByLabelText(/template description \(optional\)/i),
        { target: { value: '' } }
      );
      fireEvent.change(screen.getByLabelText(/medication \(optional\)/i), {
        target: { value: '' },
      });
      fireEvent.click(
        screen.getByRole('button', { name: /save new version/i })
      );

      await waitFor(() =>
        expect(mockedApiRequest).toHaveBeenCalledWith(
          '/process-templates/template-1',
          {
            method: 'PUT',
            body: {
              name: 'Immunoglobulin infusion',
              description: null,
              medicationId: null,
              steps: [
                { title: 'Confirm patient reference', order: 1 },
                { title: 'Record batch', order: 2 },
              ],
            },
          }
        )
      );
      expect(mockPush).toHaveBeenCalledWith('/process-templates');
    });

    it('validates duplicate step order before saving', async () => {
      render(<EditProcessTemplatePage />);
      await screen.findByDisplayValue('Immunoglobulin infusion');

      fireEvent.change(screen.getByLabelText(/step 2 order/i), {
        target: { value: '1' },
      });
      fireEvent.click(
        screen.getByRole('button', { name: /save new version/i })
      );

      expect(
        await screen.findByText(/step order numbers must be unique/i)
      ).toBeInTheDocument();
      expect(mockedApiRequest).not.toHaveBeenCalledWith(
        '/process-templates/template-1',
        expect.anything()
      );
    });

    it('blocks clinicians from editing', async () => {
      mockedGetUser.mockReturnValue(user);

      render(<EditProcessTemplatePage />);

      expect(
        await screen.findByText(/only administrators can edit/i)
      ).toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: /save new version/i })
      ).not.toBeInTheDocument();
      expect(mockedApiRequest).not.toHaveBeenCalledWith(
        '/process-templates/template-1',
        expect.anything()
      );
    });
  });

  describe('NewProcessTemplatePage', () => {
    it('redirects unauthenticated visitors and clears inconsistent auth state', () => {
      mockedIsAuthenticated.mockReturnValue(false);
      const { unmount } = render(<NewProcessTemplatePage />);
      expect(mockPush).toHaveBeenCalledWith('/login');
      unmount();

      jest.clearAllMocks();
      mockedIsAuthenticated.mockReturnValue(true);
      mockedGetUser.mockReturnValue(null);
      render(<NewProcessTemplatePage />);
      expect(mockedLogout).toHaveBeenCalled();
      expect(mockPush).toHaveBeenCalledWith('/login?expired=1');
    });

    it('posts a template with ordered steps and optional medication', async () => {
      render(<NewProcessTemplatePage />);
      await screen.findByRole('option', { name: /immunoglobulin/i });

      fireEvent.change(screen.getByLabelText(/^name$/i), {
        target: { value: 'Immunoglobulin infusion' },
      });
      fireEvent.change(
        screen.getByLabelText(/template description \(optional\)/i),
        {
          target: { value: 'Standard protocol' },
        }
      );
      fireEvent.change(screen.getByLabelText(/medication \(optional\)/i), {
        target: { value: 'med-1' },
      });
      fireEvent.change(screen.getByLabelText(/step 1 title/i), {
        target: { value: 'Confirm patient reference' },
      });
      fireEvent.change(screen.getByLabelText(/step 1 order/i), {
        target: { value: '2' },
      });
      fireEvent.click(screen.getByRole('button', { name: /add step/i }));
      fireEvent.change(screen.getByLabelText(/step 2 title/i), {
        target: { value: 'Record batch' },
      });
      fireEvent.change(screen.getByLabelText(/step 2 description/i), {
        target: { value: 'Check the vial label' },
      });
      fireEvent.change(screen.getByLabelText(/step 2 order/i), {
        target: { value: '1' },
      });
      fireEvent.click(
        screen.getByRole('button', { name: /create process template/i })
      );

      await waitFor(() =>
        expect(mockedApiRequest).toHaveBeenCalledWith('/process-templates', {
          method: 'POST',
          body: {
            name: 'Immunoglobulin infusion',
            description: 'Standard protocol',
            medicationId: 'med-1',
            steps: [
              { title: 'Confirm patient reference', order: 2 },
              {
                title: 'Record batch',
                description: 'Check the vial label',
                order: 1,
              },
            ],
          },
        })
      );
      expect(mockPush).toHaveBeenCalledWith('/process-templates');
    });

    it('validates missing names and steps before posting', async () => {
      render(<NewProcessTemplatePage />);
      await screen.findByRole('option', { name: /immunoglobulin/i });

      fireEvent.click(
        screen.getByRole('button', { name: /create process template/i })
      );
      expect(
        await screen.findByText(/template name is required/i)
      ).toBeInTheDocument();
      expect(mockedApiRequest).not.toHaveBeenCalledWith(
        '/process-templates',
        expect.anything()
      );

      fireEvent.change(screen.getByLabelText(/^name$/i), {
        target: { value: 'Infusion' },
      });
      fireEvent.click(
        screen.getByRole('button', { name: /create process template/i })
      );
      expect(
        await screen.findByText(/every step needs a title/i)
      ).toBeInTheDocument();
    });

    it('preserves auth and generic error behaviour', async () => {
      mockedApiRequest.mockImplementation(async (path: string, options?) => {
        if (path === '/medications') return medications;
        if (path === '/process-templates' && options?.method === 'POST') {
          throw new MockApiError('Denied', 403);
        }
        return {};
      });

      render(<NewProcessTemplatePage />);
      await screen.findByRole('option', { name: /immunoglobulin/i });
      fireEvent.change(screen.getByLabelText(/^name$/i), {
        target: { value: 'Infusion' },
      });
      fireEvent.change(screen.getByLabelText(/step 1 title/i), {
        target: { value: 'Confirm patient reference' },
      });
      fireEvent.click(
        screen.getByRole('button', { name: /create process template/i })
      );

      expect(await screen.findByText('Denied')).toBeInTheDocument();
      expect(mockPush).not.toHaveBeenCalled();
    });
  });
});
