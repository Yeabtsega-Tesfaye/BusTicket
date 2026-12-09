import { createContext, useContext } from 'react';
import type { StoredSession } from '../api/client';
import type { AuthTokenResponse, OperatorProfile } from '../api/types';

export interface AuthContextValue {
  session: StoredSession | null;
  operatorProfile: OperatorProfile | null;
  pendingSyncCount: number;
  sessionExpiredNotice: boolean;
  isOnline: boolean;
  login: (identifier: string, password: string) => Promise<AuthTokenResponse>;
  refreshOperatorProfile: () => Promise<void>;
  requestLogout: () => void;
  logoutPromptOpen: boolean;
  cancelLogoutPrompt: () => void;
  confirmForcedLogout: (clearOfflineCache: boolean) => Promise<void>;
  syncNowFromBanner: () => Promise<void>;
  dismissExpiredNotice: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
