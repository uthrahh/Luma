import { describe, expect, it } from "vitest";
import { MemoryServer } from "../src/memory-server";
import { type AuthSession, NotSignedInError, SupabaseClient, SupabaseError } from "../src/supabase";
import { SyncEngine, type PushRow } from "../src/sync";
import { fakeTime, openStore } from "./helpers";

const URL = "https://example.supabase.co";
const KEY = "sb_publishable_test";

/**
 * Just enough of Supabase's auth and REST API to run the client against
 * MemoryServer, which has exactly the rules of the SQL migration.
 */
function fakeSupabase(now: () => number) {
  const users = new Map<string, { id: string; password: string }>();
  const servers = new Map<string, MemoryServer>();
  const tokens = new Map<string, { userId: string; expiresAt: number }>();
  const refreshTokens = new Map<string, string>();
  const calls: string[] = [];
  let next = 0;

  const issue = (userId: string, email: string) => {
    next += 1;
    const access = `access-${next}`;
    const refresh = `refresh-${next}`;
    tokens.set(access, { userId, expiresAt: now() + 3_600_000 });
    refreshTokens.set(refresh, userId);
    return {
      access_token: access,
      refresh_token: refresh,
      expires_in: 3600,
      user: { id: userId, email },
    };
  };
  const reply = (status: number, body: unknown) => ({
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
  });

  const fetch = async (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => {
    const path = url.slice(URL.length);
    calls.push(`${init.method} ${path.split("?")[0]}`);
    if (init.headers.apikey !== KEY) return reply(401, { message: "Invalid API key" });
    const body = init.body ? (JSON.parse(init.body) as Record<string, string>) : {};

    if (path === "/auth/v1/signup") {
      if (users.has(body.email!))
        return reply(422, { code: 422, error_code: "user_already_exists", msg: "User already registered" });
      const id = `user-${users.size + 1}`;
      users.set(body.email!, { id, password: body.password! });
      servers.set(id, new MemoryServer(now));
      return reply(200, issue(id, body.email!));
    }
    if (path === "/auth/v1/token?grant_type=password") {
      const user = users.get(body.email!);
      if (!user || user.password !== body.password) {
        return reply(400, { error_code: "invalid_credentials", msg: "Invalid login credentials" });
      }
      return reply(200, issue(user.id, body.email!));
    }
    if (path === "/auth/v1/token?grant_type=refresh_token") {
      const userId = refreshTokens.get(body.refresh_token!);
      if (!userId) return reply(400, { error_code: "refresh_token_not_found", msg: "Invalid Refresh Token" });
      refreshTokens.delete(body.refresh_token!);
      return reply(200, issue(userId, [...users].find(([, u]) => u.id === userId)![0]));
    }
    if (path === "/auth/v1/logout") return reply(204, null);

    const token = tokens.get((init.headers.Authorization ?? "").replace("Bearer ", ""));
    if (!token || token.expiresAt <= now()) return reply(401, { code: "PGRST301", message: "JWT expired" });
    const server = servers.get(token.userId)!;
    if (path === "/rest/v1/rpc/sync_push") {
      return reply(200, server.push((body as unknown as { rows: PushRow[] }).rows));
    }
    if (path.startsWith("/rest/v1/records?")) {
      const q = new URLSearchParams(path.split("?")[1]);
      const after = q.get("server_seq")!.replace("gt.", "");
      const limit = Number(q.get("limit"));
      // PostgREST returns snake_case columns including server_seq; read one row at a time to know each seq.
      const rows = [];
      let cursor: string | null = after === "0" ? null : after;
      while (rows.length < limit) {
        const page = server.pull(cursor, 1);
        const r = page.rows[0];
        if (!r) break;
        cursor = page.cursor;
        rows.push({
          id: r.id,
          kind: r.kind,
          data: r.data,
          created_at: r.createdAt,
          updated_at: r.updatedAt,
          deleted_at: r.deletedAt,
          device_id: r.deviceId,
          server_seq: Number(cursor),
        });
      }
      return reply(200, rows);
    }
    return reply(404, { message: "Not found" });
  };
  return { fetch, calls, tokens };
}

function memoryStorage() {
  let saved: AuthSession | null = null;
  return {
    load: async () => saved,
    save: async (s: AuthSession | null) => {
      saved = s;
    },
    get value() {
      return saved;
    },
  };
}

describe("Supabase client", () => {
  it("signs up, then syncs two devices of the same account", async () => {
    const time = fakeTime();
    const api = fakeSupabase(time.now);
    const phoneAuth = new SupabaseClient({
      url: URL,
      key: KEY,
      storage: memoryStorage(),
      fetch: api.fetch,
      now: time.now,
    });
    const laptopAuth = new SupabaseClient({
      url: `${URL}/`,
      key: KEY,
      storage: memoryStorage(),
      fetch: api.fetch,
      now: time.now,
    });

    const created = await phoneAuth.signUp(" me@example.com ", "a long password");
    expect(created?.user.email).toBe("me@example.com");
    await laptopAuth.signIn("me@example.com", "a long password");

    const phone = await openStore(time);
    const laptop = await openStore(time);
    for (let i = 0; i < 5; i++) {
      await phone.store.put("task", { title: `Task ${i}` });
      time.advance();
    }
    const pushed = await new SyncEngine(phone.store, phoneAuth.remote(), { pageSize: 2 }).sync();
    expect(pushed.pushed).toBe(5);
    const pulled = await new SyncEngine(laptop.store, laptopAuth.remote(), { pageSize: 2 }).sync();
    expect(pulled.pulled).toBe(5);
    expect(
      laptop.store
        .list("task")
        .map((t) => t.data.title)
        .sort(),
    ).toEqual([0, 1, 2, 3, 4].map((i) => `Task ${i}`));
  });

  it("keeps each account's data apart", async () => {
    const time = fakeTime();
    const api = fakeSupabase(time.now);
    const mine = new SupabaseClient({ url: URL, key: KEY, storage: memoryStorage(), fetch: api.fetch, now: time.now });
    const theirs = new SupabaseClient({
      url: URL,
      key: KEY,
      storage: memoryStorage(),
      fetch: api.fetch,
      now: time.now,
    });
    await mine.signUp("me@example.com", "pw-one-long");
    await theirs.signUp("you@example.com", "pw-two-long");
    const a = await openStore(time);
    await a.store.put("task", { title: "Private to me" });
    await new SyncEngine(a.store, mine.remote()).sync();
    const b = await openStore(time);
    const report = await new SyncEngine(b.store, theirs.remote()).sync();
    expect(report.pulled).toBe(0);
  });

  it("refreshes an expiring token before calling, and saves the new session", async () => {
    const time = fakeTime();
    const api = fakeSupabase(time.now);
    const storage = memoryStorage();
    const client = new SupabaseClient({ url: URL, key: KEY, storage, fetch: api.fetch, now: time.now });
    const first = await client.signIn("me@example.com", "x").catch((e: unknown) => e);
    expect(first).toBeInstanceOf(SupabaseError);
    expect((first as SupabaseError).message).toBe("Invalid login credentials");

    const session = await client.signUp("me@example.com", "a long password");
    time.advance(3_600_000 - 30_000); // within the refresh margin
    await client.remote().pull(null, 10);
    expect(api.calls).toContain("POST /auth/v1/token");
    expect(storage.value?.accessToken).not.toBe(session?.accessToken);
  });

  it("retries once with a fresh token when the server says the token expired", async () => {
    const time = fakeTime();
    const api = fakeSupabase(time.now);
    const client = new SupabaseClient({
      url: URL,
      key: KEY,
      storage: memoryStorage(),
      fetch: api.fetch,
      now: time.now,
    });
    const session = await client.signUp("me@example.com", "a long password");
    api.tokens.delete(session!.accessToken); // revoked on the server
    const page = await client.remote().pull(null, 10);
    expect(page.rows).toEqual([]);
  });

  it("signs out locally when the refresh token is rejected", async () => {
    const time = fakeTime();
    const api = fakeSupabase(time.now);
    const storage = memoryStorage();
    const client = new SupabaseClient({ url: URL, key: KEY, storage, fetch: api.fetch, now: time.now });
    await client.signUp("me@example.com", "a long password");
    await storage.save({ ...storage.value!, refreshToken: "revoked", expiresAt: time.now() - 1 });
    const fresh = new SupabaseClient({ url: URL, key: KEY, storage, fetch: api.fetch, now: time.now });
    await expect(fresh.remote().pull(null, 10)).rejects.toBeInstanceOf(NotSignedInError);
    expect(storage.value).toBeNull();
    expect(await fresh.session()).toBeNull();
  });

  it("refuses calls when signed out", async () => {
    const time = fakeTime();
    const api = fakeSupabase(time.now);
    const client = new SupabaseClient({
      url: URL,
      key: KEY,
      storage: memoryStorage(),
      fetch: api.fetch,
      now: time.now,
    });
    await expect(client.remote().push([])).resolves.toEqual([]);
    await expect(client.remote().pull(null, 10)).rejects.toBeInstanceOf(NotSignedInError);
    await client.signUp("me@example.com", "a long password");
    await client.signOut();
    expect(await client.session()).toBeNull();
    expect(api.calls.at(-1)).toBe("POST /auth/v1/logout");
  });
});
