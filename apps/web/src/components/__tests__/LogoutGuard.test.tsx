import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AuthContext, type AuthContextValue } from '../../auth/authContextStore';
import { PortalLayout } from '../PortalLayout';

function buildAuthValue(
  overrides: Partial<AuthContextValue> = {},
): AuthContextValue {
  let promptOpen = false;
  return {
    session: {
      accessToken: 'tok',
      refreshToken: 'ref',
      user: {
        id: 'staff-1',
        fullName: 'Test Staff',
        role: 'OPERATOR_STAFF',
        operatorId: 'op-1',
        preferredLanguage: 'en',
      },
    },
    operatorProfile: null,
    pendingSyncCount: 2,
    sessionExpiredNotice: false,
    isOnline: false,
    login: vi.fn(),
    refreshOperatorProfile: vi.fn(),
    requestLogout: vi.fn(() => {
      promptOpen = true;
    }),
    logoutPromptOpen: promptOpen,
    cancelLogoutPrompt: vi.fn(),
    confirmForcedLogout: vi.fn(),
    syncNowFromBanner: vi.fn(),
    dismissExpiredNotice: vi.fn(),
    ...overrides,
  };
}

describe('PortalLayout FR-077 Logout Guard & Offline Status', () => {
  it('shows pending sync count badge and displays FR-077 confirmation dialog on logout', () => {
    const cancelSpy = vi.fn();
    const forceSpy = vi.fn().mockResolvedValue(undefined);
    const value = buildAuthValue({
      pendingSyncCount: 2,
      logoutPromptOpen: true,
      cancelLogoutPrompt: cancelSpy,
      confirmForcedLogout: forceSpy,
    });

    render(
      <MemoryRouter>
        <AuthContext.Provider value={value}>
          <PortalLayout
            title="Operator Staff (PWA)"
            navItems={[{ to: '/operator/scanner', label: 'QR Scanner (PWA)' }]}
          >
            <p>Scanner Body</p>
          </PortalLayout>
        </AuthContext.Provider>
      </MemoryRouter>,
    );

    expect(screen.getByText('Pending Sync: 2')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(
      screen.getByText(/Unsynchronized Offline Scans Detected/i),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByText('Stay Signed In'));
    expect(cancelSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText('Confirm Logout Anyway'));
    expect(forceSpy).toHaveBeenCalledWith(false);
  });
});
