import type { WireRecord } from "./store";
import type { PullPage, PushResult, PushRow, RemoteAdapter } from "./sync";

/**
 * A small Supabase client: email/password auth plus the two calls sync needs
 * (`sync_push` and reading `records` after a cursor). Plain fetch, no SDK, so it
 * runs the same on the web, on Android and in tests. Talks only to the
 * project's own URL with its publishable key; the user's access token is what
 * row-level security checks.
 */

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  /** Unix ms when the access token expires. */
  expiresAt: number;
  user: { id: string; email: string | null };
}

/** Where the session is kept between launches (the app uses its device-local meta table). */
export interface SessionStorage {
  load(): Promise<AuthSession | null>;
  save(session: AuthSession | null): Promise<void>;
}

export class SupabaseError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = "SupabaseError";
  }
}

export class NotSignedInError extends Error {
  constructor() {
    super("Not signed in");
    this.name = "NotSignedInError";
  }
}

type Fetch = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string },
) => Promise<{
  ok: boolean;
  status: number;
  text(): Promise<string>;
}>;

export interface SupabaseOptions {
  url: string;
  /** The project's publishable (or legacy anon) key. Public by design; RLS protects the data. */
  key: string;
  storage: SessionStorage;
  fetch?: Fetch;
  now?: () => number;
}

/** Refresh this long before the access token expires. */
const REFRESH_MARGIN_MS = 60_000;

const COLUMNS = "id,kind,data,created_at,updated_at,deleted_at,device_id,server_seq";

type ServerRow = {
  id: string;
  kind: string;
  data: Record<string, unknown>;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
  device_id: string;
  server_seq: number;
};

export class SupabaseClient {
  private readonly base: string;
  private readonly fetcher: Fetch;
  private readonly now: () => number;
  private current: AuthSession | null | undefined;
  private refreshing: Promise<AuthSession> | null = null;

  constructor(private readonly options: SupabaseOptions) {
    this.base = options.url.replace(/\/+$/, "");
    this.fetcher = options.fetch ?? ((url, init) => (globalThis as unknown as { fetch: Fetch }).fetch(url, init));
    this.now = options.now ?? Date.now;
  }

  /** The saved session, if any (not checked against the server). */
  async session(): Promise<AuthSession | null> {
    if (this.current === undefined) this.current = await this.options.storage.load().catch(() => null);
    return this.current;
  }

  async signIn(email: string, password: string): Promise<AuthSession> {
    const body = await this.auth("token?grant_type=password", { email: email.trim(), password });
    return this.keep(body);
  }

  /** Creates the account. Returns null when the project asks for the email to be confirmed first. */
  async signUp(email: string, password: string): Promise<AuthSession | null> {
    const body = await this.auth("signup", { email: email.trim(), password });
    if (typeof body.access_token !== "string") return null;
    return this.keep(body);
  }

  async sendPasswordReset(email: string): Promise<void> {
    await this.auth("recover", { email: email.trim() });
  }

  /** Forgets the session on this device and revokes it on the server when online. */
  async signOut(): Promise<void> {
    const session = await this.session();
    this.current = null;
    await this.options.storage.save(null);
    if (!session) return;
    await this.fetcher(`${this.base}/auth/v1/logout`, {
      method: "POST",
      headers: { apikey: this.options.key, Authorization: `Bearer ${session.accessToken}` },
    }).catch(() => undefined);
  }

  /** The sync engine's view of the server. */
  remote(): RemoteAdapter {
    return {
      push: (rows) => this.push(rows),
      pull: (cursor, limit) => this.pull(cursor, limit),
    };
  }

  private async push(rows: readonly PushRow[]): Promise<PushResult[]> {
    if (rows.length === 0) return [];
    const result = await this.rest("POST", "rpc/sync_push", { rows });
    if (!Array.isArray(result)) throw new SupabaseError("Unexpected reply from sync_push", 500);
    return result as PushResult[];
  }

