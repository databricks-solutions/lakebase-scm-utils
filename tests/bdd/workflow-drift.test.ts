// Coverage for the workflow drift detector. Pure
// filesystem; no live Lakebase, runs in the standard non-live suite.

import { describe, it, expect, afterEach } from "vitest";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { detectWorkflowDrift, updateWorkflows } from "../../scripts/lakebase/workflow-drift.js";
import { adaptWorkflowForRunner } from "../../scripts/lakebase/runner-type.js";

const REPO_ROOT = path.resolve(__dirname, "..", "..");
// A real scaffold substitutes {{LAKEBASE_SCM_UTILS_VERSION}} with the kit's version;
// the fixture must do the same so "unchanged" reflects a correctly-scaffolded
// project (not a raw template copy the placeholder never resolved in).
const KIT_VERSION = JSON.parse(
  fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"),
).version as string;

const tmpDirs: string[] = [];
afterEach(() => {
  while (tmpDirs.length) {
    const dir = tmpDirs.pop();
    if (dir) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
  }
});

function mkProject(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lbscm-drift-"));
  tmpDirs.push(dir);
  fs.mkdirSync(path.join(dir, ".github", "workflows"), { recursive: true });
  return dir;
}

function copyTemplate(projectDir: string, name: string): void {
  const src = path.join(
    REPO_ROOT,
    "templates",
    "project",
    "common",
    ".github",
    "workflows",
    name
  );
  const dst = path.join(projectDir, ".github", "workflows", name);
  // A real scaffold resolves {{LAKEBASE_SCM_UTILS_VERSION}} to the kit's version as it
  // writes the file; copy the substituted content so the fixture matches what a
  // correctly-scaffolded project actually holds (not the raw template), adapted for its runner
  // (self-hosted: these fixtures record no runner type and run on no ubuntu-latest).
  const content = fs
    .readFileSync(src, "utf8")
    .replace(/\{\{LAKEBASE_SCM_UTILS_VERSION\}\}/g, KIT_VERSION);
  fs.writeFileSync(dst, adaptWorkflowForRunner(name, content, "self-hosted"));
}

