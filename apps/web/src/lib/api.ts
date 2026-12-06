/**
 * Jednoduchý fetch klient na /api. Token se bere z localStorage (nastavuje AuthProvider).
 * Používej přes TanStack Query: useQuery({ queryKey: ['rooms', q], queryFn: () => api.get<Room[]>('/rooms', q) })
 */
const TOKEN_KEY = 'eventos.token';
const memoryToken = new Map<string, string>();

function browserStorage(): Storage | null {
  try {
    if (typeof localStorage !== 'undefined' && localStorage) return localStorage;
  } catch {
    /* jsdom / Node 26 bez localStorage */
  }
  return null;
}

export const tokenStorage = {
  get: () => browserStorage()?.getItem(TOKEN_KEY) ?? memoryToken.get(TOKEN_KEY) ?? null,
  set: (t: string) => {
    const store = browserStorage();
    if (store) store.setItem(TOKEN_KEY, t);
    else memoryToken.set(TOKEN_KEY, t);
  },
  clear: () => {
    browserStorage()?.removeItem(TOKEN_KEY);
    memoryToken.delete(TOKEN_KEY);
  },
};

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown, query?: object): Promise<T> {
  const url = new URL(`/api${path}`, window.location.origin);
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  }
  const token = tokenStorage.get();
  const res = await fetch(url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    throw new ApiError(res.status, 'Server nevrátil očekávanou odpověď. Zkontrolujte běh API.');
  }
  if (!res.ok) {
    if (res.status === 401 && path !== '/auth/login') window.dispatchEvent(new Event('eventos:unauthorized'));
    throw new ApiError(res.status, data?.message ?? res.statusText, data?.details);
  }
  return data as T;
}

export const api = {
  get: <T>(path: string, query?: object) => request<T>('GET', path, undefined, query),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body),
  patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, body),
  delete: <T>(path: string) => request<T>('DELETE', path),
};
