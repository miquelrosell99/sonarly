const API_BASE = '/api';

export class ApiError extends Error {
  readonly status: number;
  readonly body: unknown;

  constructor(message: string, status: number, body: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      ...headers,
      ...options.headers,
    },
  });
  if (!res.ok) {
    const text = await res.text();
    let message = text;
    let parsedBody: unknown;
    try {
      const parsed = JSON.parse(text) as { error?: string };
      parsedBody = parsed;
      if (parsed.error) message = parsed.error;
    } catch {
      // Not a JSON body; surface the raw text.
    }
    if (res.status === 401 && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sonarly:unauthorized'));
    }
    throw new ApiError(message || `Request failed (${res.status})`, res.status, parsedBody);
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}
