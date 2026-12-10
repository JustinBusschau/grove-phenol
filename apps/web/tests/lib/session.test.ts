import { getUser, isAuthenticated, logout } from '../../src/lib/auth';
import { requireSession } from '../../src/lib/session';

jest.mock('../../src/lib/auth', () => ({
  getUser: jest.fn(),
  isAuthenticated: jest.fn(),
  logout: jest.fn(),
  SESSION_EXPIRED_PATH: '/login?expired=1',
}));

const mockedGetUser = getUser as jest.MockedFunction<typeof getUser>;
const mockedIsAuthenticated = isAuthenticated as jest.MockedFunction<
  typeof isAuthenticated
>;
const mockedLogout = logout as jest.MockedFunction<typeof logout>;

const user = {
  id: 'user-1',
  email: 'clinician@phenol.local',
  firstName: 'Test',
  lastName: 'Clinician',
  role: 'CLINICIAN',
};

describe('requireSession', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('redirects to login when there is no token', () => {
    mockedIsAuthenticated.mockReturnValue(false);
    const push = jest.fn();

    expect(requireSession(push)).toBeNull();
    expect(push).toHaveBeenCalledWith('/login');
    expect(mockedGetUser).not.toHaveBeenCalled();
    expect(mockedLogout).not.toHaveBeenCalled();
  });

  it('clears inconsistent auth state and redirects to the expired login page', () => {
    mockedIsAuthenticated.mockReturnValue(true);
    mockedGetUser.mockReturnValue(null);
    const push = jest.fn();

    expect(requireSession(push)).toBeNull();
    expect(mockedLogout).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith('/login?expired=1');
  });

  it('returns the signed-in user without redirecting', () => {
    mockedIsAuthenticated.mockReturnValue(true);
    mockedGetUser.mockReturnValue(user);
    const push = jest.fn();

    expect(requireSession(push)).toEqual(user);
    expect(push).not.toHaveBeenCalled();
    expect(mockedLogout).not.toHaveBeenCalled();
  });
});
