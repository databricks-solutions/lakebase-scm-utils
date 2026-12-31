// scripts/ci/resolve-substrate.sh decides where CI installs the substrate from. Seen live: a slow registry
// check for a version published days earlier timed out, was reported as the same-day publish screen, and fell
// back to the GitHub tag, whose tarball carries no built dist, so the next step's npx exited 1 with no detail.
// A version now installs from the registry only (retried), and a version the registry cannot serve fails at
// the resolve step naming the real cause. These run the real script with stub `npm` and `curl` on PATH.
import { afterEach, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(__dirname, "..", "..", "templates", "project", "common", "scripts", "ci", "resolve-substrate.sh");

const dirs: string[] = [];
afterEach(() => {
  while (dirs.length) fs.rmSync(dirs.pop() as string, { recursive: true, force: true });
});

/** A project dir with the given scm-utils-ref, and stub npm/curl whose behavior the case sets. */
function run(opts: { ref?: string; npm: string; curl: string; attempts?: number }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "resolve-substrate-"));
  dirs.push(dir);
  const bin = path.join(dir, "bin");
  fs.mkdirSync(bin);
  const stub = (name: string, body: string) => {
    fs.writeFileSync(path.join(bin, name), `#!/usr/bin/env bash\necho "$*" >> "${dir}/${name}.calls"\n${body}\n`);
    fs.chmodSync(path.join(bin, name), 0o755);
  };
  stub("npm", opts.npm);
  stub("curl", opts.curl);
  if (opts.ref) {
    fs.mkdirSync(path.join(dir, ".lakebase"));
    fs.writeFileSync(path.join(dir, ".lakebase", "scm-utils-ref"), `${opts.ref}\n`);
  }
  const githubEnv = path.join(dir, "github-env");
  const r = spawnSync("bash", [SCRIPT, "v0.3.20"], {
    cwd: dir,
    encoding: "utf8",
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, GITHUB_ENV: githubEnv, SUBSTRATE_RESOLVE_ATTEMPTS: String(opts.attempts ?? 3), SUBSTRATE_RESOLVE_DELAY_SEC: "0" },
  });
  const env = fs.existsSync(githubEnv) ? fs.readFileSync(githubEnv, "utf8") : "";
  const calls = (n: string) => (fs.existsSync(path.join(dir, `${n}.calls`)) ? fs.readFileSync(path.join(dir, `${n}.calls`), "utf8").trim().split("\n").length : 0);
  return { status: r.status, stderr: r.stderr, env, calls };
}

const TARBALL = 'echo "https://registry.npmjs.org/@databricks-solutions/lakebase-scm-utils/-/lakebase-scm-utils-0.3.23.tgz"';

describe("resolve-substrate.sh", () => {
  it("a version the registry serves installs from the registry", () => {
    const r = run({ ref: "v0.3.23", npm: TARBALL, curl: 'printf 206' });
    expect(r.status).toBe(0);
    expect(r.env).toBe("SCM_UTILS_REF=v0.3.23\nSCM_UTILS_NPX_PKG=@databricks-solutions/lakebase-scm-utils@0.3.23\n");
  });

  it("with no ref file, the scaffolded version", () => {
    const r = run({ npm: TARBALL, curl: 'printf 206' });
    expect(r.env).toContain("SCM_UTILS_NPX_PKG=@databricks-solutions/lakebase-scm-utils@0.3.20");
  });

  it("a slow registry is retried, and a later answer installs from the registry", () => {
    // The first tarball request times out (curl exit 28), the second is served.
    const r = run({ ref: "v0.3.23", npm: TARBALL, curl: `n=$(wc -l < "$(dirname "$0")/../curl.calls"); if [ "$n" -le 1 ]; then echo "curl: (28) Operation timed out" >&2; exit 28; fi; printf 206` });
    expect(r.status).toBe(0);
    expect(r.calls("curl")).toBe(2);
    expect(r.stderr).toMatch(/attempt 1\/3: the registry did not serve .*curl exit 28/);
    expect(r.env).toContain("SCM_UTILS_NPX_PKG=@databricks-solutions/lakebase-scm-utils@0.3.23");
  });

  it("a version the registry never serves fails at the resolve step with the real cause, never the GitHub tag", () => {
    const r = run({ ref: "v0.3.23", npm: TARBALL, curl: 'echo "curl: (28) Operation timed out" >&2; exit 28' });
    expect(r.status).toBe(1);
    expect(r.calls("curl")).toBe(3);
    expect(r.stderr).toMatch(/::error::resolve-substrate: cannot install @databricks-solutions\/lakebase-scm-utils@0\.3\.23 from the npm registry after 3 attempts: the registry did not serve .*curl exit 28/);
    expect(r.env).not.toMatch(/github:/);
    expect(r.env).not.toMatch(/SCM_UTILS_NPX_PKG/);
  });

  it("a version listed but held (HTTP 403 for its tarball) names the same-day publish screen", () => {
    const r = run({ ref: "v0.3.27", npm: TARBALL, curl: 'printf 403' });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/lists @databricks-solutions\/lakebase-scm-utils@0\.3\.27 but answers HTTP 403 .*same-day publish screen/);
  });

  it("npm's own error is shown (a version that does not exist)", () => {
    const r = run({ ref: "v9.9.9", npm: 'echo "npm warn config x" >&2; echo "npm error code E404" >&2; echo "npm error 404 No match found for version 9.9.9" >&2; exit 1', curl: "printf 206", attempts: 1 });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/npm view @databricks-solutions\/lakebase-scm-utils@9\.9\.9 failed: npm error code E404 npm error 404 No match found/);
    expect(r.stderr).not.toMatch(/npm warn/);
    expect(r.calls("curl")).toBe(0);
  });

  it("a branch or commit ref installs from GitHub, without asking the registry", () => {
    const r = run({ ref: "one-door/phase-5", npm: "exit 1", curl: "exit 1" });
    expect(r.status).toBe(0);
    expect(r.env).toBe("SCM_UTILS_REF=one-door/phase-5\nSCM_UTILS_NPX_PKG=github:databricks-solutions/lakebase-scm-utils#one-door/phase-5\n");
    expect(r.calls("npm")).toBe(0);
  });
});
