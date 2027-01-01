// The python reporter conftest's per-test overhead is load-bearing for every full-suite verify against
// Lakebase (a remote DB): it runs after EVERY test. This EXECUTES the real template conftest under
// stub modules (no DB, no deps) and counts round trips: the table snapshot is ONE statement per test
// over a session-cached table list (a @migration test refreshes it; a dropped table refreshes + retries
// once), and the test-lists are read once per session, not per test.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { rmSync } from "node:fs";
import { conftestHarness, hasPython, runHarness } from "../support/python-conftest-harness";

let root: string;
beforeEach(() => {
  root = conftestHarness("conftest-snap-");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));
const run = (driver: string) => runHarness(root, driver);

const HARNESS = [
  "import json, glob as _g",
  "import conftest",
  "from app.database import STATE",
  "class Item:",
  "    def __init__(self, path, migration=False): self.fspath = path; self._m = migration",
  "    def iter_markers(self, name): return iter([object()] if (name == 'migration' and self._m) else [])",
  "globs = []",
  "_orig = _g.glob",
  "_g.glob = lambda *a, **k: (globs.append(a[0]), _orig(*a, **k))[1]",
  "root = conftest.__file__.rsplit('/tests/', 1)[0]",
  "def snap(tid, migration=False):",
  "    before = len(STATE['calls'])",
  "    conftest._consort_capture_tables(tid, Item(root + '/tests/test_x.py', migration), '2026-12-17T00:00:00+00:00')",
  "    return len(STATE['calls']) - before",
  "def lines():",
  "    return [json.loads(l) for l in open(root + '/.consort/table-snapshots.jsonl') if l.strip()]",
].join("\n");

describe.skipIf(!hasPython)("python conftest: per-test snapshot is one round trip", () => {
  it("first test lists tables + snapshots (2 calls); every later test is ONE statement", () => {
    const r = run(`${HARNESS}
first = snap('T1'); second = snap('T1'); third = snap('T1')
print(json.dumps({'first': first, 'second': second, 'third': third, 'lines': lines()}))`);
    expect(r.first).toBe(2);
    expect(r.second).toBe(1);
    expect(r.third).toBe(1);
    const recs = r.lines as Array<Record<string, unknown>>;
    expect(recs).toHaveLength(6);
    // Rows decode to real objects (json_agg server-side), with the count and the owner stamp.
    expect(recs[0]).toMatchObject({ test_id: "T1", table: "actions", rows: [{ id: 1, table: "actions" }], row_count: 1, feature_id: "F1", story_id: "S1" });
  });

  it("a @migration test refreshes the cached table list (it may add or drop tables)", () => {
    const r = run(`${HARNESS}
snap('T1')
STATE['tables'] = ['actions', 'people', 'priorities']
mig = snap('T1', migration=True)
print(json.dumps({'mig': mig, 'tables': sorted({l['table'] for l in lines()[-3:]})}))`);
    expect(r.mig).toBe(2);
    expect(r.tables).toEqual(["actions", "people", "priorities"]);
  });

  it("a dropped table (stale cache) refreshes the list and retries once, never failing the test", () => {
    const r = run(`${HARNESS}
snap('T1')
STATE['tables'] = ['actions']
n = snap('T1')
print(json.dumps({'n': n, 'last': lines()[-1]['table'], 'count': len(lines())}))`);
    // failed union + rollback + re-list + union
    expect(r.n).toBe(4);
    expect(r.last).toBe("actions");
    expect(r.count).toBe(3);
  });

  it("test-lists are read once per session, not per test", () => {
    const r = run(`${HARNESS}
for _ in range(5):
    snap('T1')
    conftest._consort_record_test_result(root + '/.consort', 'T1', 'green', 'tests/test_x.py', 'ts')
print(json.dumps({'globs': len([g for g in globs if 'test-list-per-story' in g])}))`);
    expect(r.globs).toBe(1);
  });
});
