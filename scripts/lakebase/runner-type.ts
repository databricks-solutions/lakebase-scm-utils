// The project's CI runner type: ONE recorded fact (.lakebase/runner-type, written by the scaffold) and
// the ONE adaptation of the workflow templates for it. The scaffold adapts through it, and the workflow
// drift check and refresh compare against, and write, the template adapted the same way, so a refresh
// never undoes the scaffold's runner choice.
import * as fs from "node:fs";
import * as path from "node:path";

export type RunnerType = "self-hosted" | "github-hosted";
const RUNNER_TYPES: readonly RunnerType[] = ["self-hosted", "github-hosted"];

/** Tracked, project-relative (committed like .lakebase/scm-utils-ref). */
export const RUNNER_TYPE_FILE = ".lakebase/runner-type";

// self-hosted: a probe-then-fallback JDK composite in place of actions/setup-java.
//
// Two steps:
//   (a) Probe for a local JDK. If present, capture JAVA_HOME and set
//       local_jdk=found. Step exits 0 regardless so the next step's
//       `if:` clause sees the output.
//   (b) If probe came back missing, fall back to actions/setup-java@v4
//       to download + cache a JDK. Works on self-hosted runners
//       (the action targets a runner-local cache; no sudo needed).
//
// The probe is platform-aware:
//   - macOS: /usr/bin/java is a stub that pops a GUI Software Update
//     dialog when no JDK is installed, blocking forever on headless
//     self-hosted runners. Probe via /usr/libexec/java_home instead,
//     which exits non-zero with no dialog when no JDK is present.
//   - Linux (and others): probe via `command -v java && java -version`
//     against the binary on PATH directly; no GUI stub exists.
//
// Both steps gated on `lang == 'java'` so Python / Node projects
// skip them entirely.
const LOCAL_JDK_STEP = [
  "- name: Set up JDK (probe local)",
  "        id: jdk-probe",
  "        if: steps.detect-lang.outputs.lang == 'java'",
  "        run: |",
  '          JH=""',
  '          if [ "$(uname)" = "Darwin" ]; then',
  '            JH="$(/usr/libexec/java_home 2>/dev/null || true)"',
  "          elif command -v java >/dev/null 2>&1 && java -version >/dev/null 2>&1; then",
  '            JH="$(dirname $(dirname $(readlink -f $(which java))))"',
  "          fi",
  '          if [ -n "$JH" ] && [ -x "$JH/bin/java" ]; then',
  '            echo "JAVA_HOME=$JH" >> $GITHUB_ENV',
  '            echo "local_jdk=found" >> $GITHUB_OUTPUT',
  '            echo "Using local JDK: $JH"',
  '            "$JH/bin/java" -version',
  "          else",
  '            echo "local_jdk=missing" >> $GITHUB_OUTPUT',
  '            echo "No local JDK; will fall back to actions/setup-java in the next step."',
  "          fi",
  "",
  "      - name: Set up JDK (download via actions/setup-java fallback)",
  "        if: steps.detect-lang.outputs.lang == 'java' && steps.jdk-probe.outputs.local_jdk == 'missing'",
  "        uses: actions/setup-java@v4",
  "        with:",
  "          java-version: '25'",
  "          distribution: 'temurin'",
  "",
].join("\n");

/** The JDK-probe swap applies to these files only. */
const JDK_PROBE_FILES = new Set(["pr.yml", "merge.yml"]);

/**
 * A workflow template's content adapted for the runner type. Templates ship with
 * `runs-on: self-hosted` and actions/setup-java:
 *   - github-hosted: every `runs-on: self-hosted` becomes `runs-on: ubuntu-latest` (setup-java already
 *     targets the online Maven there, so nothing else changes);
 *   - self-hosted: in pr.yml / merge.yml the setup-java block becomes the local-JDK probe (the runner
 *     pre-provisions a JDK + a Maven mirror).
 * Pure; the scaffold and the refresh both call it.
 */
export function adaptWorkflowForRunner(fileName: string, content: string, runnerType: RunnerType): string {
  if (runnerType === "github-hosted") return content.replace(/runs-on: self-hosted/g, "runs-on: ubuntu-latest");
  if (!JDK_PROBE_FILES.has(fileName)) return content;
  // Optional `if:` / other directives may sit between "- name: Set up JDK" and the uses: line.
  return content.replace(
    /- name: Set up JDK\n(?:\s+[\w-]+:.*\n)*\s+uses: actions\/setup-java@v4\n\s+with:\n(?:\s+#[^\n]*\n)*(?:\s+[\w-]+:.*\n)+/g,
    LOCAL_JDK_STEP,
  );
}

/** Record the runner type (the scaffold, or the refresh for an older project with no record). */
export function recordRunnerType(projectDir: string, runnerType: RunnerType): void {
  const file = path.join(projectDir, RUNNER_TYPE_FILE);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${runnerType}\n`, "utf8");
}

/**
 * The project's runner type: the recorded .lakebase/runner-type. An older project scaffolded before the
 * record existed reads it from its workflows once (`runs-on: ubuntu-latest` anywhere = github-hosted,
 * else self-hosted), with `recorded: false` so a writing caller records it. A record holding anything
 * else throws, naming the file.
 */
export function readRunnerType(projectDir: string): { runnerType: RunnerType; recorded: boolean } {
  const file = path.join(projectDir, RUNNER_TYPE_FILE);
  if (fs.existsSync(file)) {
    const value = fs.readFileSync(file, "utf8").trim();
    if (!(RUNNER_TYPES as readonly string[]).includes(value)) {
      throw new Error(`Invalid ${RUNNER_TYPE_FILE}: "${value}" (expected ${RUNNER_TYPES.join(" or ")}).`);
    }
    return { runnerType: value as RunnerType, recorded: true };
  }
  const wf = path.join(projectDir, ".github", "workflows");
  const githubHosted =
    fs.existsSync(wf) &&
    fs
      .readdirSync(wf)
      .filter((f) => f.endsWith(".yml") || f.endsWith(".yaml"))
      .some((f) => /runs-on: ubuntu-latest/.test(fs.readFileSync(path.join(wf, f), "utf8")));
  return { runnerType: githubHosted ? "github-hosted" : "self-hosted", recorded: false };
}
