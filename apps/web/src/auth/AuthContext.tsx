import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  apiRequest,
  loadStoredSession,
  registerAuthHandlers,
  saveStoredSession,
  type StoredSession,
} from '../api/client';
import type { AuthTokenResponse, OperatorProfile } from '../api/types';
import { countPendingOfflineLogs } from '../offline/offlineDb';
import {
  clearAllOfflineData,
  subscribeOfflineChanges,
  syncPendingOfflineLogs,
} from '../offline/offlineScannerEngine';
import { AuthContext } from './authContextStore';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<StoredSession | null>(() =>
    loadStoredSession(),
  );
  const [operatorProfile, setOperatorProfile] =
    useState<OperatorProfile | null>(null);
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(0);
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState(false);
  const [logoutPromptOpen, setLogoutPromptOpen] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  const reloadPendingCount = useCallback(async () => {
    try {
      const count = await countPendingOfflineLogs();
      setPendingSyncCount(count);
    } catch {
      setPendingSyncCount(0);
    }
  }, []);

  useEffect(() => {
    registerAuthHandlers({
      onSessionChange: (next) => {
        setSession(next);
        if (next) {
          setSessionExpiredNotice(false);
        }
      },
      onSessionExpired: () => {
        setSessionExpiredNotice(true);
      },
    });
  }, []);

  useEffect(() => {
    void reloadPendingCount();
    return subscribeOfflineChanges(() => {
      void reloadPendingCount();
    });
  }, [reloadPendingCount]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      if (loadStoredSession()?.user) {
        void syncPendingOfflineLogs()
          .then(() => reloadPendingCount())
          .catch(() => undefined);
      }
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [reloadPendingCount]);

  const refreshOperatorProfile = useCallback(async () => {
    const current = loadStoredSession();
    if (!current || current.user.role !== 'OPERATOR_MANAGER') {
      setOperatorProfile(null);
      return;
    }
    try {
      const profile = await apiRequest<OperatorProfile>('/operator/profile');
      setOperatorProfile(profile);
    } catch {
      // Keep cached profile state offline
    }
  }, []);

  useEffect(() => {
    if (session?.user.role === 'OPERATOR_MANAGER') {
      void refreshOperatorProfile();
    } else {
      setOperatorProfile(null);
    }
  }, [session?.user.id, session?.user.role, refreshOperatorProfile]);

  const login = useCallback(
    async (identifier: string, password: string): Promise<AuthTokenResponse> => {
      const data = await apiRequest<AuthTokenResponse>('/auth/login', {
        method: 'POST',
        skipAuth: true,
        body: { identifier, password },
      });
      const nextSession: StoredSession = {
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
        user: data.user,
      };
      saveStoredSession(nextSession);
      setSession(nextSession);
      setSessionExpiredNotice(false);
      return data;
    },
    [],
  );

  const performLogout = useCallback(
    async (clearCache: boolean) => {
      const current = loadStoredSession();
      if (current?.refreshToken) {
        try {
          await apiRequest('/auth/logout', {
            method: 'POST',
            body: { refreshToken: current.refreshToken },
          });
        } catch {
          // Best-effort token revocation offline
        }
      }
      if (clearCache) {
        await clearAllOfflineData();
      }
      saveStoredSession(null);
      setSession(null);
      setOperatorProfile(null);
      setLogoutPromptOpen(false);
      await reloadPendingCount();
    },
    [reloadPendingCount],
  );

  const requestLogout = useCallback(() => {
    if (pendingSyncCount > 0) {
      setLogoutPromptOpen(true);
      return;
    }
    void performLogout(false);
  }, [pendingSyncCount, performLogout]);

  const syncNowFromBanner = useCallback(async () => {
    await syncPendingOfflineLogs();
    await reloadPendingCount();
    setLogoutPromptOpen(false);
  }, [reloadPendingCount]);

  return (
    <AuthContext.Provider
      value={{
        session,
        operatorProfile,
        pendingSyncCount,
        sessionExpiredNotice,
        isOnline,
        login,
        refreshOperatorProfile,
        requestLogout,
        logoutPromptOpen,
        cancelLogoutPrompt: () => setLogoutPromptOpen(false),
        confirmForcedLogout: performLogout,
        syncNowFromBanner,
        dismissExpiredNotice: () => setSessionExpiredNotice(false),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
