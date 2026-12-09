import type { ApiErrorBody, AuthTokenResponse } from './types';

export const API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, '') ??
  '/api/v1';

const SESSION_STORAGE_KEY = 'bte_web_session_v1';

export interface StoredSession {
  accessToken: string;
  refreshToken: string;
  user: AuthTokenResponse['user'];
}

export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: Array<{ field?: string; message: string }>,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

export function loadStoredSession(): StoredSession | null {
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (
      typeof parsed.accessToken === 'string' &&
      typeof parsed.refreshToken === 'string' &&
      parsed.user &&
      typeof parsed.user.id === 'string'
    ) {
      return parsed as StoredSession;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveStoredSession(session: StoredSession | null): void {
  try {
    if (!session) {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage write restriction errors
  }
}

type SessionUpdateHandler = (next: StoredSession | null) => void;
let onSessionUpdated: SessionUpdateHandler | null = null;
let onAuthExpiredPrompt: (() => void) | null = null;
let refreshInFlight: Promise<StoredSession | null> | null = null;

export function registerAuthHandlers(handlers: {
  onSessionChange: SessionUpdateHandler;
  onSessionExpired: () => void;
}): void {
  onSessionUpdated = handlers.onSessionChange;
  onAuthExpiredPrompt = handlers.onSessionExpired;
}

async function parseErrorResponse(res: Response): Promise<ApiClientError> {
  const body = (await res.json().catch(() => null)) as ApiErrorBody | null;
  if (body?.error) {
    return new ApiClientError(
      body.error.statusCode ?? res.status,
      body.error.code ?? 'HTTP_ERROR',
      body.error.message ?? res.statusText,
      body.error.details,
    );
  }
  return new ApiClientError(
    res.status,
    res.status === 0 ? 'NETWORK_ERROR' : 'HTTP_ERROR',
    res.statusText || 'Request failed.',
  );
}

async function performSingleFlightRefresh(): Promise<StoredSession | null> {
  if (refreshInFlight) {
    return refreshInFlight;
  }

  refreshInFlight = (async () => {
    const current = loadStoredSession();
    if (!current?.refreshToken) {
      return null;
    }

    try {
      const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: current.refreshToken }),
      });

      if (!res.ok) {
        saveStoredSession(null);
        onSessionUpdated?.(null);
        onAuthExpiredPrompt?.();
        return null;
      }

      const data = (await res.json()) as AuthTokenResponse;
      const updated: StoredSession = {
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
        user: data.user,
      };
      saveStoredSession(updated);
      onSessionUpdated?.(updated);
      return updated;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined>;
  skipAuth?: boolean;
  headers?: Record<string, string>;
}

function buildUrl(
  path: string,
  query?: Record<string, string | number | boolean | undefined>,
): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  if (!query) {
    return `${API_BASE_URL}${cleanPath}`;
  }
  const params = new URLSearchParams();
  for (const [key, val] of Object.entries(query)) {
    if (val !== undefined && val !== '') {
      params.set(key, String(val));
    }
  }
  const qs = params.toString();
  return qs.length > 0 ? `${API_BASE_URL}${cleanPath}?${qs}` : `${API_BASE_URL}${cleanPath}`;
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const url = buildUrl(path, options.query);
  const executeFetch = async (token?: string): Promise<Response> => {
    const headers: Record<string, string> = {
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers ?? {}),
    };
    return fetch(url, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  };

  const session = options.skipAuth ? null : loadStoredSession();
  let res: Response;
  try {
    res = await executeFetch(session?.accessToken);
  } catch (error) {
    throw new ApiClientError(
      0,
      'NETWORK_OFFLINE',
      error instanceof Error ? error.message : 'Unable to reach API server.',
    );
  }

  if (res.status === 401 && !options.skipAuth && session?.refreshToken) {
    const refreshed = await performSingleFlightRefresh();
    if (refreshed) {
      res = await executeFetch(refreshed.accessToken);
    } else {
      throw new ApiClientError(
        401,
        'SESSION_EXPIRED',
        'Session expired. Please sign in again; any offline scan logs remain safely preserved.',
      );
    }
  }

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
}

export async function apiDownloadFile(
  path: string,
  query: Record<string, string | undefined>,
  fallbackFilename: string,
): Promise<void> {
  const url = buildUrl(path, query);
  const execute = (token?: string) =>
    fetch(url, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });

  const session = loadStoredSession();
  let res = await execute(session?.accessToken);
  if (res.status === 401 && session?.refreshToken) {
    const refreshed = await performSingleFlightRefresh();
    if (refreshed) {
      res = await execute(refreshed.accessToken);
    }
  }
  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  const blob = await res.blob();
  const disposition = res.headers.get('Content-Disposition') ?? '';
  const match = /filename="?([^"]+)"?/i.exec(disposition);
  const filename = match?.[1] ?? fallbackFilename;

  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
}
