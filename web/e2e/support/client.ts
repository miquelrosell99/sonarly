import { readFileSync } from 'node:fs';

export interface FullServerState {
  port: number;
  baseURL: string;
  tempRoot: string;
  libraryPath: string;
  secondLibraryPath: string;
  dataDir: string;
  dbPath: string;
  ingestPath: string;
  admin: { username: string; password: string };
}

export function getBaseURL(): string {
  return (process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:3100').replace(/\/$/, '');
}

export function readServerState(): FullServerState {
  const port = Number(new URL(getBaseURL()).port || 3100);
  const raw = readFileSync(`/tmp/sonarly-full-e2e-${port}-state.json`, 'utf8');
  return JSON.parse(raw) as FullServerState;
}

export interface ApiResult {
  status: number;
  data: any;
  headers: Headers;
  text: string;
}

export class ApiJar {
  private cookies = new Map<string, string>();
  constructor(public readonly baseURL = getBaseURL()) {}

  private cookieHeader(): string {
    return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  }

  async request(method: string, pathname: string, body?: unknown, extraHeaders?: Record<string, string>): Promise<ApiResult> {
    const headers: Record<string, string> = { ...extraHeaders };
    if (this.cookieHeader()) headers.cookie = this.cookieHeader();
    if (body !== undefined && !(body instanceof FormData) && typeof body !== 'string') {
      headers['content-type'] = 'application/json';
    } else if (typeof body === 'string' && !headers['content-type']) {
      headers['content-type'] = 'application/json';
    }
    const res = await fetch(this.baseURL + pathname, {
      method,
      headers,
      body: body === undefined ? undefined : typeof body === 'string' || body instanceof FormData ? body : JSON.stringify(body),
      redirect: 'manual',
    });
    for (const sc of res.headers.getSetCookie?.() ?? []) {
      const pair = sc.split(';')[0];
      const idx = pair.indexOf('=');
      if (idx > 0) this.cookies.set(pair.slice(0, idx).trim(), pair.slice(idx + 1).trim());
    }
    const text = await res.text();
    let data: any = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    return { status: res.status, data, headers: res.headers, text };
  }

  get(pathname: string) { return this.request('GET', pathname); }
  post(pathname: string, body?: unknown) { return this.request('POST', pathname, body); }
  put(pathname: string, body?: unknown) { return this.request('PUT', pathname, body); }
  patch(pathname: string, body?: unknown) { return this.request('PATCH', pathname, body); }
  delete(pathname: string) { return this.request('DELETE', pathname); }
}

export async function loginJar(username: string, password: string): Promise<ApiJar> {
  const jar = new ApiJar();
  const res = await jar.post('/api/login', { username, password });
  if (res.status !== 200) throw new Error(`login for ${username} failed: ${res.status} ${res.text}`);
  return jar;
}

export function firstArray<T = any>(data: any, preferredKey?: string): T[] {
  if (Array.isArray(data)) return data as T[];
  if (data && preferredKey && Array.isArray(data[preferredKey])) return data[preferredKey] as T[];
  for (const v of Object.values(data ?? {})) if (Array.isArray(v)) return v as T[];
  return [];
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