describe("detectWorkflowDrift", () => {
  it("reports overall=ok when project matches the kit verbatim", () => {
    const dir = mkProject();
    copyTemplate(dir, "pr.yml");
    copyTemplate(dir, "merge.yml");
    copyTemplate(dir, "cleanup-orphans.yml");
    const report = detectWorkflowDrift({ projectDir: dir });
    expect(report.overall).toBe("ok");
    const byName = (n: string) => report.files.find((f) => f.name === n)!;
    expect(byName("pr.yml").status).toBe("unchanged");
    expect(byName("merge.yml").status).toBe("unchanged");
    expect(byName("cleanup-orphans.yml").status).toBe("unchanged");
  });

  it("treats a resolved {{LAKEBASE_SCM_UTILS_VERSION}} pin as unchanged (not drift)", () => {
    // Regression: detect must substitute the version placeholder the same way
    // the writer does. A correctly-scaffolded pr.yml carries the resolved
    // version pin (e.g. #v0.3.0-beta.11); comparing it against the RAW template
    // (placeholder intact) reported permanent, spurious drift on every project.
    const dir = mkProject();
    copyTemplate(dir, "pr.yml");
    copyTemplate(dir, "merge.yml");
    copyTemplate(dir, "cleanup-orphans.yml");
    // Confirm the fixture actually resolved the placeholder (guards the test
    // against silently passing if the templates ever drop the pin).
    const prContent = fs.readFileSync(
      path.join(dir, ".github", "workflows", "pr.yml"),
      "utf8"
    );
    expect(prContent).not.toMatch(/\{\{LAKEBASE_SCM_UTILS_VERSION\}\}/);
    expect(prContent).toContain(KIT_VERSION);
    const report = detectWorkflowDrift({ projectDir: dir });
    expect(report.overall).toBe("ok");
    expect(report.files.find((f) => f.name === "pr.yml")!.status).toBe(
      "unchanged"
    );
  });

  it("reports drifted when project's pr.yml has been edited", () => {
    const dir = mkProject();
    copyTemplate(dir, "pr.yml");
    copyTemplate(dir, "merge.yml");
    copyTemplate(dir, "cleanup-orphans.yml");
    // Mutate the project copy
    const prPath = path.join(dir, ".github", "workflows", "pr.yml");
    fs.writeFileSync(
      prPath,
      fs.readFileSync(prPath, "utf8") + "\n# locally added comment\n"
    );
    const report = detectWorkflowDrift({ projectDir: dir });
    expect(report.overall).toBe("drift");
    const pr = report.files.find((f) => f.name === "pr.yml")!;
    expect(pr.status).toBe("drifted");
    expect(pr.diff).toMatch(/locally added comment/);
  });

  it("reports missing when project lacks a template file", () => {
    const dir = mkProject();
    // Only copy pr.yml, not merge.yml or cleanup-orphans.yml
    copyTemplate(dir, "pr.yml");
    const report = detectWorkflowDrift({ projectDir: dir });
    expect(report.overall).toBe("drift");
    const missing = report.files.filter((f) => f.status === "missing").map((f) => f.name);
    expect(missing).toContain("merge.yml");
    expect(missing).toContain("cleanup-orphans.yml");
  });

  it("reports extra when project has a workflow the kit doesn't template", () => {
    const dir = mkProject();
    copyTemplate(dir, "pr.yml");
    copyTemplate(dir, "merge.yml");
    copyTemplate(dir, "cleanup-orphans.yml");
    // Add a project-specific workflow
    fs.writeFileSync(
      path.join(dir, ".github", "workflows", "project-custom.yml"),
      "name: custom\non: push\njobs: {}\n"
    );
    const report = detectWorkflowDrift({ projectDir: dir });
    // Extra files DON'T count as drift; overall stays ok if all template-files are unchanged.
    expect(report.overall).toBe("ok");
    const extra = report.files.find((f) => f.name === "project-custom.yml")!;
    expect(extra.status).toBe("extra");
  });

  it("sort order: drifted -> missing -> extra -> unchanged", () => {
    const dir = mkProject();
    copyTemplate(dir, "pr.yml");
    // Edit pr.yml (drift)
    const prPath = path.join(dir, ".github", "workflows", "pr.yml");
    fs.writeFileSync(prPath, fs.readFileSync(prPath, "utf8") + "\n# edit\n");
    // merge.yml + cleanup-orphans.yml missing
    // Add an extra
    fs.writeFileSync(
      path.join(dir, ".github", "workflows", "extra.yml"),
      "name: x\n"
    );
    const report = detectWorkflowDrift({ projectDir: dir });
    const statuses = report.files.map((f) => f.status);
    // Sort priority: drifted -> missing -> extra -> unchanged
    expect(statuses[0]).toBe("drifted");
    // missing entries follow drifted (cleanup-orphans.yml + merge.yml)
    expect(statuses.slice(1, 3).every((s) => s === "missing")).toBe(true);
    // extra entry is last (no unchanged exist in this setup)
    expect(statuses[statuses.length - 1]).toBe("extra");
  });

  it("returns missing for everything when project has no .github/workflows dir", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lbscm-drift-bare-"));
    tmpDirs.push(dir);
    const report = detectWorkflowDrift({ projectDir: dir });
    expect(report.overall).toBe("drift");
    expect(report.files.every((f) => f.status === "missing")).toBe(true);
  });
});

describe("stale promote workflow (apply -> apply-tier) refresh", () => {
  // The live regression: a project scaffolded BEFORE the tier-guard fix ships a
  // merge.yml whose migrate-target calls `lakebase-schema-migrate apply`; after
  // SCM_UTILS_REF is bumped, the new CLI guard refuses `apply` on the parent tier.
  // The refresh must detect this drift and rewrite the file to `apply-tier`.
  function seedStaleMergeYml(projectDir: string): void {
    copyTemplate(projectDir, "merge.yml"); // current template (apply-tier)
    const p = path.join(projectDir, ".github", "workflows", "merge.yml");
    // Downgrade to the pre-fix shape: the migrate step calls plain `apply`.
    fs.writeFileSync(p, fs.readFileSync(p, "utf8").replace(/apply-tier/g, "apply"));
  }

  it("detects the stale merge.yml as drifted", () => {
    const dir = mkProject();
    seedStaleMergeYml(dir);
    const report = detectWorkflowDrift({ projectDir: dir });
    expect(report.overall).toBe("drift");
    const mergeStatus = report.files.find((f) => f.name === "merge.yml");
    expect(mergeStatus?.status).toBe("drifted");
  });

  it("refreshes it back to apply-tier", () => {
    const dir = mkProject();
    seedStaleMergeYml(dir);
    const result = updateWorkflows({ projectDir: dir });
    expect(result.changed).toBe(true);
    const refreshed = fs.readFileSync(path.join(dir, ".github", "workflows", "merge.yml"), "utf8");
    expect(refreshed).toMatch(/lakebase-schema-migrate apply-tier/);
    // and no longer a bare `apply` invocation (the guard-refused form)
    expect(refreshed).not.toMatch(/lakebase-schema-migrate apply\s*\\/);
    // a re-detect is now clean
    expect(detectWorkflowDrift({ projectDir: dir }).overall).toBe("ok");
  });
});
