// The pool's credentials client, pinned to the kit's profile (databricks-solutions/lakebase-scm-utils#12).
// getConnection's pool output used to mint ONE token and pass it as a fixed password, so a long-lived pool
// failed about an hour in. It now hands @databricks/lakebase this client, so the pool rotates its token
// itself; the client resolves the SAME profile the kit's CLI wrapper uses (never the SDK's host lookup,
// which picks the wrong profile when several match a host).
import { describe, it, expect } from "vitest";
import { pinnedPoolConfig, pinnedWorkspaceClient } from "../../scripts/lakebase/pinned-workspace-client.js";

function fakes() {
  const seen: { resolved: unknown[]; credentialsFor: unknown[]; fetched: { url: string; auth: string | null; method: string }[] } = {
    resolved: [],
    credentialsFor: [],
    fetched: [],
  };
  let n = 0;
  const deps = {
    resolveProfile: async (opts: { profile?: string; noProfile?: boolean }) => {
      seen.resolved.push(opts);
      return { host: "dbc-example.cloud.databricks.com", authType: "databricks-cli" };
    },
    credentialsFor: (profile: unknown) => {
      seen.credentialsFor.push(profile);
      return { authHeaders: async () => [{ key: "Authorization", value: `Bearer t${++n}` }] };
    },
    fetch: async (url: URL, init: RequestInit) => {
      seen.fetched.push({ url: String(url), auth: new Headers(init.headers).get("Authorization"), method: String(init.method) });
      return new Response('{"token":"pg-token","expire_time":"2026-12-31T00:00:00Z"}', { status: 200 });
    },
  };
  return { seen, deps };
}

describe("pinnedWorkspaceClient", () => {
  it("resolves the pinned profile (not a host lookup) and signs each request with that profile's credentials", async () => {
    const { seen, deps } = fakes();
    const client = pinnedWorkspaceClient({ profile: "dev-profile" }, deps);
    const r1 = await client.request({ method: "POST", path: "/api/2.0/postgres/credentials", body: "{}" });
    await client.request({ method: "POST", path: "/api/2.0/postgres/credentials", body: "{}" });
    expect(r1.status).toBe(200);
    expect(seen.resolved).toEqual([{ profile: "dev-profile" }]); // resolved once, by name
    expect(seen.credentialsFor).toEqual([{ host: "https://dbc-example.cloud.databricks.com", authType: "databricks-cli" }]);
    expect(seen.fetched.map((f) => f.url)).toEqual([
      "https://dbc-example.cloud.databricks.com/api/2.0/postgres/credentials",
      "https://dbc-example.cloud.databricks.com/api/2.0/postgres/credentials",
    ]);
    // the credentials are asked for headers on EVERY request, so a rotated token is used as it rotates
    expect(seen.fetched.map((f) => f.auth)).toEqual(["Bearer t1", "Bearer t2"]);
  });

  it("an API error surfaces with its status, and a failed profile resolve is retried on the next request", async () => {
    const { deps } = fakes();
    let fail = true;
    const client = pinnedWorkspaceClient(
      { profile: "dev-profile" },
      {
        ...deps,
        resolveProfile: async (o: { profile?: string; noProfile?: boolean }) => {
          if (fail) {
            fail = false;
            throw new Error(`profile ${o.profile} not found`);
          }
          return deps.resolveProfile(o);
        },
        fetch: async () => new Response("nope", { status: 403 }),
      },
    );
    await expect(client.request({ method: "POST", path: "/x" })).rejects.toThrow(/profile dev-profile not found/);
    await expect(client.request({ method: "POST", path: "/x" })).rejects.toThrow(/POST \/x failed with 403: nope/);
  });

  it("with no profile (CI env auth) it reads no config file and targets the given host", async () => {
    const { seen, deps } = fakes();
    const client = pinnedWorkspaceClient({ host: "https://ci-host.cloud.databricks.com/" }, deps);
    await client.request({ method: "POST", path: "/api/2.0/postgres/credentials" });
    expect(seen.resolved).toEqual([{ noProfile: true }]);
    expect(seen.fetched[0].url).toBe("https://ci-host.cloud.databricks.com/api/2.0/postgres/credentials");
  });

  it("refuses an empty profile (it would fall back to the SDK's own profile choice)", () => {
    expect(() => pinnedWorkspaceClient({ profile: "" })).toThrow(/profile/);
  });
});

describe("pinnedPoolConfig (getConnection's CLI pool output)", () => {
  it("hands lakebase the pinned client and the endpoint, never a fixed password", () => {
    const cfg = pinnedPoolConfig({
      endpointPath: "projects/p/branches/b/endpoints/primary",
      host: "ep-1.database.cloud.databricks.com",
      database: "databricks_postgres",
      user: "dev@example.com",
      target: { profile: "dev-profile", host: "https://dbc-example.cloud.databricks.com" },
    });
    expect(cfg).not.toHaveProperty("password");
    expect(cfg).toMatchObject({
      endpoint: "projects/p/branches/b/endpoints/primary",
      host: "ep-1.database.cloud.databricks.com",
      database: "databricks_postgres",
      user: "dev@example.com",
    });
    expect(typeof cfg.workspaceClient.request).toBe("function");
  });
});