  private async pull(cursor: string | null, limit: number): Promise<PullPage> {
    const after = cursor === null ? 0 : Number(cursor);
    const query =
      `records?select=${COLUMNS}&server_seq=gt.${Number.isFinite(after) ? after : 0}` +
      `&order=server_seq.asc&limit=${limit + 1}`;
    const result = (await this.rest("GET", query)) as ServerRow[];
    const rows = result.slice(0, limit);
    const last = rows.at(-1);
    return {
      rows: rows.map((r): WireRecord => ({
        id: r.id,
        kind: r.kind,
        data: r.data,
        createdAt: Number(r.created_at),
        updatedAt: Number(r.updated_at),
        deletedAt: r.deleted_at === null ? null : Number(r.deleted_at),
        deviceId: r.device_id,
      })),
      cursor: last ? String(last.server_seq) : cursor,
      more: result.length > limit,
    };
  }

  /** A signed-in REST call; refreshes the token first if needed, and once more on a 401. */
  private async rest(method: "GET" | "POST", path: string, body?: unknown, retried = false): Promise<unknown> {
    const token = await this.accessToken();
    const response = await this.fetcher(`${this.base}/rest/v1/${path}`, {
      method,
      headers: {
        apikey: this.options.key,
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (response.status === 401 && !retried) {
      await this.refresh(true);
      return this.rest(method, path, body, true);
    }
    return read(response);
  }

  private async accessToken(): Promise<string> {
    const session = await this.session();
    if (!session) throw new NotSignedInError();
    if (session.expiresAt - REFRESH_MARGIN_MS > this.now()) return session.accessToken;
    return (await this.refresh(false)).accessToken;
  }

  private refresh(force: boolean): Promise<AuthSession> {
    this.refreshing ??= (async () => {
      const session = await this.session();
      if (!session) throw new NotSignedInError();
      if (!force && session.expiresAt - REFRESH_MARGIN_MS > this.now()) return session;
      try {
        return await this.keep(
          await this.auth("token?grant_type=refresh_token", { refresh_token: session.refreshToken }),
        );
      } catch (error) {
        // A refresh token the server rejects will never work again: sign out locally.
        if (error instanceof SupabaseError && error.status >= 400 && error.status < 500) {
          this.current = null;
          await this.options.storage.save(null);
          throw new NotSignedInError();
        }
        throw error;
      }
    })().finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  private async auth(path: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
    const response = await this.fetcher(`${this.base}/auth/v1/${path}`, {
      method: "POST",
      headers: { apikey: this.options.key, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return ((await read(response)) ?? {}) as Record<string, unknown>;
  }

  private async keep(body: Record<string, unknown>): Promise<AuthSession> {
    const user = body.user as { id?: unknown; email?: unknown } | undefined;
    if (
      typeof body.access_token !== "string" ||
      typeof body.refresh_token !== "string" ||
      typeof user?.id !== "string"
    ) {
      throw new SupabaseError("Unexpected reply from sign-in", 500);
    }
    const expiresIn = typeof body.expires_in === "number" ? body.expires_in : 3600;
    const session: AuthSession = {
      accessToken: body.access_token,
      refreshToken: body.refresh_token,
      expiresAt: typeof body.expires_at === "number" ? body.expires_at * 1000 : this.now() + expiresIn * 1000,
      user: { id: user.id, email: typeof user.email === "string" ? user.email : null },
    };
    this.current = session;
    await this.options.storage.save(session);
    return session;
  }
}

async function read(response: { ok: boolean; status: number; text(): Promise<string> }): Promise<unknown> {
  const text = await response.text();
  let body: unknown;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  if (response.ok) return body;
  const b = (body ?? {}) as Record<string, unknown>;
  const message =
    [b.msg, b.error_description, b.message, b.error].find((m): m is string => typeof m === "string" && m.length > 0) ??
    `Request failed (${response.status})`;
  const code = [b.error_code, b.code].find((c): c is string => typeof c === "string");
  throw new SupabaseError(message, response.status, code);
}
