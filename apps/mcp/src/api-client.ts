/**
 * Tenký klient na REST API EventOS. MCP nástroje NIKDY nesahají přímo do databáze –
 * vše jde přes API s tokenem uživatele, takže oprávnění hlídá backend na jednom místě.
 */
export interface ApiClientOptions {
  baseUrl: string;
  token?: string;
  email?: string;
  password?: string;
  signal?: AbortSignal;
}

export class EventosApiClient {
  private token?: string;

  constructor(private readonly opts: ApiClientOptions) {
    this.token = opts.token || undefined;
  }

  static fromEnv(): EventosApiClient {
    return new EventosApiClient({
      baseUrl: process.env.EVENTOS_API_URL ?? 'http://localhost:3000/api',
      token: process.env.EVENTOS_TOKEN,
      email: process.env.EVENTOS_EMAIL ?? 'organizator@eventos.local',
      password: process.env.EVENTOS_PASSWORD ?? 'eventos123',
    });
  }

  /**
   * Klient jednoho Bearer tokenu. Nepřebírá e-mail ani heslo, aby HTTP požadavek
   * nemohl spadnout na demo přihlášení jiného uživatele.
   */
  withToken(token: string): EventosApiClient {
    return new EventosApiClient({ baseUrl: this.opts.baseUrl, token });
  }

  static forBearer(baseUrl: string, token: string, signal?: AbortSignal): EventosApiClient {
    return new EventosApiClient({ baseUrl, token, signal });
  }

  private async ensureToken(): Promise<string> {
    if (this.token) return this.token;
    if (!this.opts.email || !this.opts.password)
      throw new Error('Chybí EVENTOS_TOKEN nebo EVENTOS_EMAIL/PASSWORD');
    const res = await fetch(`${this.opts.baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: this.opts.email, password: this.opts.password }),
    });
    if (!res.ok) throw new Error(`Přihlášení do API selhalo (${res.status})`);
    const data = (await res.json()) as { accessToken: string };
    this.token = data.accessToken;
    return this.token;
  }

  async request<T>(
    method: string,
    path: string,
    body?: unknown,
    query?: Record<string, unknown>,
  ): Promise<T> {
    const token = await this.ensureToken();
    const url = new URL(`${this.opts.baseUrl}${path}`);
    for (const [k, v] of Object.entries(query ?? {})) {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
    }
    const res = await fetch(url, {
      method,
      signal: AbortSignal.any([AbortSignal.timeout(15_000), ...(this.opts.signal ? [this.opts.signal] : [])]),
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let data: unknown;
    try {
      data = text ? JSON.parse(text) : undefined;
    } catch {
      throw new Error(`API ${method} ${path} vrátilo neplatný JSON (${res.status})`);
    }
    if (!res.ok) {
      const message = (data as { message?: string } | undefined)?.message ?? res.statusText;
      throw new Error(`API ${method} ${path} → ${res.status}: ${message}`);
    }
    return data as T;
  }

  get<T>(path: string, query?: Record<string, unknown>) {
    return this.request<T>('GET', path, undefined, query);
  }

  post<T>(path: string, body?: unknown) {
    return this.request<T>('POST', path, body);
  }
}
