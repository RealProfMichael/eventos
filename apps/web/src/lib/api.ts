/**
 * Přihlášení patří konkrétnímu oknu nebo kartě prohlížeče.
 * Používej přes TanStack Query: useQuery({ queryKey: ['rooms', q], queryFn: () => api.get<Room[]>('/rooms', q) })
 */
const TOKEN_KEY = 'eventos.token';

export const tokenStorage = {
  get: () => sessionStorage.getItem(TOKEN_KEY),
  set: (t: string) => {
    sessionStorage.setItem(TOKEN_KEY, t);
    localStorage.removeItem(TOKEN_KEY);
  },
  clear: () => {
    sessionStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_KEY);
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

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  query?: object,
  headers?: Record<string, string>,
): Promise<T> {
  const url = new URL(`/api${path}`, window.location.origin);
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  }
  const token = tokenStorage.get();
  const isForm = body instanceof FormData;
  const res = await fetch(url, {
    method,
    headers: {
      ...headers,
      ...(!isForm ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: isForm ? body : body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    throw new ApiError(res.status, 'Server nevrátil očekávanou odpověď. Zkontrolujte běh API.');
  }
  if (!res.ok) {
    if (
      res.status === 401 &&
      token &&
      token === tokenStorage.get() &&
      !['/auth/login', '/auth/register'].includes(path)
    )
      window.dispatchEvent(new Event('eventos:unauthorized'));
    throw new ApiError(
      res.status,
      res.status === 413 ? 'Soubor je příliš velký.' : (data?.message ?? 'Požadavek se nepodařilo vyřídit.'),
      data?.details,
    );
  }
  return data as T;
}

export const api = {
  get: <T>(path: string, query?: object) => request<T>('GET', path, undefined, query),
  post: <T>(path: string, body?: unknown, headers?: Record<string, string>) =>
    request<T>('POST', path, body, undefined, headers),
  patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, body),
  delete: <T>(path: string) => request<T>('DELETE', path),
};
