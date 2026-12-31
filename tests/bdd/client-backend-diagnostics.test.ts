// The client suite's backend diagnostics (kit-owned template `client/consort-backend-diagnostics.ts`).
// A component test that awaits a real `/api` round-trip which never answers fails as a bare "Test timed
// out", with nothing naming the request. The fetch shim records every /api call's start and end, the
// global setup keeps the backend's own output, and a failed suite prints which requests never answered or
// were slow, plus the backend log tail, so the stalled endpoint is visible in the CI log and the verify.
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import {
  API_LOG,
  BACKEND_LOG,
  apiCallEnded,
  apiCallStarted,
  backendDiagnostics,
  resetBackendDiagnostics,
} from "../../templates/project/client/consort-backend-diagnostics";

let consortDir: string;
beforeEach(() => {
  consortDir = fs.mkdtempSync(path.join(os.tmpdir(), "diag-"));
});
afterEach(() => fs.rmSync(consortDir, { recursive: true, force: true }));

describe("backendDiagnostics", () => {
  it("names the requests that never answered and the slow ones (slowest first), with the backend log tail", () => {
    resetBackendDiagnostics(consortDir);
    apiCallStarted(consortDir, { id: "a", method: "GET", url: "/api/meetings/7/actions", test: "T2", at: 1_000 });
    apiCallStarted(consortDir, { id: "b", method: "PATCH", url: "/api/actions/3", test: "T19", at: 1_100 });
    apiCallEnded(consortDir, { id: "b", at: 9_100, status: 200 });
    apiCallStarted(consortDir, { id: "c", method: "GET", url: "/api/people", test: "T4", at: 1_200 });
    apiCallEnded(consortDir, { id: "c", at: 1_250, status: 200 });
    apiCallStarted(consortDir, { id: "d", method: "GET", url: "/api/owner-summary", test: "T15", at: 1_300 });
    apiCallEnded(consortDir, { id: "d", at: 7_300, error: "fetch failed" });
    fs.appendFileSync(path.join(consortDir, BACKEND_LOG), Array.from({ length: 60 }, (_, i) => `log line ${i}`).join("\n") + "\n");

    const report = backendDiagnostics(consortDir, { slowMs: 5_000, tailLines: 5 });
    expect(report).toContain("never answered (1)");
    expect(report).toMatch(/GET \/api\/meetings\/7\/actions .*@T2/);
    // slowest first; the 50 ms call is not listed
    const slow = report.slice(report.indexOf("slow"));
    expect(slow.indexOf("PATCH /api/actions/3")).toBeLessThan(slow.indexOf("GET /api/owner-summary"));
    expect(slow).toMatch(/8000 ms.*200/);
    expect(slow).toMatch(/6000 ms.*fetch failed/);
    expect(report).not.toContain("/api/people");
    expect(report).toContain("log line 59");
    expect(report).toContain("log line 55");
    expect(report).not.toContain("log line 54");
  });

  it("is empty when every call answered fast and there is no backend log", () => {
    resetBackendDiagnostics(consortDir);
    apiCallStarted(consortDir, { id: "a", method: "GET", url: "/api/x", at: 0 });
    apiCallEnded(consortDir, { id: "a", at: 10, status: 200 });
    expect(backendDiagnostics(consortDir)).toBe("");
  });

  it("reset clears the previous run's records", () => {
    apiCallStarted(consortDir, { id: "old", method: "GET", url: "/api/old", at: 0 });
    fs.writeFileSync(path.join(consortDir, BACKEND_LOG), "old backend\n");
    resetBackendDiagnostics(consortDir);
    expect(fs.existsSync(path.join(consortDir, API_LOG))).toBe(false);
    expect(backendDiagnostics(consortDir)).toBe("");
  });

  it("the template wires it: the fetch shim records calls, the global setup keeps the backend log, the reporter prints on failure", () => {
    const client = path.join(__dirname, "../../templates/project/client");
    const read = (f: string) => fs.readFileSync(path.join(client, f), "utf8");
    expect(read("tests/setup.ts")).toMatch(/apiCallStarted\(/);
    expect(read("tests/setup.ts")).toMatch(/apiCallEnded\(/);
    expect(read("vitest.globalSetup.ts")).toMatch(/resetBackendDiagnostics\(/);
    expect(read("vitest.globalSetup.ts")).toMatch(/BACKEND_LOG/);
    expect(read("consort-vitest-reporter.ts")).toMatch(/backendDiagnostics\(/);
  });
});

// The test settings the kit's harness depends on live in the kit-owned client/vitest.config.ts (Vitest
// reads it in preference to vite.config.ts), so an upgrade can refresh them; the app's vite.config.ts
// carries no test block of its own.
describe("client test config ownership", () => {
  const client = path.join(__dirname, "../../templates/project/client");
  const read = (f: string) => fs.readFileSync(path.join(client, f), "utf8");
  it("vitest.config.ts owns the whole test block and reuses vite.config.ts", () => {
    const v = read("vitest.config.ts");
    expect(v).toMatch(/from "\.\/vite\.config"/);
    expect(v).toMatch(/test: _appTest, \.\.\.rest/);
    for (const k of ["globalSetup: \"./vitest.globalSetup.ts\"", "setupFiles: \"./tests/setup.ts\"", "testTimeout:", "hookTimeout:", "./consort-vitest-reporter.ts"]) {
      expect(v).toContain(k);
    }
  });
  it("vite.config.ts has no test block", () => {
    expect(read("vite.config.ts")).not.toMatch(/\btest\s*:/);
  });
});
