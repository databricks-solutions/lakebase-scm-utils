// The python reporter conftest, EXECUTED under stub modules (no DB, no deps): the real template file, with
// just enough of pytest, fastapi, sqlalchemy and the app stubbed to import it and call its functions.

import { mkdtempSync, mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";

export const hasPython = spawnSync("python3", ["--version"]).status === 0;
const TEMPLATE = join(__dirname, "..", "..", "templates", "project", "python", "tests", "conftest.py");


/** Write a file under the harness project root. */
export function w(root: string, rel: string, body: string): void {
  const p = join(root, rel);
  mkdirSync(join(p, ".."), { recursive: true });
  writeFileSync(p, body);
}


/** A project root holding the REAL template conftest under stub modules (no DB, no deps). */
export function conftestHarness(prefix: string): string {
  const root = mkdtempSync(join(tmpdir(), prefix));
  mkdirSync(join(root, "tests"), { recursive: true });
  copyFileSync(TEMPLATE, join(root, "tests", "conftest.py"));
  w(root, "stubs/pytest.py", [
    "def fixture(*a, **k):",
    "    if a and callable(a[0]): return a[0]",
    "    return lambda f: f",
    "def hookimpl(*a, **k):",
    "    return lambda f: f",
    "class _M:",
    "    def __getattr__(self, n): return lambda *a, **k: None",
    "mark = _M()",
  ].join("\n"));
  w(root, "stubs/fastapi/__init__.py", "");
  w(root, "stubs/fastapi/testclient.py", "class TestClient:\n    def __init__(self, app): self.headers = {}\n");
  w(root, "stubs/sqlalchemy/__init__.py", "def text(s): return s\n");
  w(root, "stubs/sqlalchemy/exc.py", "class SQLAlchemyError(Exception): pass\n");
  w(root, "stubs/sqlalchemy/engine.py", "def make_url(u): return u\n");
  w(root, "stubs/app/__init__.py", "");
  w(root, "stubs/app/main.py", "app = object()\n");
  w(root, "stubs/app/database.py", [
    "import json, re",
    "from sqlalchemy.exc import SQLAlchemyError",
    "STATE = {'tables': ['actions', 'people'], 'calls': []}",
    "class _R:",
    "    def __init__(self, rows): self._rows = rows",
    "    def __iter__(self): return iter(self._rows)",
    "    def all(self): return list(self._rows)",
    "class _Conn:",
    "    def __enter__(self): return self",
    "    def __exit__(self, *a): return False",
    "    def rollback(self): STATE['calls'].append('rollback')",
    "    def execute(self, stmt):",
    "        STATE['calls'].append(stmt)",
    "        if stmt.startswith('select tablename'):",
    "            return _R([(t,) for t in STATE['tables']])",
    "        names = re.findall(r\"SELECT '([A-Za-z_][A-Za-z0-9_]*)' AS t\", stmt)",
    "        if any(n not in STATE['tables'] for n in names): raise SQLAlchemyError('relation does not exist')",
    "        return _R([(n, json.dumps([{'id': 1, 'table': n}]), 1) for n in names])",
    "class _Engine:",
    "    def connect(self): return _Conn()",
    "engine = _Engine()",
    "SessionLocal = None",
  ].join("\n"));
  w(root, ".consort/features/F1/stories/S1/test-list-per-story.json",
    JSON.stringify({ feature_id: "F1", story_id: "S1", items: [{ id: "T1", ac_id: "AC1" }] }));
  return root;
}

/** Run a python driver against the harness (stubs + tests on sys.path); its last stdout line, as JSON. */
export function runHarness(root: string, driver: string): Record<string, unknown> {
  w(root, "driver.py", driver);
  const out = execFileSync("python3", ["-I", "-c",
    `import sys; sys.path[:0] = [${JSON.stringify(join(root, "stubs"))}, ${JSON.stringify(join(root, "tests"))}]; exec(open(${JSON.stringify(join(root, "driver.py"))}).read())`,
  ], { encoding: "utf8" });
  return JSON.parse(out.trim().split("\n").pop()!);
}

