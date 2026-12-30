// The project's CI runner type (self-hosted | github-hosted) is ONE recorded fact: the scaffold writes
// .lakebase/runner-type and adapts the workflows for it; the drift check and the refresh compare
// against, and write, the template adapted the same way. Seen live: the refresh rewrote a self-hosted
// project's workflows to the raw template (its local-JDK probe dropped), and for a github-hosted project
// it would restore `runs-on: self-hosted`, so CI waits for a runner that does not exist.
import { describe, it, expect, afterEach } from "vitest";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { execFileSync } from "node:child_process";
import {
  adaptWorkflowForRunner,
  readRunnerType,
  RUNNER_TYPE_FILE,
} from "../../scripts/lakebase/runner-type.js";
import { detectWorkflowDrift, updateWorkflows, commitDriftedWorkflowRefresh } from "../../scripts/lakebase/workflow-drift.js";
import { deployWorkflows, patchWorkflowsForRunnerType } from "../../scripts/lakebase/scaffold.js";

const REPO_ROOT = path.resolve(__dirname, "..", "..");
const TEMPLATES = path.join(REPO_ROOT, "templates", "project", "common", ".github", "workflows");
const KIT_VERSION = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8")).version as string;

const made: string[] = [];
afterEach(() => {
  for (const d of made.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

/** A project scaffolded for `runner`: every template, version-substituted and runner-adapted. */
function scaffolded(runner: "self-hosted" | "github-hosted", opts: { record?: boolean } = {}): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "runner-type-"));
  made.push(dir);
  const wf = path.join(dir, ".github", "workflows");
  fs.mkdirSync(wf, { recursive: true });
  for (const name of fs.readdirSync(TEMPLATES).filter((f) => f.endsWith(".yml"))) {
    const raw = fs.readFileSync(path.join(TEMPLATES, name), "utf8").replace(/\{\{LAKEBASE_SCM_UTILS_VERSION\}\}/g, KIT_VERSION);
    fs.writeFileSync(path.join(wf, name), adaptWorkflowForRunner(name, raw, runner));
  }
  if (opts.record !== false) {
    fs.mkdirSync(path.join(dir, ".lakebase"), { recursive: true });
    fs.writeFileSync(path.join(dir, RUNNER_TYPE_FILE), `${runner}\n`);
  }
  return dir;
}
const read = (dir: string, name: string) => fs.readFileSync(path.join(dir, ".github", "workflows", name), "utf8");

describe("adaptWorkflowForRunner (the one adaptation the scaffold and the refresh share)", () => {
  const pr = fs.readFileSync(path.join(TEMPLATES, "pr.yml"), "utf8");
  it("github-hosted: every job runs on ubuntu-latest", () => {
    const out = adaptWorkflowForRunner("pr.yml", pr, "github-hosted");
    expect(out).not.toMatch(/runs-on: self-hosted/);
    expect(out).toMatch(/runs-on: ubuntu-latest/);
  });
  it("self-hosted: the local-JDK probe replaces setup-java in pr.yml and merge.yml only", () => {
    expect(adaptWorkflowForRunner("pr.yml", pr, "self-hosted")).toMatch(/id: jdk-probe/);
    const other = "jobs:\n  x:\n    runs-on: self-hosted\n";
    expect(adaptWorkflowForRunner("cleanup-orphans.yml", other, "self-hosted")).toBe(other);
  });
  it("is what the scaffold writes", async () => {
    for (const runner of ["self-hosted", "github-hosted"] as const) {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "runner-type-scaffold-"));
      made.push(dir);
      await deployWorkflows(dir);
      const raw = read(dir, "pr.yml");
      await patchWorkflowsForRunnerType(dir, runner);
      expect(read(dir, "pr.yml")).toBe(adaptWorkflowForRunner("pr.yml", raw, runner));
      expect(fs.readFileSync(path.join(dir, RUNNER_TYPE_FILE), "utf8").trim()).toBe(runner);
    }
  });
});

describe("readRunnerType", () => {
  it("the recorded file wins", () => {
    expect(readRunnerType(scaffolded("github-hosted"))).toEqual({ runnerType: "github-hosted", recorded: true });
  });
  it("an older project with no record: inferred once from its workflows", () => {
    expect(readRunnerType(scaffolded("github-hosted", { record: false }))).toEqual({ runnerType: "github-hosted", recorded: false });
    expect(readRunnerType(scaffolded("self-hosted", { record: false }))).toEqual({ runnerType: "self-hosted", recorded: false });
  });
  it("an unreadable record is an error naming the file, never a guess", () => {
    const dir = scaffolded("self-hosted");
    fs.writeFileSync(path.join(dir, RUNNER_TYPE_FILE), "laptop\n");
    expect(() => readRunnerType(dir)).toThrow(/\.lakebase\/runner-type/);
  });
});

describe("drift + refresh keep the runner's workflows", () => {
  it("a correctly scaffolded project of either runner shows no drift and the refresh changes nothing", () => {
    for (const runner of ["self-hosted", "github-hosted"] as const) {
      const dir = scaffolded(runner);
      expect(detectWorkflowDrift({ projectDir: dir }).overall).toBe("ok");
      expect(updateWorkflows({ projectDir: dir }).changed).toBe(false);
    }
  });
  it("a github-hosted project never gets `runs-on: self-hosted` back from a refresh", () => {
    const dir = scaffolded("github-hosted");
    fs.writeFileSync(path.join(dir, ".github", "workflows", "pr.yml"), "stale\n");
    updateWorkflows({ projectDir: dir });
    expect(read(dir, "pr.yml")).toMatch(/runs-on: ubuntu-latest/);
    expect(read(dir, "pr.yml")).not.toMatch(/runs-on: self-hosted/);
  });
  it("a self-hosted project whose JDK probe an earlier refresh stripped gets it back", () => {
    const dir = scaffolded("self-hosted");
    const raw = fs.readFileSync(path.join(TEMPLATES, "pr.yml"), "utf8").replace(/\{\{LAKEBASE_SCM_UTILS_VERSION\}\}/g, KIT_VERSION);
    fs.writeFileSync(path.join(dir, ".github", "workflows", "pr.yml"), raw);
    expect(detectWorkflowDrift({ projectDir: dir }).overall).toBe("drift");
    updateWorkflows({ projectDir: dir });
    expect(read(dir, "pr.yml")).toMatch(/id: jdk-probe/);
  });
  it("the committed refresh records an older project's inferred runner type in the same commit", async () => {
    const dir = scaffolded("github-hosted", { record: false });
    const git = (...a: string[]) => execFileSync("git", a, { cwd: dir, encoding: "utf8" });
    git("init", "-q");
    git("config", "user.email", "t@example.com");
    git("config", "user.name", "t");
    fs.writeFileSync(path.join(dir, ".github", "workflows", "pr.yml"), "stale\n");
    git("add", ".");
    git("commit", "-qm", "init");
    const r = await commitDriftedWorkflowRefresh(dir, "chore(ci): refresh");
    expect(r.refreshed).toBe(true);
    expect(git("show", "--name-only", "--format=", "HEAD").trim().split("\n").sort()).toEqual([
      ".github/workflows/pr.yml",
      RUNNER_TYPE_FILE,
    ]);
    expect(fs.readFileSync(path.join(dir, RUNNER_TYPE_FILE), "utf8").trim()).toBe("github-hosted");
    expect(read(dir, "pr.yml")).toMatch(/runs-on: ubuntu-latest/);
    expect(git("status", "--porcelain").trim()).toBe("");
  });
});
