// A performance target is measured and reported, never a pass/fail bar in the suite. A test records a
// measurement with pytest's record_property("consort_measure", {...}); the reporter conftest appends it
// to .consort/measurements.jsonl and prints one line per measurement against its target in the session
// summary (so a CI log shows it). Live: "median under 500 ms" bars failed CI and local verifies on a
// remote database with the app unchanged (506-580 ms), stopping three features.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { conftestHarness, hasPython, runHarness } from "../support/python-conftest-harness";

let root: string;
beforeEach(() => {
  root = conftestHarness("conftest-measure-");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const HARNESS = [
  "import json",
  "import conftest",
  "class Item:",
  "    def __init__(self, nodeid, props): self.nodeid = nodeid; self.user_properties = props; self.fspath = nodeid.split('::')[0]",
  "    def iter_markers(self, name): return iter([])",
  "class TR:",
  "    def __init__(self): self.lines = []",
  "    def write_line(self, l): self.lines.append(l)",
].join("\n");

describe.skipIf(!hasPython)("python conftest: measurements against their targets", () => {
  it("records each consort_measure property and reports it, within or over its target", () => {
    const r = runHarness(root, `${HARNESS}
conftest._consort_record_measurements(Item('tests/test_a.py::test_change_status_latency', [
    ('consort_measure', {'metric': 'change status', 'stat': 'median', 'value': 549.6, 'unit': 'ms', 'target': 500}),
    ('other', 1),
]))
conftest._consort_record_measurements(Item('tests/test_b.py::test_create_latency', [
    ('consort_measure', json.dumps({'metric': 'create meeting', 'stat': 'median', 'value': 212.0, 'unit': 'ms', 'target': 500})),
]))
conftest._consort_record_measurements(Item('tests/test_c.py::test_plain', []))
tr = TR(); conftest.pytest_terminal_summary(tr)
print(json.dumps({'lines': tr.lines}))`);
    expect(r.lines).toEqual([
      "consort measure: tests/test_a.py::test_change_status_latency change status: median 549.6ms (target 500ms, OVER target)",
      "consort measure: tests/test_b.py::test_create_latency create meeting: median 212.0ms (target 500ms, within target)",
    ]);
    const recorded = readFileSync(join(root, ".consort", "measurements.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(recorded.map((m) => [m.test, m.metric, m.stat, m.value, m.unit, m.target])).toEqual([
      ["tests/test_a.py::test_change_status_latency", "change status", "median", 549.6, "ms", 500],
      ["tests/test_b.py::test_create_latency", "create meeting", "median", 212, "ms", 500],
    ]);
  });

  it("a malformed measurement never breaks the suite", () => {
    const r = runHarness(root, `${HARNESS}
conftest._consort_record_measurements(Item('tests/test_a.py::t', [('consort_measure', 'not json')]))
print(json.dumps({'ok': True}))`);
    expect(r.ok).toBe(true);
  });
});

describe.skipIf(!hasPython)("python conftest: the per-test table snapshot is skipped when the run turns recording off", () => {
  // A deploy or CI re-check nobody replays: the snapshot is one database round trip per test.
  const driver = (capture: string) => `${HARNESS}
import os
os.environ["CONSORT_TEST_CAPTURE"] = "${capture}"
calls = []
conftest._consort_capture_tables = lambda *a, **k: calls.append(a[0])
conftest._consort_emit_test_run = lambda *a, **k: "t"
class Marked(Item):
    def iter_markers(self, name): return iter([type("M", (), {"args": ("T1",)})()] if name == "testid" else [])
class Report:
    when = "call"; passed = True; failed = False
gen = conftest.pytest_runtest_makereport(Marked('tests/test_a.py::t', []), None)
next(gen)
try:
    gen.send(Report())
except StopIteration:
    pass
print(json.dumps({'calls': calls}))`;
  it("off: no snapshot; on: the snapshot runs", () => {
    expect(runHarness(root, driver("off")).calls).toEqual([]);
    expect(runHarness(root, driver("on")).calls).toEqual(["T1"]);
  });
});
