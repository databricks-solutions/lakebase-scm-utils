// Kit-owned diagnostics for the client suite's real backend (refreshed by the kit; do not edit).
//
// A component test that awaits a real `/api` round-trip which never answers fails as a bare "Test timed
// out", naming no request. So: the fetch shim (tests/setup.ts) records each /api call's start and end in
// `.consort/vitest-api.jsonl`, the global setup (vitest.globalSetup.ts) keeps the backend's own output in
// `.consort/vitest-backend.log`, and when the suite fails the reporter (consort-vitest-reporter.ts) prints
// the requests that never answered or were slow, plus the backend log tail. Synchronous appends of one
// small line each, so a worker never loses a record to an unflushed stream.
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";

export const API_LOG = "vitest-api.jsonl";
export const BACKEND_LOG = "vitest-backend.log";

interface CallStart {
  id: string;
  method: string;
  url: string;
  test?: string;
  at: number;
}

interface CallEnd {
  id: string;
  at: number;
  status?: number;
  error?: string;
}

function append(consortDir: string, line: object): void {
  try {
    mkdirSync(consortDir, { recursive: true });
    appendFileSync(join(consortDir, API_LOG), `${JSON.stringify(line)}\n`);
  } catch {
    /* diagnostics must never fail a test */
  }
}

export function apiCallStarted(consortDir: string, call: CallStart): void {
  append(consortDir, { ev: "start", ...call });
}

export function apiCallEnded(consortDir: string, end: CallEnd): void {
  append(consortDir, { ev: "end", ...end });
}

/** Clear the previous run's records (the global setup calls this before booting the backend). */
export function resetBackendDiagnostics(consortDir: string): void {
  for (const f of [API_LOG, BACKEND_LOG]) rmSync(join(consortDir, f), { force: true });
}

/** The report a failed suite prints, or "" when every call answered within `slowMs` and there is no
 *  backend log. Unanswered calls first (the usual cause of a "Test timed out"), then slow ones, slowest
 *  first, then the last `tailLines` lines of the backend's output. */
export function backendDiagnostics(consortDir: string, opts: { slowMs?: number; tailLines?: number } = {}): string {
  const slowMs = opts.slowMs ?? 5_000;
  const tailLines = opts.tailLines ?? 40;
  const starts = new Map<string, CallStart>();
  const ends = new Map<string, CallEnd>();
  const apiPath = join(consortDir, API_LOG);
  if (existsSync(apiPath)) {
    for (const line of readFileSync(apiPath, "utf8").split("\n")) {
      if (!line.trim()) continue;
      try {
        const rec = JSON.parse(line) as { ev: string } & CallStart & CallEnd;
        if (rec.ev === "start") starts.set(rec.id, rec);
        else if (rec.ev === "end") ends.set(rec.id, rec);
      } catch {
        /* a torn line */
      }
    }
  }
  const label = (s: CallStart) => `${s.method} ${s.url}${s.test ? ` (@${s.test})` : ""}`;
  const unanswered = [...starts.values()].filter((s) => !ends.has(s.id));
  const slow = [...starts.values()]
    .flatMap((s) => {
      const e = ends.get(s.id);
      return e && e.at - s.at >= slowMs ? [{ s, e, ms: e.at - s.at }] : [];
    })
    .sort((a, b) => b.ms - a.ms);
  const backendPath = join(consortDir, BACKEND_LOG);
  const backendTail = existsSync(backendPath)
    ? readFileSync(backendPath, "utf8").trimEnd().split("\n").slice(-tailLines)
    : [];
  const out: string[] = [];
  if (unanswered.length > 0) {
    out.push(`/api requests that never answered (${unanswered.length}):`, ...unanswered.map((s) => `  ${label(s)}`));
  }
  if (slow.length > 0) {
    out.push(
      `/api requests slower than ${slowMs} ms (${slow.length}):`,
      ...slow.map(({ s, e, ms }) => `  ${ms} ms  ${label(s)} -> ${e.error ?? e.status}`),
    );
  }
  if (backendTail.length > 0 && backendTail.some((l) => l.trim())) {
    out.push(`backend output (last ${backendTail.length} lines):`, ...backendTail.map((l) => `  ${l}`));
  }
  return out.length > 0 ? `--- consort: client backend diagnostics ---\n${out.join("\n")}\n` : "";
}
