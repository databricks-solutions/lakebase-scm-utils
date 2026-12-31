/**
 * The credentials client getConnection hands @databricks/lakebase for the pool output.
 *
 * @databricks/lakebase rotates a pool's OAuth token itself when it is given a request-capable
 * workspace client, so a long-lived pool keeps connecting past the first token's expiry. Its own
 * default client resolves the SDK's default profile (DATABRICKS_CONFIG_PROFILE or DEFAULT), which
 * is not the profile the kit's CLI wrapper resolved, and fails when several profiles match the
 * workspace host. This client resolves the SAME profile and host the wrapper uses
 * (buildInvocation), so the pool authenticates as every other kit call does.
 *
 * Kept out of the barrel: an internal of get-connection.
 */
import type { Profile, ProfileOptions } from "@databricks/sdk-core/profiles";

/** The request shape @databricks/lakebase's RequestCapableWorkspaceClient takes. */
export interface PinnedRequest {
  method: string;
  path: string;
  headers?: Headers;
  body?: string;
}

export interface PinnedWorkspaceClient {
  request(req: PinnedRequest): Promise<Response>;
}

export interface PinnedTarget {
  /** The profile the kit's CLI wrapper resolved. Absent: environment auth only (CI), no config file. */
  profile?: string;
  /** The workspace host the wrapper targets; overrides the profile's host when given. */
  host?: string;
}

interface Header {
  key: string;
  value: string;
}

export interface PinnedClientDeps {
  resolveProfile: (opts: ProfileOptions) => Promise<Profile>;
  credentialsFor: (profile: Profile) => { authHeaders(): Promise<Header[]> };
  fetch: (url: URL, init: RequestInit) => Promise<Response>;
}

const sdkDeps: PinnedClientDeps = {
  // The modular SDK is ESM-only: load it on first use (the CJS build bundles it).
  resolveProfile: async (opts) => (await import("@databricks/sdk-core/profiles")).resolve(opts),
  credentialsFor: (profile) => {
    let credentials: Promise<{ authHeaders(): Promise<Header[]> }> | undefined;
    return {
      authHeaders: async () => {
        credentials ??= import("@databricks/sdk-auth/credentials").then(({ defaultCredentials }) =>
          defaultCredentials({ profile }),
        );
        return (await credentials).authHeaders();
      },
    };
  },
  fetch: (url, init) => fetch(url, init),
};

export function pinnedWorkspaceClient(target: PinnedTarget, deps: PinnedClientDeps = sdkDeps): PinnedWorkspaceClient {
  if (target.profile !== undefined && target.profile.trim() === "") {
    throw new Error("pinnedWorkspaceClient: an empty profile would fall back to the SDK's own profile choice");
  }
  let resolved: Promise<{ host: string; authHeaders(): Promise<Header[]> }> | undefined;
  const resolveOnce = () => {
    resolved ??= (async () => {
      const profile = await deps.resolveProfile(target.profile ? { profile: target.profile } : { noProfile: true });
      const rawHost = (target.host ?? profile.host ?? "").trim();
      if (!rawHost) {
        throw new Error(
          target.profile
            ? `profile ${target.profile} has no host, and no workspace host was given`
            : "no Databricks profile and no workspace host: set DATABRICKS_HOST or DATABRICKS_CONFIG_PROFILE",
        );
      }
      const host = (/^https?:\/\//i.test(rawHost) ? rawHost : `https://${rawHost}`).replace(/\/+$/, "");
      const credentials = deps.credentialsFor({ ...profile, host });
      return { host, authHeaders: () => credentials.authHeaders() };
    })().catch((error) => {
      resolved = undefined; // a failed resolve (e.g. an expired CLI login) is retried on the next request
      throw error;
    });
    return resolved;
  };
  return {
    async request(req) {
      const { host, authHeaders } = await resolveOnce();
      const headers = new Headers(req.headers);
      for (const h of await authHeaders()) headers.set(h.key, h.value);
      const response = await deps.fetch(new URL(req.path, host), { method: req.method, headers, body: req.body });
      if (!response.ok) {
        throw new Error(`Databricks API ${req.method} ${req.path} failed with ${response.status}: ${await response.text()}`);
      }
      return response;
    },
  };
}

/**
 * The createLakebasePool config for the CLI/kit pool output: the endpoint plus the pinned client,
 * so lakebase mints and rotates the token itself. No `password`: a fixed one disables rotation.
 */
export function pinnedPoolConfig(args: {
  endpointPath: string;
  host: string;
  database: string;
  user: string;
  target: PinnedTarget;
}): { endpoint: string; host: string; database: string; user: string; workspaceClient: PinnedWorkspaceClient } {
  return {
    endpoint: args.endpointPath,
    host: args.host,
    database: args.database,
    user: args.user,
    workspaceClient: pinnedWorkspaceClient(args.target),
  };
}
