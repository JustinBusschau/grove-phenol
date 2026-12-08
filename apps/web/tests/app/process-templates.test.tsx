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

const consumables = [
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
    name: 'Needle',
    description: null,
    stockCount: 40,
    isActive: true,
    trackingMode: 'DISCRETE',
    isInUse: false,
  },
  {
    id: 'consumable-3',
    name: 'Glucose gel',
    description: 'Continuous supply',
    stockCount: 1,
    isActive: true,
    trackingMode: 'CONTINUOUS',
    isInUse: true,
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
      fields: [
        { id: 'field-1', label: 'Temperature', order: 1 },
        { id: 'field-2', label: 'Blood pressure', order: 2 },
      ],
    },
  ],
  consumables: [
    {
      id: 'template-consumable-1',
      consumableId: 'consumable-1',
      quantity: 3,
      order: 1,
      stepOrder: 1,
      consumable: consumables[0],
    },
  ],
};

describe('process template pages', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    mockedIsAuthenticated.mockReturnValue(true);
    mockedGetUser.mockReturnValue(user);
    mockedApiRequest.mockImplementation(
      async (path: string, options?: { method?: string }) => {
        if (path === '/medications') return medications;
        if (path === '/consumables') return consumables;
        if (path === '/process-templates?status=ACTIVE') return [template];
        if (path === '/process-templates?status=ARCHIVED') return [];
        if (path === '/process-templates/template-1') return template;
        if (
          path === '/process-templates/template-1/archive' &&
          options?.method === 'PUT'
        ) {
          return {};
        }
        return {};
      }
    );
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
      expect(items[0]).toHaveTextContent('Consumables: Alcohol swab ×3');
      expect(mockedApiRequest).toHaveBeenCalledWith(
        '/process-templates?status=ACTIVE'
      );
      expect(
        screen.queryByRole('link', { name: /^edit$/i })
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: /^archive$/i })
      ).not.toBeInTheDocument();
    });

    it('shows admins an edit link and archive action for active templates', async () => {
      mockedGetUser.mockReturnValue({ ...user, role: 'ADMIN' });

      render(<ProcessTemplatesPage />);

      const editLink = await screen.findByRole('link', { name: /^edit$/i });
      expect(editLink).toHaveAttribute(
        'href',
        '/process-templates/edit?template=template-1'
      );
      expect(
        screen.getByRole('button', { name: /^archive$/i })
      ).toBeInTheDocument();
    });

    it('archives an active template and refreshes the list', async () => {
      mockedGetUser.mockReturnValue({ ...user, role: 'ADMIN' });

      render(<ProcessTemplatesPage />);
      fireEvent.click(
        await screen.findByRole('button', { name: /^archive$/i })
      );

      await waitFor(() =>
        expect(mockedApiRequest).toHaveBeenCalledWith(
          '/process-templates/template-1/archive',
          { method: 'PUT' }
        )
      );
      expect(await screen.findByText('Template archived.')).toBeInTheDocument();
    });

    it('shows archive errors without redirecting', async () => {
      mockedGetUser.mockReturnValue({ ...user, role: 'ADMIN' });
      mockedApiRequest.mockImplementation(
        async (path: string, options?: { method?: string }) => {
          if (path === '/process-templates?status=ACTIVE') return [template];
          if (
            path === '/process-templates/template-1/archive' &&
            options?.method === 'PUT'
          ) {
            throw new MockApiError('Already archived', 409);
          }
          return {};
        }
      );

      render(<ProcessTemplatesPage />);
      fireEvent.click(
        await screen.findByRole('button', { name: /^archive$/i })
      );

      expect(await screen.findByText('Already archived')).toBeInTheDocument();
      expect(mockPush).not.toHaveBeenCalled();
    });

    it('redirects when the session expires during archive', async () => {
      mockedGetUser.mockReturnValue({ ...user, role: 'ADMIN' });
      mockedApiRequest.mockImplementation(
        async (path: string, options?: { method?: string }) => {
          if (path === '/process-templates?status=ACTIVE') return [template];
          if (
            path === '/process-templates/template-1/archive' &&
            options?.method === 'PUT'
          ) {
            throw new MockApiError('Expired', 401);
          }
          return {};
        }
      );

      render(<ProcessTemplatesPage />);
      fireEvent.click(
        await screen.findByRole('button', { name: /^archive$/i })
      );

      await waitFor(() =>
        expect(mockPush).toHaveBeenCalledWith('/login?expired=1')
      );
    });

    it('loads archived templates without edit or archive actions', async () => {
      mockedGetUser.mockReturnValue({ ...user, role: 'ADMIN' });
      mockedApiRequest.mockImplementation(async (path: string) => {
        if (path === '/process-templates?status=ACTIVE') return [template];
        if (path === '/process-templates?status=ARCHIVED') {
          return [{ ...template, isActive: false }];
        }
        return {};
      });

      render(<ProcessTemplatesPage />);
      await screen.findByText(/immunoglobulin infusion \(v2\)/i);
      fireEvent.click(screen.getByRole('button', { name: 'Archived' }));

      expect(await screen.findByText('ARCHIVED')).toBeInTheDocument();
      expect(mockedApiRequest).toHaveBeenCalledWith(
        '/process-templates?status=ARCHIVED'
      );
      expect(
        screen.queryByRole('link', { name: /^edit$/i })
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: /^archive$/i })
      ).not.toBeInTheDocument();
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
      expect(screen.getByLabelText(/step 1 recordable field 1/i)).toHaveValue(
        'Temperature'
      );
      expect(screen.getByLabelText(/step 1 consumable 1$/i)).toHaveValue(
        'consumable-1'
      );
      expect(
        screen.getByLabelText(/step 1 consumable 1 quantity/i)
      ).toHaveValue(3);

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
              consumables: [
                {
                  consumableId: 'consumable-1',
                  quantity: 3,
                  order: 1,
                  stepOrder: 1,
                },
              ],
              steps: [
                {
                  title: 'Confirm patient reference',
                  order: 1,
                  fields: [
                    { label: 'Temperature', order: 1 },
                    { label: 'Blood pressure', order: 2 },
                  ],
                },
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

    it('posts optional recordable fields declared on a step', async () => {
      render(<NewProcessTemplatePage />);
      await screen.findByRole('option', { name: /immunoglobulin/i });

      fireEvent.change(screen.getByLabelText(/^name$/i), {
        target: { value: 'Observation process' },
      });
      fireEvent.change(screen.getByLabelText(/step 1 title/i), {
        target: { value: 'Record baseline observations' },
      });
      fireEvent.click(
        screen.getByRole('button', { name: /add recordable field/i })
      );
      fireEvent.change(screen.getByLabelText(/step 1 recordable field 1/i), {
        target: { value: 'Temperature' },
      });
      fireEvent.click(
        screen.getByRole('button', { name: /add recordable field/i })
      );
      fireEvent.change(screen.getByLabelText(/step 1 recordable field 2/i), {
        target: { value: 'Blood pressure' },
      });
      fireEvent.click(
        screen.getByRole('button', { name: /create process template/i })
      );

      await waitFor(() =>
        expect(mockedApiRequest).toHaveBeenCalledWith('/process-templates', {
          method: 'POST',
          body: {
            name: 'Observation process',
            steps: [
              {
                title: 'Record baseline observations',
                order: 1,
                fields: [
                  { label: 'Temperature', order: 1 },
                  { label: 'Blood pressure', order: 2 },
                ],
              },
            ],
          },
        })
      );
    });

    it('posts ordered consumables with quantities', async () => {
      render(<NewProcessTemplatePage />);
      await screen.findByRole('option', { name: /immunoglobulin/i });

      fireEvent.change(screen.getByLabelText(/^name$/i), {
        target: { value: 'Immunoglobulin infusion' },
      });
      fireEvent.change(screen.getByLabelText(/step 1 title/i), {
        target: { value: 'Prepare syringe' },
      });
      fireEvent.click(screen.getByRole('button', { name: /add consumable/i }));
      fireEvent.change(screen.getByLabelText(/step 1 consumable 1$/i), {
        target: { value: 'consumable-1' },
      });
      fireEvent.change(
        screen.getByLabelText(/step 1 consumable 1 quantity/i),
        {
          target: { value: '3' },
        }
      );
      fireEvent.click(
        screen.getByRole('button', { name: /create process template/i })
      );

      await waitFor(() =>
        expect(mockedApiRequest).toHaveBeenCalledWith('/process-templates', {
          method: 'POST',
          body: {
            name: 'Immunoglobulin infusion',
            consumables: [
              {
                consumableId: 'consumable-1',
                quantity: 3,
                order: 1,
                stepOrder: 1,
              },
            ],
            steps: [{ title: 'Prepare syringe', order: 1 }],
          },
        })
      );
    });

    it('posts a continuous-supply consumable with a nominal quantity', async () => {
      render(<NewProcessTemplatePage />);
      await screen.findByRole('option', { name: /immunoglobulin/i });

      fireEvent.change(screen.getByLabelText(/^name$/i), {
        target: { value: 'Hypoglycaemia response' },
      });
      fireEvent.change(screen.getByLabelText(/step 1 title/i), {
        target: { value: 'Administer glucose gel' },
      });
      fireEvent.click(screen.getByRole('button', { name: /add consumable/i }));
      fireEvent.change(screen.getByLabelText(/step 1 consumable 1$/i), {
        target: { value: 'consumable-3' },
      });

      expect(
        screen.getByText(
          /continuous supply — stock is not deducted when the checklist starts/i
        )
      ).toBeInTheDocument();
      expect(
        screen.queryByLabelText(/step 1 consumable 1 quantity/i)
      ).not.toBeInTheDocument();

      fireEvent.click(
        screen.getByRole('button', { name: /create process template/i })
      );

      await waitFor(() =>
        expect(mockedApiRequest).toHaveBeenCalledWith('/process-templates', {
          method: 'POST',
          body: {
            name: 'Hypoglycaemia response',
            consumables: [
              {
                consumableId: 'consumable-3',
                quantity: 1,
                order: 1,
                stepOrder: 1,
              },
            ],
            steps: [{ title: 'Administer glucose gel', order: 1 }],
          },
        })
      );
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
        if (path === '/consumables') return consumables;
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
