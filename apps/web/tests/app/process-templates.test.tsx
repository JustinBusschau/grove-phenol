import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ProcessTemplatesPage from '../../src/app/process-templates/page';
import EditProcessTemplatePage from '../../src/app/process-templates/edit/page';
import NewProcessTemplatePage from '../../src/app/process-templates/new/page';
import { getUser, isAuthenticated, logout } from '../../src/lib/auth';
import { apiRequest } from '../../src/lib/api-client';

jest.mock('next/navigation', () => {
  const push = jest.fn();
  let templateId: string | null = 'template-1';
  return {
    useRouter: () => ({ push }),
    useSearchParams: () => ({
      get: (key: string) => (key === 'template' ? templateId : null),
    }),
    __mockPush: push,
    __setTemplateId: (id: string | null) => {
      templateId = id;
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
const setTemplateId = (
  jest.requireMock('next/navigation') as unknown as {
    __setTemplateId: (id: string | null) => void;
  }
).__setTemplateId;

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

const interactiveTemplate = {
  id: 'template-1',
  name: 'Observations',
  description: 'Keep going',
  version: 1,
  isActive: true,
  medication: medications[0],
  steps: [
    {
      id: 'step-1',
      title: 'Step one',
      description: 'First',
      order: 1,
      fields: [{ id: 'field-1', label: 'Temperature', order: 1 }],
    },
    { id: 'step-2', title: 'Step two', order: 2, fields: [] },
  ],
  consumables: [
    {
      id: 'tc-1',
      consumableId: 'consumable-1',
      quantity: 2,
      order: 1,
      stepOrder: 1,
      consumable: consumables[0],
    },
    {
      id: 'tc-2',
      consumableId: 'consumable-3',
      quantity: 1,
      order: 2,
      stepOrder: 2,
      consumable: consumables[2],
    },
    {
      id: 'tc-3',
      consumableId: 'consumable-2',
      quantity: 1,
      order: 3,
      stepOrder: null,
      consumable: consumables[1],
    },
  ],
};

function mockEditLoads(
  templateToLoad: unknown,
  overrides: (path: string, options?: { method?: string }) => unknown = () =>
    undefined
) {
  mockedApiRequest.mockImplementation(
    async (path: string, options?: { method?: string }) => {
      if (path === '/medications') return medications;
      if (path === '/consumables') return consumables;
      if (path === '/process-templates/template-1' && !options?.method) {
        return templateToLoad;
      }
      const override = overrides(path, options);
      if (override !== undefined) return override;
      return {};
    }
  );
}

describe('process template pages', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    setTemplateId('template-1');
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
      expect(
        screen.queryByRole('link', { name: /new process template/i })
      ).not.toBeInTheDocument();
    });

    it('shows admins a new-template link and the empty-state link', async () => {
      mockedGetUser.mockReturnValue({ ...user, role: 'ADMIN' });
      mockedApiRequest.mockResolvedValue([]);

      render(<ProcessTemplatesPage />);

      expect(
        await screen.findByRole('link', { name: /new process template/i })
      ).toHaveAttribute('href', '/process-templates/new');
      expect(
        screen.getByRole('link', { name: /create a process template/i })
      ).toHaveAttribute('href', '/process-templates/new');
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
      expect(
        screen.queryByRole('link', { name: /create a process template/i })
      ).not.toBeInTheDocument();
      unmount();

      jest.clearAllMocks();
      mockedApiRequest.mockRejectedValue(new MockApiError('Denied', 403));
      render(<ProcessTemplatesPage />);
      expect(await screen.findByText('Denied')).toBeInTheDocument();
      expect(mockPush).not.toHaveBeenCalled();
    });

    it('redirects when the template list expires', async () => {
      mockedApiRequest.mockRejectedValue(new MockApiError('expired', 401));

      render(<ProcessTemplatesPage />);

      await waitFor(() =>
        expect(mockPush).toHaveBeenCalledWith('/login?expired=1')
      );
    });

    it('lists steps, linked consumables and unlinked consumables, and toggles filters', async () => {
      const complexTemplate = {
        ...template,
        id: 'template-2',
        name: 'Complex template',
        steps: [
          {
            id: 'step-a',
            title: 'Observe',
            order: 1,
            description: 'Take notes',
          },
        ],
        consumables: [
          {
            id: 'tc-a',
            consumableId: 'consumable-1',
            quantity: 2,
            order: 2,
            stepOrder: 1,
            consumable: consumables[0],
          },
          {
            id: 'tc-b',
            consumableId: 'consumable-2',
            quantity: 1,
            order: 1,
            stepOrder: 1,
            consumable: consumables[1],
          },
          {
            id: 'tc-c',
            consumableId: 'consumable-3',
            quantity: 4,
            order: 2,
            stepOrder: null,
            consumable: consumables[2],
          },
          {
            id: 'tc-d',
            consumableId: 'consumable-1',
            quantity: 5,
            order: 1,
            stepOrder: null,
            consumable: consumables[0],
          },
        ],
      };
      const emptyStepsTemplate = {
        ...template,
        id: 'template-3',
        name: 'No steps template',
        steps: [],
        consumables: undefined,
      };
      mockedApiRequest.mockImplementation(async (path: string) => {
        if (path === '/process-templates?status=ACTIVE') {
          return [complexTemplate, emptyStepsTemplate];
        }
        if (path === '/process-templates?status=ARCHIVED') return [];
        return {};
      });

      render(<ProcessTemplatesPage />);

      expect(
        await screen.findByText('Complex template (v2)')
      ).toBeInTheDocument();
      expect(screen.getByText('No steps defined.')).toBeInTheDocument();
      expect(
        screen.getByText(/Needle ×1, Alcohol swab ×2/)
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          /Consumables not linked to a step: Alcohol swab ×5, Glucose gel ×4/
        )
      ).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Archived' }));
      expect(
        await screen.findByText(/no archived process templates found/i)
      ).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Active' }));
      expect(
        await screen.findByText('Complex template (v2)')
      ).toBeInTheDocument();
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

    it('edits metadata, steps, fields, consumables, and unassigned rows', async () => {
      mockEditLoads(interactiveTemplate);
      render(<EditProcessTemplatePage />);
      await screen.findByDisplayValue('Observations');

      fireEvent.change(screen.getByLabelText(/^name$/i), {
        target: { value: 'Updated observations' },
      });
      fireEvent.change(
        screen.getByLabelText(/template description \(optional\)/i),
        { target: { value: 'Updated description' } }
      );
      fireEvent.change(screen.getByLabelText(/medication \(optional\)/i), {
        target: { value: 'med-1' },
      });
      fireEvent.change(screen.getByLabelText(/step 1 title/i), {
        target: { value: 'Updated step' },
      });
      fireEvent.change(screen.getByLabelText(/step 1 description \(optional\)/i), {
        target: { value: 'Now with detail' },
      });
      fireEvent.change(screen.getByLabelText(/step 1 recordable field 1/i), {
        target: { value: 'Pulse' },
      });
      fireEvent.change(
        screen.getByLabelText(/step 1 consumable 1 quantity/i),
        { target: { value: '5' } }
      );

      fireEvent.click(
        screen.getAllByRole('button', { name: /add recordable field/i })[0]
      );
      fireEvent.change(screen.getByLabelText(/step 1 recordable field 2/i), {
        target: { value: 'Weight' },
      });
      fireEvent.click(
        screen.getAllByRole('button', { name: /remove field/i })[1]
      );

      fireEvent.click(
        screen.getByRole('button', { name: /add consumable to step 1/i })
      );
      fireEvent.change(screen.getByLabelText(/step 1 consumable 2$/i), {
        target: { value: 'consumable-2' },
      });
      fireEvent.change(
        screen.getByLabelText(/step 1 consumable 2 quantity/i),
        { target: { value: '2' } }
      );
      fireEvent.click(
        screen.getByRole('button', { name: /remove step 1 consumable 2/i })
      );

      fireEvent.change(
        screen.getByLabelText(/unassigned consumable 1 quantity/i),
        { target: { value: '3' } }
      );

      fireEvent.click(screen.getByRole('button', { name: /^add step$/i }));
      expect(screen.getByLabelText(/step 3 title/i)).toBeInTheDocument();
      fireEvent.click(
        screen.getByRole('button', { name: /remove step 3/i })
      );
      expect(screen.queryByLabelText(/step 3 title/i)).not.toBeInTheDocument();

      fireEvent.click(
        screen.getByRole('button', { name: /save new version/i })
      );

      await waitFor(() =>
        expect(mockedApiRequest).toHaveBeenCalledWith(
          '/process-templates/template-1',
          {
            method: 'PUT',
            body: {
              name: 'Updated observations',
              description: 'Updated description',
              medicationId: 'med-1',
              consumables: [
                {
                  consumableId: 'consumable-1',
                  quantity: 5,
                  order: 1,
                  stepOrder: 1,
                },
                {
                  consumableId: 'consumable-3',
                  quantity: 1,
                  order: 2,
                  stepOrder: 2,
                },
                { consumableId: 'consumable-2', quantity: 3, order: 3 },
              ],
              steps: [
                {
                  title: 'Updated step',
                  description: 'Now with detail',
                  order: 1,
                  fields: [{ label: 'Pulse', order: 1 }],
                },
                { title: 'Step two', order: 2 },
              ],
            },
          }
        )
      );
      expect(mockPush).toHaveBeenCalledWith('/process-templates');
    });

    it('reassigns and removes unassigned consumables', async () => {
      mockEditLoads(interactiveTemplate);
      render(<EditProcessTemplatePage />);
      await screen.findByDisplayValue('Observations');

      fireEvent.change(screen.getByLabelText(/unassigned consumable 1$/i), {
        target: { value: 'consumable-1' },
      });
      expect(screen.getByLabelText(/unassigned consumable 1$/i)).toHaveValue(
        'consumable-1'
      );

      fireEvent.click(
        screen.getByRole('button', {
          name: /remove unassigned consumable 1/i,
        })
      );
      expect(
        screen.queryByText(/consumables not linked to a step/i)
      ).not.toBeInTheDocument();
    });

    it('shows a continuous supply note instead of a quantity field', async () => {
      mockEditLoads(interactiveTemplate);
      render(<EditProcessTemplatePage />);
      await screen.findByDisplayValue('Observations');

      expect(
        screen.getByText(/continuous supply — stock is not deducted/i)
      ).toBeInTheDocument();
    });

    it('rejects an inactive template version', async () => {
      mockEditLoads({ ...template, isActive: false });

      render(<EditProcessTemplatePage />);

      expect(
        await screen.findByText(
          /only active process template versions can be edited/i
        )
      ).toBeInTheDocument();
    });

    it('reports when no template was selected', async () => {
      setTemplateId(null);

      render(<EditProcessTemplatePage />);

      expect(
        await screen.findByText(/no process template was selected/i)
      ).toBeInTheDocument();
      expect(mockedApiRequest).not.toHaveBeenCalled();
    });

    it('handles load 401s and generic load errors', async () => {
      mockedApiRequest.mockRejectedValue(new MockApiError('expired', 401));
      const first = render(<EditProcessTemplatePage />);
      await waitFor(() =>
        expect(mockPush).toHaveBeenCalledWith('/login?expired=1')
      );
      first.unmount();

      jest.clearAllMocks();
      mockedApiRequest.mockReset();
      mockedApiRequest.mockRejectedValue(new MockApiError('Denied', 403));
      const second = render(<EditProcessTemplatePage />);
      expect(await screen.findByText('Denied')).toBeInTheDocument();
      second.unmount();

      jest.clearAllMocks();
      mockedApiRequest.mockReset();
      mockedApiRequest.mockRejectedValue('offline');
      render(<EditProcessTemplatePage />);
      expect(
        await screen.findByText('Unable to load process template')
      ).toBeInTheDocument();
    });

    it('validates required name, step titles, and step order', async () => {
      mockEditLoads(interactiveTemplate);
      const first = render(<EditProcessTemplatePage />);
      await screen.findByDisplayValue('Observations');
      fireEvent.change(screen.getByLabelText(/^name$/i), {
        target: { value: '   ' },
      });
      fireEvent.click(
        screen.getByRole('button', { name: /save new version/i })
      );
      expect(
        await screen.findByText(/template name is required/i)
      ).toBeInTheDocument();
      first.unmount();

      mockEditLoads(interactiveTemplate);
      const second = render(<EditProcessTemplatePage />);
      await screen.findByDisplayValue('Observations');
      fireEvent.change(screen.getByLabelText(/step 1 title/i), {
        target: { value: '' },
      });
      fireEvent.click(
        screen.getByRole('button', { name: /save new version/i })
      );
      expect(
        await screen.findByText(/every step needs a title/i)
      ).toBeInTheDocument();
      second.unmount();

      mockEditLoads(interactiveTemplate);
      render(<EditProcessTemplatePage />);
      await screen.findByDisplayValue('Observations');
      fireEvent.change(screen.getByLabelText(/step 1 order/i), {
        target: { value: '0' },
      });
      fireEvent.click(
        screen.getByRole('button', { name: /save new version/i })
      );
      expect(
        await screen.findByText(
          /step order must be a whole number of 1 or more/i
        )
      ).toBeInTheDocument();
    });

    it('validates step and unassigned consumables', async () => {
      mockEditLoads(interactiveTemplate);
      const first = render(<EditProcessTemplatePage />);
      await screen.findByDisplayValue('Observations');
      fireEvent.click(
        screen.getByRole('button', { name: /add consumable to step 2/i })
      );
      fireEvent.click(
        screen.getByRole('button', { name: /save new version/i })
      );
      expect(
        await screen.findByText(/each consumable on step 2 needs a selection/i)
      ).toBeInTheDocument();
      first.unmount();

      mockEditLoads({
        ...interactiveTemplate,
        consumables: [
          {
            id: 'tc-u',
            consumableId: '',
            quantity: 1,
            order: 1,
            stepOrder: null,
            consumable: consumables[0],
          },
        ],
      });
      render(<EditProcessTemplatePage />);
      await screen.findByDisplayValue('Observations');
      fireEvent.click(
        screen.getByRole('button', { name: /save new version/i })
      );
      expect(
        await screen.findByText(/each unassigned consumable needs a selection/i)
      ).toBeInTheDocument();
    });

    it('rejects duplicate consumables across the template', async () => {
      mockEditLoads(interactiveTemplate);
      render(<EditProcessTemplatePage />);
      await screen.findByDisplayValue('Observations');
      fireEvent.click(
        screen.getByRole('button', { name: /add consumable to step 2/i })
      );
      fireEvent.change(screen.getByLabelText(/step 2 consumable 2$/i), {
        target: { value: 'consumable-1' },
      });
      fireEvent.click(
        screen.getByRole('button', { name: /save new version/i })
      );
      expect(
        await screen.findByText(
          /each consumable can only appear once across the template/i
        )
      ).toBeInTheDocument();
    });

    it('handles submit 401s and generic submit errors', async () => {
      mockEditLoads(interactiveTemplate, (path, options) => {
        if (
          path === '/process-templates/template-1' &&
          options?.method === 'PUT'
        ) {
          throw new MockApiError('expired', 401);
        }
        return undefined;
      });
      const first = render(<EditProcessTemplatePage />);
      await screen.findByDisplayValue('Observations');
      fireEvent.click(
        screen.getByRole('button', { name: /save new version/i })
      );
      await waitFor(() =>
        expect(mockPush).toHaveBeenCalledWith('/login?expired=1')
      );
      first.unmount();

      jest.clearAllMocks();
      mockEditLoads(interactiveTemplate, (path, options) => {
        if (
          path === '/process-templates/template-1' &&
          options?.method === 'PUT'
        ) {
          throw 'offline';
        }
        return undefined;
      });
      render(<EditProcessTemplatePage />);
      await screen.findByDisplayValue('Observations');
      fireEvent.click(
        screen.getByRole('button', { name: /save new version/i })
      );
      expect(
        await screen.findByText('Unable to update process template')
      ).toBeInTheDocument();
    });
  });

  describe('NewProcessTemplatePage', () => {
    beforeEach(() => {
      mockedGetUser.mockReturnValue({ ...user, role: 'ADMIN' });
    });

    it('blocks template creation for non-admin users', async () => {
      mockedGetUser.mockReturnValue(user);

      render(<NewProcessTemplatePage />);

      expect(
        await screen.findByText(/only administrators can create process templates/i)
      ).toBeInTheDocument();
      expect(mockedApiRequest).not.toHaveBeenCalled();
      expect(screen.queryByLabelText(/^name$/i)).not.toBeInTheDocument();
    });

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

    it('handles option-load 401s and generic errors', async () => {
      mockedApiRequest.mockRejectedValue(new MockApiError('expired', 401));
      const first = render(<NewProcessTemplatePage />);
      await waitFor(() =>
        expect(mockPush).toHaveBeenCalledWith('/login?expired=1')
      );
      first.unmount();

      jest.clearAllMocks();
      mockedApiRequest.mockReset();
      mockedApiRequest.mockRejectedValue('offline');
      render(<NewProcessTemplatePage />);
      expect(await screen.findByText('Unable to load options')).toBeInTheDocument();
    });

    it('validates step order and consumable conflicts', async () => {
      const first = render(<NewProcessTemplatePage />);
      await screen.findByRole('option', { name: /immunoglobulin/i });
      fireEvent.change(screen.getByLabelText(/^name$/i), {
        target: { value: 'Infusion' },
      });
      fireEvent.change(screen.getByLabelText(/step 1 title/i), {
        target: { value: 'Step one' },
      });
      fireEvent.change(screen.getByLabelText(/step 1 order/i), {
        target: { value: '0' },
      });
      fireEvent.click(
        screen.getByRole('button', { name: /create process template/i })
      );
      expect(
        await screen.findByText(
          /step order must be a whole number of 1 or more/i
        )
      ).toBeInTheDocument();
      first.unmount();

      jest.clearAllMocks();
      const second = render(<NewProcessTemplatePage />);
      await screen.findByRole('option', { name: /immunoglobulin/i });
      fireEvent.change(screen.getByLabelText(/^name$/i), {
        target: { value: 'Infusion' },
      });
      fireEvent.change(screen.getByLabelText(/step 1 title/i), {
        target: { value: 'Step one' },
      });
      fireEvent.click(screen.getByRole('button', { name: /^add step$/i }));
      fireEvent.change(screen.getByLabelText(/step 2 title/i), {
        target: { value: 'Step two' },
      });
      fireEvent.change(screen.getByLabelText(/step 2 order/i), {
        target: { value: '1' },
      });
      fireEvent.click(
        screen.getByRole('button', { name: /create process template/i })
      );
      expect(
        await screen.findByText(/step order numbers must be unique/i)
      ).toBeInTheDocument();
      second.unmount();

      jest.clearAllMocks();
      const third = render(<NewProcessTemplatePage />);
      await screen.findByRole('option', { name: /immunoglobulin/i });
      fireEvent.change(screen.getByLabelText(/^name$/i), {
        target: { value: 'Infusion' },
      });
      fireEvent.change(screen.getByLabelText(/step 1 title/i), {
        target: { value: 'Step one' },
      });
      fireEvent.click(
        screen.getByRole('button', { name: /add consumable to step 1/i })
      );
      fireEvent.click(
        screen.getByRole('button', { name: /create process template/i })
      );
      expect(
        await screen.findByText(/each consumable on step 1 needs a selection/i)
      ).toBeInTheDocument();
      third.unmount();

      jest.clearAllMocks();
      render(<NewProcessTemplatePage />);
      await screen.findByRole('option', { name: /immunoglobulin/i });
      fireEvent.change(screen.getByLabelText(/^name$/i), {
        target: { value: 'Infusion' },
      });
      fireEvent.change(screen.getByLabelText(/step 1 title/i), {
        target: { value: 'Step one' },
      });
      fireEvent.click(
        screen.getByRole('button', { name: /add consumable to step 1/i })
      );
      fireEvent.change(screen.getByLabelText(/step 1 consumable 1$/i), {
        target: { value: 'consumable-1' },
      });
      fireEvent.click(screen.getByRole('button', { name: /^add step$/i }));
      fireEvent.change(screen.getByLabelText(/step 2 title/i), {
        target: { value: 'Step two' },
      });
      fireEvent.click(
        screen.getByRole('button', { name: /add consumable to step 2/i })
      );
      fireEvent.change(screen.getByLabelText(/step 2 consumable 1$/i), {
        target: { value: 'consumable-1' },
      });
      fireEvent.click(
        screen.getByRole('button', { name: /create process template/i })
      );
      expect(
        await screen.findByText(
          /each consumable can only appear once across the template/i
        )
      ).toBeInTheDocument();
    });

    it('adds and removes steps, fields, and consumables', async () => {
      render(<NewProcessTemplatePage />);
      await screen.findByRole('option', { name: /immunoglobulin/i });

      fireEvent.click(screen.getByRole('button', { name: /^add step$/i }));
      expect(screen.getByLabelText(/step 2 title/i)).toBeInTheDocument();

      fireEvent.click(
        screen.getAllByRole('button', { name: /add recordable field/i })[0]
      );
      expect(
        screen.getByLabelText(/step 1 recordable field 1/i)
      ).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /remove field/i }));
      expect(
        screen.queryByLabelText(/step 1 recordable field 1/i)
      ).not.toBeInTheDocument();

      fireEvent.click(
        screen.getByRole('button', { name: /add consumable to step 1/i })
      );
      expect(screen.getByLabelText(/step 1 consumable 1$/i)).toBeInTheDocument();
      fireEvent.click(
        screen.getByRole('button', { name: /remove step 1 consumable 1/i })
      );
      expect(
        screen.queryByLabelText(/step 1 consumable 1$/i)
      ).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /remove step 2/i }));
      expect(screen.queryByLabelText(/step 2 title/i)).not.toBeInTheDocument();
    });

    it('redirects when template creation expires', async () => {
      mockedApiRequest.mockImplementation(
        async (path: string, options?: { method?: string }) => {
          if (path === '/medications') return medications;
          if (path === '/consumables') return consumables;
          if (path === '/process-templates' && options?.method === 'POST') {
            throw new MockApiError('expired', 401);
          }
          return {};
        }
      );

      render(<NewProcessTemplatePage />);
      await screen.findByRole('option', { name: /immunoglobulin/i });
      fireEvent.change(screen.getByLabelText(/^name$/i), {
        target: { value: 'Infusion' },
      });
      fireEvent.change(screen.getByLabelText(/step 1 title/i), {
        target: { value: 'Step one' },
      });
      fireEvent.click(
        screen.getByRole('button', { name: /create process template/i })
      );

      await waitFor(() =>
        expect(mockPush).toHaveBeenCalledWith('/login?expired=1')
      );
    });
  });
});
