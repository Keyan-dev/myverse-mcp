export class BackendApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'BackendApiError';
    this.status = status;
    this.code = code;
  }
}

export type MyVerseApiClient = {
  request(
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    path: string,
    opts?: { query?: Record<string, string | number | boolean | undefined>; body?: unknown }
  ): Promise<unknown>;
};

export function createMyVerseApiClient(baseUrl: string, bearerToken: string): MyVerseApiClient {
  const normalizedBase = baseUrl.replace(/\/+$/, '');

  return {
    async request(method, path, opts = {}) {
      const url = new URL(`${normalizedBase}${path}`);
      if (opts.query) {
        for (const [k, v] of Object.entries(opts.query)) {
          if (v !== undefined) {
            url.searchParams.set(k, String(v));
          }
        }
      }

      const headers: Record<string, string> = {
        Authorization: `Bearer ${bearerToken}`,
        Accept: 'application/json',
      };
      let body: string | undefined;
      if (opts.body !== undefined) {
        headers['Content-Type'] = 'application/json';
        body = JSON.stringify(opts.body);
      }

      const res = await fetch(url, { method, headers, body });
      const text = await res.text();
      let parsed: unknown = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = { raw: text };
      }

      if (!res.ok) {
        const errObj = (parsed as { error?: { code?: string; message?: string } } | null)?.error;
        throw new BackendApiError(
          res.status,
          errObj?.code ?? `HTTP_${res.status}`,
          errObj?.message ?? `Backend request failed with status ${res.status}`
        );
      }

      return parsed;
    },
  };
}
