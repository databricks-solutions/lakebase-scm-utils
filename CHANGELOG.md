# Changelog

All notable changes to `@databricks-solutions/lakebase-scm-utils` are documented here.

## 0.3.29 - 2027-01-02

### Added

- **The per-test recording can be turned off.** With `CONSORT_TEST_CAPTURE=off`, the reporter conftest skips
  its per-test table snapshot (one database round trip per test), the app's request capture middleware is
  not installed, and the client's per-test table capture makes no request. The per-test status and the
  performance measurements are still recorded. Consort sets it on its deploy and CI re-checks, which are
  never replayed test by test.
- **`run-tests.sh` can skip migration tests and keep the client suites.** `SFTDD_SKIP_MIGRATION_TESTS=1`
  runs the main pytest pass with `-m "not migration"` and goes on to the client suites (unlike the
  `SFTDD_PYTEST_MARKER` two-pass, which exits before them). Consort sets it on a re-check of a failed CI
  run when nothing migration-related changed since CI's run.

## 0.3.28 - 2027-01-01

### Added

- **Performance targets are measured and reported, not asserted.** A test records a measurement with
  pytest's built-in `record_property("consort_measure", {"metric", "stat", "value", "unit", "target"})`.
  The reporter conftest appends it to `.consort/measurements.jsonl` (Consort reports each one against its
  target at the deploy gate), and the session summary prints one line per measurement, within or over its
  target, so a CI log shows it. `measurements.jsonl` is ignored like the other per-test capture files.

### Fixed

- **The doctor's Node.js floor is the package's own `engines.node` (22).** 0.3.27 required Node 22 but the
  doctor still checked for 20, so a Node 20 machine passed the doctor and then ran a substrate that refuses
  it. The doctor now reads its floor from `engines.node`, and its hints name the same version.
- **`lakebase-scm-merge` reads `git status` paths intact.** Reconciling a conflicting PR trimmed the first
  status line's leading space and cut the first character off its path (`.consort/x` read as `consort/x`),
  so run state under `.consort/` read as outside it and the promotion refused. Each line's path is now read
  by its status prefix, including a rename's new path.

## 0.3.27 - 2026-12-31

### Breaking

- **Node 22 or later.** `engines` is now `>=22`: the runtime now depends on `@databricks/sdk-core` and
  `@databricks/sdk-auth`, which require it. CI tests on Node 22 and 26; release and publish run on 26.

### Fixed

- **The pool output keeps connecting past the first token's lifetime (#12).** `getConnection({ output:
  "pool" })` with no `workspaceClient` no longer passes one minted token as a fixed password. It hands
  `@databricks/lakebase` (now `^0.7.2`) the endpoint plus a credentials client pinned to the kit's resolved
  Databricks profile and host, so the library mints and rotates the token itself and a host shared by several
  profiles never picks the wrong one. The DSN output still embeds one short-lived token, for a single
  connection.
- **`listRemoteBranches` never returns the remote's HEAD** (#11, Cathy Snell), so a consumer that creates
  local tracking branches no longer makes a branch named `origin`; a real branch with `HEAD` in its name is
  listed.
- **The post-checkout hook keeps a symlinked `.env` a symlink** (#10, Cathy Snell): it renames onto the link's
  target, still atomically.
- **The CI wait handles a runner that was offline.** A run left queued while the self-hosted runner was
  offline is cancelled and re-run once when an idle runner is online; every online runner busy is a wait,
  not `no-runner`; no runner online stays `no-runner`.
- **A merge whose release workflow is still running is recorded as in flight**, and `--resume-migrate` reads
  that run's outcome before any local apply.
- **The release workflow's substrate install** for a version installs from the npm registry only (retried,
  naming why it cannot); a branch or commit installs from GitHub.
- **A caller's branch TTL reaches the create request in the API's form**, and the runner type is recorded
  once so every workflow refresh keeps it.

### Changed

- **Actions secrets are sealed with libsodium.js** (`libsodium-wrappers`) instead of the deprecated,
  unmaintained `tweetsodium`; same sealed-box format.
- **Client tests:** the kit's Vitest settings move to a kit-owned `client/vitest.config.ts` (read before the
  project's `vite.config.ts`, so an upgrade can refresh them), and a failed suite prints the `/api` requests
  that never answered or were slow plus the test backend's log tail (`client/consort-backend-diagnostics.ts`).
- **Test capture** credits a test to the role whose turn ran it; the drive's run-local markers and the
  rollback pin `.lakebase/kit-ref.prev` are ignored.
- **Dependencies:** vitest 5, tsup 9, octokit 5, js-yaml 5, pg 8.23, tsx, @types/node 26; Actions
  checkout v7, setup-node v7, codecov v7, gitleaks v3, codeql v4.

## 0.3.26 - 2026-12-29

### Fixed

- **No test silences the app's loggers, whatever its markers or the project's `env.py`.** 0.3.25 restored
  the loggers only around `@pytest.mark.migration` tests, but a test can run Alembic in-process unmarked (it
  upgrades to head first), and an existing project's `env.py` still passes the default
  `disable_existing_loggers=True`. The kit-owned conftest now makes every `fileConfig` in the test run keep
  the existing loggers, replacing the teardown restore.
- **Python bytecode from the template tests is never packed or tracked** (`package.json` files excludes
  `**/__pycache__` and `**/*.pyc`; `.gitignore` ignores them).

### Changed

- Comments, a scaffolded template comment and test fixtures no longer name a sample project.

### Upgrade notes

- The conftest is kit-owned: Consort refreshes it into existing projects when it repoints to this version.

## 0.3.25 - 2026-12-28

Found running Consort's parallel sprint live (Action Tracker, several features at once): a test that
asserts on a log record failed the feature deploy-verify whenever it ran after a migration test.

### Fixed

- **A migration test leaves logging as it found it.** The scaffold's `alembic/env.py` called
  `fileConfig(alembic.ini)`, whose default `disable_existing_loggers=True` switches off every logger that
  already exists (the app's and the test client's). Migration tests and the conftest's restore-to-head
  teardown run Alembic in-process, so a later log assertion failed depending on test order and passed
  alone. `env.py` now keeps existing loggers, and the migration-test teardown restores each logger's
  disabled flag and the root level it found.

### Upgrade notes

- The conftest is kit-owned: Consort refreshes it into existing projects, which covers a project whose
  `env.py` predates this fix. `env.py` itself is project code and changes only for new scaffolds.

## 0.3.24 - 2026-12-28

Follows Consort's removal of its legacy `sftdd` / `tdd` names.

### Changed

- **`scripts/lk` routes `consort-*` to the Consort kit.** The kit's `consort-*` bins go to the kit up front;
  its `lakebase-*` bins (`lakebase-resolve-consort-dir`, `lakebase-adopt-consort`) still reach it through the
  substrate-to-kit fallback.

### Removed

- **The legacy `lakebase-sftdd-*` / `lakebase-tdd-*` routing and its deprecation notice.** The kit removed
  those aliases, so `lk` treats a legacy name like any other unknown bin (exit 2, `unknown bin`). A pre-rename
  `.sftdd/` or `.tdd/` directory still marks a project as using the kit (the kit migrates it).

### Upgrade notes

- A project's `scripts/lk` is its scaffolded copy; it picks this up when the kit refreshes the project's kit
  files. An older `lk` still runs every current `consort-*` / `lakebase-*` name.

## 0.3.23 - 2026-12-26

Fixes found running Consort's parallel lanes (features built at once, each rebased onto the parent tier the
earlier ones moved) live on Claude Code and Copilot CLI.

### Fixed

- **A merge or rebase never carries the HIL transcript back onto a branch.** `.consort/correspondence.jsonl`
  is the kit's never-tracked run state. It moved from `UNION_MERGE_PATHS` to the new
  `UNTRACKED_RUN_STATE_PATHS`: a conflict on it (a feature branch that still tracks it, merged or squash-rebased
  onto a tier that stopped tracking it) keeps both sides' lines on disk, removes it from the index and adds
  its ignore line. Before, the union rule re-tracked it, so a feature's PR put it back onto the tier and the
  main checkout could no longer fast-forward.
- **The scaffold ignores the kit's per-working-tree state.** `.gitignore.base` now ignores the lane mirrors
  (`.consort/lanes/`), the lane record (`.consort/parallel/`), the HIL transcript
  (`.consort/correspondence.jsonl`) and a dev scaffold's local kit dirs (`.lakebase/kit-local-dir`,
  `.lakebase/scm-utils-local-dir`). A lane's accept commit had swept its mirrored timeline into a merged PR.

### Changed

- **Every GitHub REST request pins API version `2026-03-10`** through one client (`scripts/github/client.ts`,
  `githubClient`), used by the PR, repo, runner and secrets calls. A request without the header ran under
  2022-11-28, whose support ends 2028-03-10, and Octokit warned on each call.

### Upgrade notes

- Projects scaffolded before this version keep their `.gitignore`; Consort's main-checkout sync and its
  integrate step stop tracking the run state on existing projects.

## 0.3.22 - 2026-12-22

Fixes found by running Consort's parallel sprint (several features built concurrently, each rebased onto the
parent tier the earlier ones moved) end to end on a real project.

### Fixed

- **Rebase-and-revise no longer leaves conflict markers in kit drive state.** When a feature is squash-rebased
  onto a parent tier that moved on, Consort's own run-state files are resolved by rule instead of being left
  for the agents:
  - `.consort/workflow-state.json` keeps the **feature's** copy (it is the lane's drive-phase pointer), joining
    `.consort/deploy/local.pid` and `serve-registry.json`.
  - `.consort/smells.json` merges as **JSON** (`mergeSmellsLogs`): the union of both sides' `detected` records
    (keyed by smell + story + detection time, the feature's copy winning a shared record) and the per-story
    revise-lap counts at their maximum. A line-level union would corrupt it.
  - `resolveKitConflicts(cwd, featureSide)` now names which merge side is the feature: `"ours"` when the parent
    is merged into the feature branch (PR-time sync), `"theirs"` for the squash rebase (where HEAD is the
    parent). Previously the "keep the feature's copy" rule used `ours` in both cases, so under the squash rebase
    it silently kept the **parent's** copy.

  Impact: before this, both files were left with `<<<<<<<` markers and the drive's next read of its own state
  aborted (`Expected property name ... in JSON`) right after the rebase, so a feature that conflicted with a
  sibling could never reach its deploy. Real code conflicts are still returned for the Navigator to assess and
  the Driver to resolve, as before.

- **Creating a long-running tier retries transient git network failures.** `withNetworkRetry` /
  `isTransientNetworkError` retry the tier's `git fetch`, `git pull --ff-only` and `git push -u` (4 attempts,
  with backoff) on a TLS/connection timeout, connection reset, DNS failure, early EOF or HTTP 5xx. The Lakebase
  branch already exists by then, so one SSL timeout no longer leaves the project with a Lakebase tier but no git
  tier. Non-network failures (authentication, a rejected push) still fail immediately.

- **The "unpublished substrate ref" warning checks npm, not git tags.** `createProject` warns when the
  `.lakebase/scm-utils-ref` it writes is not a published version. Since 0.3.20 the built `dist/` ships only in
  the npm tarball, so CI installs the substrate from npm and a git tag alone cannot serve it. The check now runs
  `npm view @databricks-solutions/lakebase-scm-utils@<version> version` (E404 means unpublished; an
  undecidable result, such as no network, stays silent).

### Other

- `package-lock.json`'s own version had been left at 0.3.20; it now matches `package.json`.
- New tests: the conflicted-JSON rebase (feature vs parent edits to `workflow-state.json` and `smells.json`),
  the transient-vs-permanent retry classification and backoff, and the npm-registry published check.

### Upgrading

No API break and no consumer action required. `resolveKitConflicts`'s new `featureSide` parameter defaults to
`"ours"`, so existing callers keep their behavior. Consort's parallel sprint (`consort-drive --sprint <s>
--parallel`) needs this release for a feature whose rebase onto its parent tier conflicts with a sibling.

## 0.3.21 - 2026-12-18

- **Parent sync for rebase-and-revise (`parent-sync.ts`).** A feature branch whose parent tier moved on is squash-rebased onto `origin/<parent>` with a backup ref (`refs/consort/pre-integrate/<branch>`). Kit-owned files resolve by rule (union for `.consort/correspondence.jsonl` and `.consort/design/ia.md`, ours for `.consort/deploy/local.pid` and `serve-registry.json`), and the feature's alembic migrations are re-pointed onto the parent's head (`rectifyMigrationChain`, with a merge-heads fallback). `scm-prepare-pr` syncs with the parent before the push (error code `parent-conflict`) and pushes with `--force-with-lease`; `scm-wait-ci` runs one parent sync on a conflicting PR before reporting `pr-conflicting`.
- **Half-done promotions are visible and resumable.** `promotionSchemaPending` names a promotion whose git merge landed but whose parent-tier schema never confirmed; `lakebase-scm-merge --resume-migrate` applies the parent's migrations and records `migrate_completed_at`, and claiming a new feature refuses until it completes.
- **Feature-scoped verify.** `run-tests.sh` honors `SFTDD_SCOPE_FILES` to run only the listed Python / Vitest / Playwright test files.
- **Faster per-test table snapshots.** The Python `conftest.py` caches the owner index per session and snapshots all tables in one query (refreshed on a `@migration` test or an error).
- **Workflow refresh at PR open.** `commitDriftedWorkflowRefresh` is the one drifted-workflow refresh both `scm-prepare-pr` and the promote merge use, so a PR's CI runs the current workflows.
- **Unpublished substrate ref warning.** `createProject` warns when the `.lakebase/scm-utils-ref` it writes is not a published tag, since CI could not install it.
- **Park/abandon ignore runtime churn.** The dirty-tree guard counts only tracked, non-runtime changes (same `RUNTIME_ARTIFACT_IGNORE` set as prepare-pr).
- **Scaffold templates.** Real-backend Vitest component tests get 20s test / 30s hook timeouts; the npm-proxy probe in the CI workflows uses a ranged GET; `.gitignore` ignores `.consort/deploy/local.pid` and `.consort/deploy/serve-registry.json`; post-checkout, install-hook, flyway-migrate, `consort_capture.py` and `database.py` fixes.

## 0.3.20 - 2026-12-10

- **`dist/` is no longer committed to git.** It is built at publish and shipped in the npm tarball (the release artifact). Consumers resolve a version-tag pin from the registry; dev points `LAKEBASE_SCM_UTILS_DIR` at a built checkout. No consumer-facing behavior change.
- **Consort traffic is tagged in the Databricks SDK user-agent.** `buildInvocation` (the single door for every `databricks` CLI spawn) sets `DATABRICKS_SDK_UPSTREAM=consort` (and `_VERSION` from `LAKEBASE_KIT_REF` when present), which the SDK appends to the User-Agent header, so Consort usage is visible in `http_user_agent`. Additive; respects an explicit upstream already set in the environment.
- **Labs-readiness tooling.** Biome lint (lint-only) + a lint CI step; a vitest coverage config with a Codecov upload basis; `.github/dependabot.yml`, a CodeQL workflow, and a gitleaks deep-history secret-scan workflow (`.gitleaks.toml` allowlists the synthetic redaction-test fixtures and the built-artifact history); a generated `THIRD-PARTY-NOTICES.md`; and OSS meta (CONTRIBUTING / SECURITY / CODE_OF_CONDUCT / issue + PR templates).
- **Pure-helper regression tests** for the TTL-clamp and tier-classification branch utilities.

## 0.3.19 - 2026-11-23

- **deps: drop the unused `@databricks/appkit` dependency; `tar` ^7.5.23, `adm-zip` ^0.6.1.** No source, template, script, or test imports `@databricks/appkit`. It is only named in skill docs, as something a consumer app adds itself. It still pulled ~40 advisories (OpenTelemetry, express, grpc-js, protobufjs, ...) into every consumer's audit and ran its postinstall on each runtime-kit warm. `tar` and `adm-zip` move to their first patched releases (tar crash on PAX numeric path; adm-zip crafted-ZIP 4 GB allocation). Production `npm audit`: 47 → 0. `dist/` is byte-identical (tar and adm-zip are external in both builds).
- **`lakebase-branch` masks DSN passwords in its JSON output.** `sync-env`, `checkout-paired` and `create-paired` printed `databaseUrl` with its live OAuth token; the password now prints as `***`. Pass `--show-secrets` for the old output. Library return values are unchanged.
- **Paired-branch checkout allows 120 s by default (was 10 s)**, because the documented post-checkout hook syncs `.env` against Lakebase inside the checkout. A checkout that switched branches but timed out in a hook is now reported as such (the branch is checked out, `.env` re-synced) instead of "Failed to create/switch git branch". `LAKEBASE_KIT_TIMEOUT_GIT_CHECKOUT_MS` still overrides.
- **Promote and CI honour the project's database.** `scm-merge --database` (else `$PGDATABASE`, then `PGDATABASE` in `.env`) for the local-migrate fallback; `ci-resolve-branch` now honours `$PGDATABASE` like the other CLIs; scaffolded `pr.yml` / `merge.yml` take the database from the optional `LAKEBASE_DATABASE` repo variable (default `databricks_postgres`, unchanged).

## 0.3.18 - 2026-11-23

- **`lakebase-schema-migrate apply-tier` honors `--database` and `--endpoint`.** Before, `apply-tier` parsed both flags but dropped them: it migrated *and verified* `$PGDATABASE` (else `databricks_postgres`) on the `primary` endpoint, and still reported `ok: true`. If you ran `apply-tier --database <db>` with `PGDATABASE` unset, check that `<db>` on that tier is at head. `applyAndVerifyTierMigration` accepts optional `database` / `endpointName`. Not yet changed: the scaffolded `merge.yml` migrate-target step and the `scm-merge` local-migrate fallback pass no database, so they still use the default DB.
- **`lakebase-schema-migrate --help` / `-h` prints usage and exits 0.** A leading flag is no longer read as a subcommand (before, it printed `Unknown subcommand: --help` first).
- **`/health` echoes a `serve_id`; `run-tests.sh` refuses a foreign backend on the proxied port.** Two concurrent projects can both default to the same backend port, so the client E2E could silently proxy into the other project's server. The scaffolded app's `/health` now returns `serve_id` (from `CONSORT_SERVE_ID`, else the project name), and the E2E guard aborts when the backend answering the port is not this project's.
- **Scaffolded clients ship a theme-aware "Made with Consort" footer** (`MadeWithConsort.tsx` + lockup SVGs, wired into `App.tsx`).
- **`findTemplatesDir` resolves the template root, honoring `LAKEBASE_SCM_UTILS_DIR`** for local-kit development (DRY: four duplicate resolvers now share one helper).
- **README:** the subpath-import reference now points at `@databricks-solutions/lakebase-scm-utils/{lakebase,github,git,util}` (not the stale `@databricks-solutions/consort/...`).

## 0.3.17

- **.NET (ASP.NET Core) is a supported language, with EF Core or Flyway migrations.** A `*.sln` / `*.slnx` / `*.csproj` marks a project as `dotnet` (checked after Java and Python, before `package.json`). The migration tool is chosen from markers: Flyway when SQL migrations live in `db/migrations/`, EF Core when a project references `Microsoft.EntityFrameworkCore.Design`.
  - New `EfCoreAdapter` (`efcore`): apply, status, list, rollback (EF `Down()`; relative `-N`, `0`, id, version, or name), stamp (writes `__EFMigrationsHistory` rows), and new-migration (`dotnet ef migrations add`, generated from the model diff). It drives `dotnet ef --json --prefix-output` and passes the branch DSN in `DATABASE_URL`, never on the command line. `LAKEBASE_EFCORE_CONNECTION_ARG=1` opts into `--connection` for projects whose design-time factory cannot read the environment.
  - `FlywayAdapter` also handles .NET: `flywayMigrationsDir()` resolves `db/migrations/` for .NET and keeps the Maven layout for Java/Kotlin.
  - Scaffold: `deployLanguageProject({ language: "dotnet", migrationTool: "efcore" | "flyway" })` lays down `templates/project/dotnet/` plus a `dotnet-efcore/` or `dotnet-flyway/` overlay: ASP.NET Core on .NET 10 with OpenAPI at `/openapi.json` and Swagger UI at `/docs` (like the Node template), a shared `NpgsqlDataSource` with a runtime-minted Lakebase credential (databricks CLI, like the Python and Node templates), and xUnit tests. `createProject` and `scaffoldAll` accept `migrationTool`.
  - Scripts and CI: `pr.yml` / `merge.yml` set up .NET from `global.json`, restore packages and tools, run `dotnet test`, install Flyway for `db/migrations/*.sql`, and list .NET migrations in the schema-diff comment. `run-tests.sh`, `flyway-migrate.sh`, `run-dev.sh`, and `prepare-schema-diff.sh` gained .NET branches.

> Versions 0.2.46–0.3.16 are catalogued in the [GitHub releases](https://github.com/databricks-solutions/lakebase-scm-utils/releases); this file was not maintained across that range.

## 0.3.16 - 2026-11-10

Scaffold hardening (deadlock prevention + test-infra):

- Migration connections get a `lock_timeout` (default 30s, `LAKEBASE_MIGRATION_LOCK_TIMEOUT`): a blocked DDL fails fast with a labeled cancel instead of hanging the verify to the SIGTERM.
- App runtime engine gets an `idle_in_transaction_session_timeout` (default 60s, `LAKEBASE_APP_IDLE_TX_TIMEOUT`): an orphaned idle-in-transaction connection can't hold a lock forever (never cuts an active statement; migrations keep their own lock_timeout).
- e2e conftest reaper + clean-verify-db CI-faithful empty baseline in run-tests.sh.
- client globalSetup surfaces the backend boot error (captured stdout/stderr + fail-fast on early exit) instead of a generic health-timeout.

## 0.3.15 - 2026-11-06

Scaffold: gitignore the per-test capture sidecars (test-run.jsonl, test-interactions.jsonl, table-snapshots.jsonl) so they never enter git history and exceed GitHub's 100MB push limit. client/tests/setup.ts defaults asyncUtilTimeout=10s for real-backend component awaits. consort-capture / conftest / e2e-fixtures + scm-wait-ci refinements.

## 0.3.14 - 2026-11-01

The per-test capture now stamps each line with `feature_id`/`story_id` so the dashboard scopes reads/writes per feature. Test ids repeat across features (F1 and F2 may both have a `T40`); an unstamped log commingled their reads under one id. Now:
- `app/consort_capture.py` stamps each interaction from `.consort/next.json` (active feature) + the feature's `pipeline.json` `build_active` (active story; null during a whole-feature deploy).
- `consort-capture.ts` `emitTableSnapshot` stamps each snapshot via `resolveOwner` (scenario_file + active-feature).
- Unstamped older corpora stay back-compat (kept by test id); the stamp is forward-only.

Full suite 1318 green.

## 0.3.13 - 2026-11-01

Fix: `consort-capture` stamps the test-runner role on each captured `test.result` so a deploy-verify run lights the **Verify** step on the dashboard, not the driver's **Green**. Full suite 1316 green.

## 0.3.12 - 2026-10-29

Fix: the scaffolder now deploys `consort-capture.ts` + `consort-test-reporter.ts` to the project root (via `deployTestCaptureRoot` in `scaffoldAll`, for React-client or Node-backend test surfaces).

These two files shipped in `templates/project/common/` since v0.3.4 and the client wires them (`client/vite.config.ts` setupFiles + reporter import `../consort-capture`; `client/playwright.config.ts` references `../consort-test-reporter.ts`), but no scaffold step ever copied them to root – so every React scaffold was born with dangling imports: `vitest run` couldn't start and Playwright couldn't load (the `scaffold-defect` HIL halt). Python/Java backends with no React client are skipped (they capture via conftest.py).

New hermetic tests in `tests/bdd/scaffold-test-capture.test.ts` incl. a `scaffoldAll` wiring proof. Full suite 1316 green.

## 0.3.11 - 2026-10-27

Start-process hardening. **Create-flow robustness:** toolkit pre-warm before the initial push (no cold-download race), a retriable push with a non-destructive resume line (a push-only failure no longer rolls back provisioning), and an atomic created-resources rollback (repo/Lakebase/runner/dir) for genuine provisioning faults. **Pre-scaffolding GitHub preflight:** active-account + push access, the full required scope set (repo/workflow), repo-name availability, and Actions – all checked before anything is created.

## 0.3.10 - 2026-10-27

Lakebase snapshot/PITR CLI: `lakebase-snapshot create|delete|list` + `branch-create --from-snapshot/--at-time/--at-lsn` for immutable point-in-time COW forks. Scaffold test-harness refinements (run-tests.sh client-only pass, conftest).

## 0.3.9 - 2026-10-24

Scope the autouse migration-head restore (`_restore_migration_head_after_each_test`) to `@pytest.mark.migration` tests only: a non-migration test cannot have altered the schema (the migration-marker smell enforces it), so restoring after every non-migration test ran a full alembic env-load + DB round-trip for nothing. Backend pass ~40% faster on a migration-heavy story.

Narrow the e2e `_is_up` readiness poll's except to `(urllib.error.URLError, OSError)` (server-not-yet-listening), so it is not a broad-integrity swallow the test-smell gate flags.

## 0.3.8 - 2026-10-23

**Per-test reporter recording + cross-feature owner-resolution.**

- The TS (`consort-capture.ts`) and Python (`conftest.py`) per-test reporters record a durable `test.result` into the agent-log **at run time** – so the dashboard lights each test the moment it runs, scrubbing lights it at its real run position, and a replay of the recording reproduces the per-test progression.
- **Owner resolution** now attributes a reused test id (ids are unique only *within* a story) by (1) `scenario_file` match, then (2) the feature currently on the build lane (`next.json`). A contract story's migration/fitness test (no `scenario_file`) is no longer mis-attributed to a sibling feature's same-id client test. Live-proven: the F6/S3 contract test bubbles light green under their own story.

Consumed by consort (repointed in the paired consort release).

## 0.3.7 - 2026-10-22

- Release with no recorded changes.

## 0.3.6 - 2026-10-22

**`addE2eToRunTestsScript` anchors the E2E marker to a standalone line – fixes the `run-tests.sh` clobber.**

`addE2eToRunTestsScript` matched its idempotency marker with a substring `includes`/`indexOf`. consort's vendored `run-tests.sh` documents the E2E-assembly contract in a header comment that **quotes the marker verbatim** in backticks, so the match landed on that prose mention and `slice(0, indexOf)` truncated the **entire primary-suite body** (`set -e`, `REPO_ROOT`, the pytest + client-vitest blocks), leaving a hollow, always-exit-0 `run-tests.sh`. Every `refreshSurface → enableE2eForProject` since that comment landed (consort 0.4.11) re-clobbered it, so the honest-GREEN + deploy-gate verify ran **nothing** across recent projects – a red suite could sail through acceptance.

Fix: match (and truncate at) the marker as a standalone **line** (`^…$`, multiline), never a substring, so a prose mention is ignored and only the real appended block is the boundary. Plus a **fail-closed guard**: refuse to write a `run-tests.sh` that drops the `REPO_ROOT`/pytest/vitest body an original carried. New regression test feeds a template whose header quotes the marker and asserts the primary body survives.

## 0.3.5 - 2026-10-20

- **pr.yml**: 'Run client unit tests' now runs **after** the CI Lakebase branch + `DATABASE_URL` are provisioned (was running before). The client component suite's `vitest.globalSetup` boots a REAL backend over `/api`, so it needs the DB – running it first made the backend never become healthy and the step timed out at 120s. Reordered after datasource + migrations, gated on a CI branch (`steps.lakebase-db.outputs.url`), threading the DB env.
- **create-project**: preflights the GitHub token's `workflow` scope so scaffold fails fast with a clear message instead of at the final push + rollback (`checkGitHubScopes` + create-preflight + `doctor`).

Branch hygiene + cleanup branch after.

## 0.3.4 - 2026-10-19

Per-test capture scaffold for the Consort dashboard's per-test table view: Playwright-free table-snapshot + retrieved/stored writers (consort-capture.ts, consort_capture.py), vitest/pytest/playwright reporters, and consort-fixtures that tag each test's requests with X-Consort-Test-Id so the backend attributes the rows each test reads/writes.

## 0.3.3 - 2026-10-17

Scaffold fixes from the my-stockflow F1 analysis:

- **Repository-layer session door (P5):** the scaffold now ships `app/repositories/session.py` (`get_session`) and removes `get_db` from `app/database.py` (now pure infrastructure: engine/SessionLocal/Base). A service-backed feature's boundary obtains its session through a service re-exporting `get_session` from the repository layer, so a route never imports the DB session from infrastructure (the recurring layering-violation refactor).
- **Playwright worker-port persistence (P6):** `resolvePort` persists the self-allocated free port into `process.env`, so Playwright's test workers (which re-evaluate the config) reuse it instead of allocating a divergent port that points the browser where nothing is listening (the 'home/About specs not reachable' bug).

## 0.3.2 - 2026-10-16

Alembic runner falls back to `uv run alembic` for a never-synced uv project (auto-creates the venv + syncs declared deps before running), so `lk lakebase-new-migration` no longer fails ENOENT on a fresh/rehydrated clone with no .venv. CI is unaffected (venv-local bin still wins first).

The scaffolded Playwright config now self-allocates a FREE port via the shared scripts/port-utils.sh `free_port` helper when E2E_BACKEND_PORT / E2E_CLIENT_PORT are not handed in (e.g. a direct `npx playwright test`), so a stale server on 8000/5173 no longer makes webServer hard-fail. One free-port owner, two entry points (run-tests.sh and the config itself).

## 0.3.1 - 2026-10-13

Scaffold now generates and registry-normalizes the client's `package-lock.json`.

A scaffolded UI project's `client/` shipped without a committed `package-lock.json`. The user's hand-generated lock (made on the Databricks network) pinned `npm-proxy.cloud.databricks.com` in its `resolved` URLs and hung a cold install off the Databricks network. `createProject` now runs `npm install --package-lock-only` in `client/` before the initial commit and host-swaps any proxy `resolved` URL to `registry.npmjs.org` (integrity unchanged – the proxy is a passthrough mirror), so the committed lock resolves from the public registry. Non-fatal: a resolve failure warns and continues.

## 0.3.0 - 2026-10-13

feat(dotnet): .NET language support with EF Core or Flyway migrations (#4)

## 0.2.51 - 2026-10-11

- Drop duration/ETA/slow framing from provisioning narration (create-project report lines): say what is happening in plain present tense, no timing.
- Scaffold .gitignore now ignores the detached-drive pid file (.consort/drive.pid) and the Playwright-MCP browser scratch (.playwright-mcp/), so neither re-dirties the tree nor blocks the next experiment fork's clean-tree check.

## 0.2.50 - 2026-10-11

Teardown hard-deletes the Lakebase project with `--purge` so the project name is freed immediately, instead of a soft delete that leaves a `delete_time` tombstone keeping the slug reserved (which later blocks re-creating a same-named project). Every caller is a teardown/cleanup context (scaffold teardown, orphan sweep, live-test cleanup).

## 0.2.49 - 2026-10-09

Unifies CI-token minting onto ONE canonical identity (durable 90-day PAT, comment `GitHub Actions (<repo>)`, OAuth fallback where PATs are disabled) shared by create-project, the `lakebase-sync-ci-secrets` repair CLI, the seed rehydrate (setup.sh Step 7g), the pre-push hook (now a thin delegator), and a NEW expiry-aware preflight.

- `ciTokenExpiry()` reads `databricks tokens list` (live tokens only) and `ensureCiSecretsFresh()` re-mints when a secret is missing, no live canonical token exists, or the token is within the re-mint margin – else no-op.
- Wired fail-soft into `prepare-pr` (before the push) and `scm-merge` (before the promote), the two CI-dispatch seams. Never blocks.
- Fixes the "CI fails on empty/expired DATABRICKS_TOKEN" class without adding a fourth token convention.

Live-proven on a real project; full hermetic suite green (16 new ci-secrets cases).

## 0.2.48 - 2026-10-09

- **The per-feature `pipeline.json` ledger stays TRACKED.** Reverts the 0.2.47 gitignore of `.consort/features/*/pipeline.json` – it's the durable per-story ledger (persisted on the feature branch so it survives across sessions). Ignoring it turned it into local-only state that vanished across sessions and desynced `consort-next`.
- **Promotion conflicts on `pipeline.json` are resolved at the MERGE layer, not by untracking it.** New `reconcilePromoteRunState`: when the promotion PR is CONFLICTING, it merges the base into the PR head keeping the ledger at the run side, then pushes – so GitHub goes mergeable and dispatches CI. Only runs when dirty; a conflict on any non-ledger path aborts and surfaces (real divergence is never auto-resolved).

## 0.2.47 - 2026-10-08

- **lk: a `--help` request never triggers a cold-cache toolkit install** – printing usage has no side effects; a cold cache short-circuits with a 'run lk --warm first' note instead of a silent multi-minute download. (Also fixes a latent `set -e` bug on the cold/LK_NO_INSTALL path.)
- **wait-ci surfaces a CONFLICTING PR instead of polling to timeout** – a merge-conflicted PR has no mergeable ref, so GitHub never dispatches CI; wait-ci now detects it and surfaces 'resolve and re-push' at once rather than spinning for 30 min.
- **CI auth: standalone `lakebase-sync-ci-secrets` repair + verify-and-surface** – create-project no longer swallows a failed CI-auth setup; it verifies the secrets landed and names the gaps + the repair command. The new bin re-provisions (mint PAT + set DATABRICKS_HOST/LAKEBASE_PROJECT_ID/DATABRICKS_TOKEN) an existing repo without recreating the project.
- **gitignore: ignore the per-feature `pipeline.json`** – run-state is no longer tracked onto staging/main, so it can't collide at the promotion merge.

## 0.2.46 - 2026-10-08

- Node (Express) scaffold now serves a Swagger UI at `/docs` (+ `/openapi.json`), parity with FastAPI, for API-only acceptance review.
- Generic `LAKEBASE_SCM_CLIENT` connection-brand env – a new consumer brands its substrate connections with no scm-utils change (the VS Code/Cursor extension brands as `scm-extension/<v>`).
- README: value-first package description; `lakebase-mcp-server` removed from the scm-utils bins table (it ships in the consort package).

## 0.2.45

- **The promote self-heals a stale scaffolded `merge.yml` before merging.** A project whose `SCM_UTILS_REF` was bumped past the tier-guard fix keeps an older `merge.yml` whose `migrate-target` calls `lakebase-schema-migrate apply` against the parent tier – which the guard refuses ("pass allowTier: true"), so the promote's CI migrate fails and `cleanup-lakebase-branches` (needs: migrate-target) is skipped. `mergeFeature` now runs a BEST-EFFORT pre-merge workflow self-heal (`defaultRefreshPromoteWorkflows`): it `detectWorkflowDrift` + `updateWorkflows` + commits/pushes the drifted workflow onto the PR head BEFORE the merge, so the merge commit carries the corrected `apply-tier` step and the `<tier> Merge` run passes. Never blocks the merge (a detect/refresh/push failure is a warning; the local-migrate fallback still keeps git + schema in sync). The `lakebase-doctor` workflow-drift hint now names this `apply`→`apply-tier` skew and the self-heal.

## 0.2.44

- **The local client verify now runs the strict typecheck (`tsc --noEmit`), matching CI.** CI builds the client with `tsc --noEmit && vite build`, but the local build-lane honest-GREEN + deploy feature-verify ran only vitest + Playwright against the Vite dev server (loose), so a cross-story type regression – a later story making a field required, breaking an earlier story's construction of that type – passed local GREEN and was caught only by CI after promote. `run-tests.sh`'s client block now runs `npm run typecheck --if-present` before the Vitest suite (a type error fails the run, before the slow suite); `--if-present` no-ops on an older scaffold without the script. Covers both the full run and the `SFTDD_CLIENT_ONLY` build-honest-GREEN pass.
- **Credentials are no longer passed as command-line arguments in secret-auth + runner-setup (security).** The 90-day user-identity PAT is fed to `secrets put-secret` via a `--json @/dev/stdin` body (a new `runDatabricks({ input })` stdin path, EPIPE-guarded, `string_value` preserved) instead of `--string-value <pat>`, so it never enters the process table. The self-hosted runner registration token is passed via `execFileSync` argv rather than a shell-interpolated `execSync` string, dropping the `/bin/sh -c` wrapper that also carried it and closing the shell-trace / injection surface.

## 0.2.43

- **CI substrate resolve falls back to GitHub when the registry can't serve the tarball yet.** The registry-first resolve had no fallback for version-tag refs, so a freshly-published substrate version blocked by the proxy's same-day security screen (~24h) hard-failed CI on `npx` ETARGET. The resolve step now probes the tarball once (`npm view dist.tarball` + a `curl` HEAD) and falls back to the `github:` source form when the registry can't serve it, so a same-day publish never stalls CI.
- **Merge reconciles the local tier ref to origin after a remote merge, regardless of HEAD.** The post-merge fast-forward only ran when HEAD was the feature branch, so a promote interrupted after the remote merge (e.g. a downstream migrate failure) could leave the local tier behind – the next sprint then planned on stale code and the next push rejected non-fast-forward. A new `reconcileTierToOrigin` fast-forwards the local tier without a checkout; best-effort, never destructive.
- **Scaffold conftest migration-restore warns instead of swallowing silently.** The teardown catch is narrowed to `(CommandError, OperationalError)` and prints a warning, so a genuine restore failure surfaces rather than passing silently.

## 0.2.42 - 2026-09-23

E2E verify never reuses a stale server (CI=1 on every Playwright invocation + stale conventional-port cleanup; issue #197). Runtime SCM claim state is never git-tracked: writeWorkflowState self-heals the untrack + .gitignore coverage on every write, so a checkout can no longer restore a stale claim and block the next feature's drive (issue #203 / Finding 28). The CLI wrapper scrubs a stray DATABRICKS_WORKSPACE_ID from every child env (bare ID dialed https://<id>; issue #204.1).

## 0.2.41 - 2026-09-23

Registry-first installs: the lk shim and CI workflow templates resolve version-tag refs as published npm tarballs (@databricks-solutions/lakebase-scm-utils@<version>) with the GitHub source form kept as fallback for unpublished tags and branch/SHA refs. Cuts cold-cache toolkit installs from minutes (git clone + install) to seconds (tarball) once the version is on the registry.

## 0.2.40

The appended Playwright E2E block self-allocates free ports, so consort-upgraded projects get local-E2E port resiliency too.

- **fix(enable-e2e): the E2E block appended to `run-tests.sh` now allocates free ports itself.** v0.2.39 added local E2E free-port allocation to the substrate's inline `run-tests.sh`, but consort's UPGRADE path resets `run-tests.sh` to a block-less base and re-appends the E2E block via `enableE2eForProject` – which had no port allocation, so an upgraded project's E2E could still collide with a stale `:8000` / `:5173`. `runTestsE2eBlock` now sources `port-utils.sh` and exports `E2E_BACKEND_PORT` / `E2E_CLIENT_PORT` / `VITE_PROXY_TARGET` at its top, self-contained (idempotent when the base already set them; a no-op when `port-utils.sh` is absent). Guarded by `enable-e2e.test.ts`.

## 0.2.39

Fix the scaffolded substrate scripts' bin resolution: route through `./scripts/lk`, never a root `node_modules`.

- **fix(scaffold): five scripts probed a root `node_modules/.bin/lakebase-branch` this layout never creates, then misdirected to `npm install`.** `refresh-token.sh`, `connect-main-branch.sh`, `delete-lakebase-branches.sh`, `set-production-db-secrets.sh`, and `sanitize-branch-name.sh` each carried a copy-pasted preamble resolving the substrate bin from `$WORK_TREE/node_modules/.bin/...`. But a scaffolded project has no root `package.json` / `node_modules` – the substrate is installed by `./scripts/lk` into a shared version-keyed cache and run via `node dist/...`. So the probe could never be satisfied on a fresh clone, and its "Run 'npm install'" hint pointed at a root with no manifest (ENOENT). All five now `source` a shared `resolve-scm-bin.sh` (`run_scm_bin <bin> …`) that defers to `./scripts/lk`, which owns cache resolution AND auto-installs a cold cache. Guarded by `scaffold-output-contract.test.ts`.

## 0.2.38

Fix the v0.2.37 provisioning guard: verify EXISTENCE, not a nonexistent READY state.

- **fix(create-project): the fail-closed verification required `current_state === "READY"`, which the Lakebase project API never returns – so it false-failed EVERY create.** v0.2.37 added a post-create `get-project` check requiring `current_state === "READY"`, but `databricks postgres get-project` returns no lifecycle state at the project level (only `name` / `uid` / `status` metadata). The check therefore always saw "unknown" and threw `did not reach READY (state: unknown)`, breaking all project creation and the extension's adopt / "set up Lakebase" flow. The guard now keys on PRESENCE: get-project FINDING the project is the provisioning signal. It still throws when the project is ABSENT (the original silent-failure it was added for) and, defensively, on an EXPLICIT non-READY state. Regression-guarded in `lakebase-project.test.ts`.

## 0.2.37

Fail-closed Lakebase provisioning; scaffold dependency + local-E2E hardening.

- **fix(create-project): `createLakebaseProject` verifies the project actually provisioned, instead of fabricating success.** The old code defaulted a missing `current_state` to `"READY"` and synthesized `uid`/`name` from the input args, so a `databricks postgres create-project` that exited 0 WITHOUT a live project (an async op returning before completion, or a no-op response for a reserved / soft-deleted slug) was reported as "Project created successfully" with `warnings: []` while nothing was provisioned. It now re-reads via `get-project`, polls briefly for `READY`, and throws `LakebaseProjectError` when the project is absent or non-READY (the pure `assertCreatedProjectReady` is unit-tested in `lakebase-project.test.ts`).
- **fix(scaffold/python): cap `starlette>=0.46.0,<1.0` in the scaffolded `pyproject.toml`.** FastAPI declares `starlette>=0.46.0` with no upper bound; Starlette 1.x changed the routing internals so `app.include_router()` registers zero routes (mounted feature routers 404, directly-decorated routes still serve). A fresh `uv sync` could resolve the incompatible pair, the "works in the original dir, 404s in a fresh clone" failure. The cap holds the transitive in FastAPI's supported range.
- **fix(scaffold/run-tests): local client + root Playwright E2E free-port-allocate like CI (`pr.yml`).** `run-tests.sh` gained an idempotent `ensure_local_e2e_ports` (sources `port-utils.sh`; exports `E2E_BACKEND_PORT` / `E2E_CLIENT_PORT` / `VITE_PROXY_TARGET`), called in the client E2E block and the root self-heal block, so a stale `:8000` / `:5173` (e.g. a `/deploy` server whose teardown did not run) can no longer hard-fail Playwright's webServer.

## 0.2.36

Unbreak the per-story accept/merge: force-checkout past disposable runtime-artifact churn.

- **fix(merge): `mergePaired` force-checks-out the merge target, past the disposable `.consort`/`.lakebase` churn.** `mergePaired` switched branches with a plain `git checkout <into>`, which ABORTS on the uncommitted runtime-artifact churn (`RUNTIME_ARTIFACT_IGNORE`) a mid-workflow accept deliberately leaves in place, wedging `consort-pipeline accept` -> `mergePaired` (and any capture/replay run reaching it). `gitCheckoutExistingBranch` gains an opt-in `force` param that `mergePaired` uses, but it first REFUSES if any dirty *tracked* file lives OUTSIDE `RUNTIME_ARTIFACT_IGNORE`, so `-f` never discards real source (mirrors `assertCleanForFork`). The fresh-branch `createPairedBranch` path stays plain/abort-on-dirty. Regression-guarded (`paired-branch-merge-dirty.test.ts`).

## 0.2.35

Make scaffolded lockfiles installable OFF the Databricks network.

- **fix(scaffold): scrub the npm-proxy host from the client lockfile before `npm ci`/`npm install`.** Deps locked on a Databricks machine bake `npm-proxy.cloud.databricks.com` into every `resolved` URL, so `npm ci` HANGS for anyone off that network (external `/consort:start`, a fresh clone). Ships `scripts/scrub-npm-lock.sh` (`scrub_npm_proxy_lock`, rewrites the proxy host to `registry.npmjs.org`; integrity hashes stay valid) and sources + calls it before every `npm ci`/`npm install` site in `run-dev.sh` and `run-tests.sh` (client Vitest, client Playwright, root). No-op when the lockfile is absent or already public. Pinned by `scaffold-output-contract.test.ts`.

## 0.2.34 - 2026-09-09

Scaffold live-run fixes (pm22/pm23):
- Makefile `run` binds $PORT via doubled `$$\{PORT:-8000\}` (a single $ made `make` consume it, so uvicorn got `--port` with no argument and never booted) + binds 127.0.0.1.
- deploy-verify health_path is `/health`, not `/` (the SPA catch-all that 404s in the build lane when client/dist is unbuilt).
- Regression guards in scaffold-language.test.ts + deploy-targets.test.ts.

## 0.2.33 - 2026-09-09

The `lk` shim's fallback liveness line during the one-time toolkit `npm install` now names it the Consort **TOOLKIT itself** (the kit – one-time per version, cached + reused across projects), instead of a bare "Consort toolkit". This stops a watcher/agent that relays the run from misattributing the wait to the app, a "dashboard component", or the CI runner (all wrongly blamed for this install). Positive wording only – the heartbeat is relayed into run output, where a "NOT the X" negative reads as noise. Guard updated in `scaffold-output-contract.test.ts`. Template-only; no dist rebuild.

## 0.2.32 - 2026-09-09

On macOS `localhost` resolves to IPv6 `::1` first, but the scaffolded servers bind IPv4 (uvicorn's default host is `127.0.0.1`, Vite likewise). A readiness poll of a `localhost` URL stalls on `::1` where nothing listens and reports the app **"not reachable after 60s"** even though it's healthy on IPv4 – so the suite/verify never runs. Seen live on stockflow: the deploy-verify probe of `http://localhost:8002/` aborted while `GET /` and `/health` returned 200 on IPv4.

Two probes carried this footgun; both pinned to 127.0.0.1 end-to-end:
- **`client/playwright.config.ts`** – `BACKEND_URL`/`CLIENT_URL`, `baseURL`, and the Vite proxy target → `127.0.0.1`; uvicorn and `npm run dev` now bind `--host 127.0.0.1`.
- **`deploy-targets.yaml`** – local target `base_url: http://localhost:8000` → `http://127.0.0.1:8000` (the deploy/verify reachability poll fetches this).
- **`common/client-reference/playwright.config.ts`** – same fix in the reference doc.

Regression guards in `scaffold-client.test.ts` + `deploy-targets.test.ts`. Full suite green (1149). No dist rebuild – templates ship raw, no script source changed.

## 0.2.31 - 2026-09-09

The scaffold `.gitignore.base` template ignored most `.consort/` per-run state (`agent-log.jsonl`, `run-config.json`, `next.json`, `cycles/`, `experiments/`, `pipeline.json`, …) but was missing four per-run paths, so they surfaced as untracked working-tree churn in a scaffolded project:

- `.consort/.recorder-state.json` – the turn recorder's internal file-hash map
- `.consort/routing-decisions.jsonl` – the routing-decision diagnostic stream
- `.consort/turns/` – per-turn record dirs
- `.isaac/` – unrelated agent tooling's local config

All four are re-created every run and are **not** design corpus (the curated replay corpus lives in the kit repo, never in a scaffolded project). The turn recorder already treats the first two as internal, and the experiment-cut guard already tolerates `.isaac/` by name.

Because `git status --porcelain` never reports gitignored paths, ignoring them stops them **blocking the feature-branch / experiment fork's clean-tree check even on a kit whose check still counts untracked files**, and stops a corpus `git add` from sweeping per-run junk into history.

Regression test added in `scaffold.test.ts` (mirrors the existing per-run-ignore guards). No `dist` rebuild – the template ships raw in `templates/` and no script source changed. Full suite green (1147).

## 0.2.30 - 2026-09-08

Fixes the client-E2E port collision on the deploy-verify path (live: portfolio-manager19).

The backend Playwright `webServer` was `reuseExistingServer: false`, so when the deploy-verify harness had already served a migrated app on `E2E_BACKEND_PORT`, Playwright tried to boot its own backend on that same port and died with "address already in use" before any spec ran.

Fix: `reuseExistingServer: !!process.env.BASE_URL`. `deploy.ts` exports `BASE_URL` when it pre-serves a migrated app, so Playwright reuses it (no collision). Off the deploy path (build honest-GREEN + CI, `BASE_URL` unset) it stays `false` so Playwright boots + re-migrates its own backend – the stale-schema false-GREEN guard is preserved exactly.

Typecheck clean; 1146 tests pass.

## 0.2.29 - 2026-09-08

Ships the four commits that landed on top of v0.2.28:
- feat(templates): scaffold run-dashboard.sh + document run must bind $PORT (consort v0.3.73 scaffolds this; absent from v0.2.28)
- feat(run-tests): gate client E2E on CONSORT_CYCLE_LAYER
- fix(experiment-cut): ancestry-aware fork start-point
- fix(run-tests): run client Playwright E2E in the LOCAL loop (was CI-only false GREEN)

Typecheck + build clean; 1146 tests pass.

## 0.2.28 - 2026-09-03

- fix(scaffold): root-dep self-heal in run-tests.sh + seed PYTHONPATH in run-dev.sh

## 0.2.27 - 2026-09-03

- chore(gitignore): ignore transient .consort build run-state (cycles/, experiments/, pipeline.json)

## 0.2.26 - 2026-09-03

next.json is the drive's per-stop state pointer, rewritten every stop, the same run-state class as agent-log.jsonl/drive-live.log. The scaffold .gitignore now ignores it, so a committed next.json can't re-dirty the tree and re-block the experiment cut. No code change.

## 0.2.25 - 2026-09-03

sourcemap:false in tsup: the committed dist (consumed as a github dependency + bundled into the extension) dropped from 138M to 69M by removing .map files that carry no runtime value. Lightens consort's npm ci of this github dep. No code change.

## 0.2.24 - 2026-09-03

client/playwright.config.ts detects the backend stack (mirrors run-tests.sh) instead of hardcoding Python: python -> alembic+uvicorn; nodejs -> npm run migrate+start; java/kotlin -> flyway+spring-boot, each with its health URL. A nodejs (or java/kotlin) scaffold's E2E can now boot instead of launching the wrong stack. Builds on v0.2.23 (language persistence, connection application_name across all languages, bundling-safe version).

## 0.2.23 - 2026-09-03

Single consumed release folding: language persisted at scaffold (build lane resolves app/+.py vs src/+.ts by language); root npm install in post-checkout; corrected doctor .env hint; soft-delete-aware rollback guidance; connection application_name stamped as consort/<version> (under a Consort drive) or scm-utils/<version> across python/node/java/kotlin (no hardcoded 'unknown'); version inlined at build so it survives bundling in the VS Code extension.

## 0.2.22 - 2026-09-02

Host-swap package-lock.json's 640 resolved URLs from npm-proxy.cloud.databricks.com to registry.npmjs.org. As a github: dependency, a cold install ran npm against the proxy-pinned lockfile and hung indefinitely off the Databricks network. Integrity unchanged (proxy is a passthrough mirror). Adds an anti-recurrence guard (tests/bdd/lockfile-registry-guard.test.ts).

## 0.2.21

Correct the v0.2.20 `application_name` brand: `consort/<v>` from Consort, `scm-utils/<v>` when direct – each with its OWN version.

- **fix(connection): restore the two-brand `application_name` scheme.** v0.2.20 wrongly branded EVERY connection `consort/<version>`; `connectionApplicationName()` now again returns `consort/<consort-version>` when the work comes from Consort (`CONSORT_VERSION` set) and `scm-utils/<scm-utils-version>` when scm-utils is invoked directly (the VS Code extension / bare CLI) – each carrying its respective version. This flows through the DSN (`buildPostgresUrl`) to the app runtime, `alembic`, `pytest`, `knex`, and `psql`.
- **fix(scaffold): the scaffolded scripts + app resolve the same two-brand label.** `post-checkout.sh` / `setup-federation.sh` export `PGAPPNAME=consort/<consort-version>` under a drive, else `scm-utils/<scm-utils-version>` – the scm-utils version is **stamped at scaffold time** (`deployScripts` now substitutes `{{LAKEBASE_SCM_UTILS_VERSION}}`, as the workflows already do; runtime shell cannot know this package's version). The scaffolded app (`python/app/database.py`, `nodejs/knexfile.js`) inherits the label from `.env`/`PGAPPNAME`, else `consort/<CONSORT_VERSION>` under a drive. Tests: `application-name.test.ts`, `dsn-application-name.test.ts`, `scaffold.test.ts` (asserts no literal placeholder ships).

## 0.2.20

`application_name = consort/<version>` on EVERY Lakebase connection; fix the v0.2.19 verify-allowlist patterns.

- **feat(connection): stamp `consort/<version>` on every connection this kit opens or hands out – one uniform, versioned identity.** Previously only three direct `pg.Client`/pool sites were labeled; the DSN, the scaffolded app's runtime, migrations, tests, and the kit's own psql probes connected UNLABELED. Now:
  - `connectionApplicationName()` always returns `consort/<version>` – the running Consort version (`CONSORT_VERSION`) under a drive, else this package's own SemVer when used directly – dropping the version-less `scm-utils/` variant so there is one brand everywhere.
  - `buildPostgresUrl()` puts `application_name` IN the DSN (a libpq + node-postgres URI parameter), so every DSN consumer – the app's uvicorn/psycopg runtime, `alembic`, `pytest`, `knex`, `psql` – is labeled by the connection string it is handed.
  - The scaffolded app (`python/app/database.py` single-door `_normalize_url`, `nodejs/knexfile.js`) preserves an incoming consort-labeled DSN and otherwise defaults to `consort/<version>`.
  - The scaffolded scripts (`post-checkout.sh`, `setup-federation.sh`) export `PGAPPNAME=consort/<version>` (from `CONSORT_VERSION` / the pinned `.lakebase/kit-ref`) and write it into `.env`, so the psql readiness probes, the Spring `jdbc` `ApplicationName`, and every `.env`-sourcing tool inherit the same label.
  Tests: `application-name.test.ts`, `dsn-application-name.test.ts`.
- **fix(scaffold): widen the `.claude/settings.json` allow patterns to command-family prefixes with a trailing `*`.** v0.2.19's patterns were too narrow: only the backend forms matched (`Bash(uv run pytest *)`), while the driver's real e2e + kit-shim commands were still denied – `Bash(npm run test:e2e)` (no `*`) missed `npm run test:e2e -- <spec>`; `Bash(npm --prefix client run test:e2e)` missed `npm --prefix /abs/client run test:e2e …` (a literal middle token can't match a variable path); `Bash(npx --yes playwright test *)` missed `npx playwright test …` (a literal `--yes` rejects a command without it); and `./scripts/lk consort-log …` was absent. Live runs confirmed the matching rule: only a trailing ` *` (allow-any-suffix) matches; an exact pattern rejects args, and a literal token can't match a variable one. The patterns are now command-family prefixes with end-`*` – `Bash(npm run *)`, `Bash(npm --prefix *)`, `Bash(npx playwright *)`, `Bash(./scripts/lk *)`, `Bash(uv run *)` – which cover every observed driver form without whack-a-mole. The guard test was rewritten to assert the allowlist COVERS the real driver command forms (via a matcher mirroring Claude Code's `Bash(prefix *)` semantics), instead of asserting a literal string – the prior test codified the bug by asserting the exact `Bash(npm run test:e2e)`. Test: `scaffold.test.ts`.

## 0.2.19

Ship a scaffolded `.claude/settings.json` so a headless drive can self-verify.

- **feat(scaffold): pre-allowlist the project's verify commands in a committed `.claude/settings.json`.** A scaffolded project is driven by the deterministic orchestrator, which spawns each role agent HEADLESSLY (`claude --agent <role>`), with no human present to answer an interactive permission prompt. Its role agents must run the project's real-branch-DB verify (`./scripts/run-tests.sh`, `uv run alembic`/`pytest`, the client `test`/`test:e2e`, `playwright install`), but a scaffolded project shipped no permission allowlist, so every one of those invocations was gated pending an approval no one could grant – the drive could not self-confirm GREEN and re-raised a stale escalation instead. The scaffolder now deploys `.claude/settings.json` (new `deployClaudeSettings`, wired into `scaffoldStaticAll`) carrying exactly those verify commands, skip-if-exists so it never clobbers a user's own settings. **Why `settings.json` (the committed *project* source) and NOT `settings.local.json` (the *local* source):** the drive spawns each agent with `claude -p --setting-sources project`, which loads ONLY `.claude/settings.json`; `settings.local.json` is never sourced by the spawned agent, so an allowlist placed there is invisible to the drive (the observed wall – the allowlist "wasn't honored" because it was in the local source). A committed `settings.json` also travels with the project, so every teammate's drive inherits it. Test: `scaffold.test.ts` (+2 guards – ships the verify allowlist; never clobbers an existing settings.json).

## 0.2.18

Complete the migrate-before-serve e2e fix: pin the served DB into the Playwright webServer env.

- **fix(e2e): forward `DATABASE_URL` (and `VERIFY_DATABASE_URL`) into the scaffolded Playwright backend `webServer` env.** v0.2.17 made the backend `webServer` run `alembic upgrade head && uvicorn …` (migrate-before-serve, no reuse), but the `webServer` command does NOT inherit the shell's `DATABASE_URL`, so `alembic` could migrate a different database than `uvicorn` served – leaving the served schema missing a story's new table (the reconcile 500). `client/playwright.config.ts` (and the `client-reference`) now forward `DATABASE_URL` and `VERIFY_DATABASE_URL` into that `env` when set, so the migrate step and the served app resolve the SAME DB (run-tests.sh exports the ephemeral `VERIFY_DATABASE_URL` when the substrate provides an isolated child, else the branch DB). Only forwarded when set, to keep the env clean. Test: `scaffold-client.test.ts` (+1 guard asserting both keys are forwarded).

## 0.2.17

Two connection/e2e-harness fixes.

- **fix(connection): the `application_name` label now reaches the POOLED path too (`PGAPPNAME`).** v0.2.16 stamped `application_name` on the two direct `pg.Client` sites, but the PRIMARY path – `createLakebasePool` (used by `schema-diff`, `reconcile-tier`) – came back with an EMPTY `application_name`: `createLakebasePool` builds its own pg config and drops a passed `application_name` (accepted by the type since `LakebasePoolConfig extends PoolConfig`, but ignored at runtime). node-postgres honors the `PGAPPNAME` env as the connection's `application_name` and `createLakebasePool` doesn't override it, so `getConnection`'s pool branch now sets `process.env.PGAPPNAME = connectionApplicationName()` before creating the pool. Live-verified: the pooled connection lands in `pg_stat_activity` as `consort/<version>` (under a Consort run) / `scm-utils/<version>` (direct).
- **fix(e2e): the scaffolded Playwright backend migrates before serving + never reuses a stale server.** `client/playwright.config.ts` (and the `client-reference`) started the backend with plain `uvicorn` and `reuseExistingServer: !process.env.CI`. Locally that reused a uvicorn started BEFORE a later story's migration – GET hit the old table (ok), a write to the new table 500'd – and the reuse skipped any migration step. The backend `webServer` now runs `alembic upgrade head && uvicorn …` with `reuseExistingServer: false`, so every e2e run gets a fresh, migrated backend against the current schema. The frontend keeps reuse (no schema). Test: `scaffold-client.test.ts` (+1 guard).

## 0.2.16

Stamp a transparent `application_name` on the substrate's Postgres connections.

- **feat(connection): set `application_name` on the pg connections this package opens – `consort/<version>`
  under a Consort run, `scm-utils/<version>` when used directly.** A transparent connection label
  (standard practice; visible to the database OWNER in their own `pg_stat_activity`) that identifies
  which tool connected and which build, reading no table contents. New `connectionApplicationName()`
  (get-connection.ts) resolves the label: it reads the `CONSORT_VERSION` env (which Consort exports from
  its own version) and returns `consort/<that>`; with no env – the VS Code extension or a bare `lakebase-*`
  CLI – it falls back to this package's own brand + SemVer via a new leaf `self-version.ts`
  (`substrateSelfVersion()`, a dist-safe package.json read that never throws). Applied at both direct
  `pg.Client` sites (get-connection ping, branch-schema diff). Brands + the env-var contract are named
  constants in `constants.ts`. Never breaks a connection (an unresolved version → `scm-utils/unknown`;
  a blank env is ignored) and stays within Postgres's 63-byte `application_name` limit. Test:
  `application-name.test.ts` (5).

## 0.2.15

Doctor enforces the documented Python **3.10** floor (was major-only).

- **fix(doctor): the prereq check now gates on the minor version, so a 3.9 interpreter no longer
  reports `[doctor] environment ok`.** The `python` prereq was `minMajor: 3`, which can only express
  "some Python 3", so macOS's system `python3` (3.9.6) passed the doctor while the hint promised
  3.10+ – observed directly: `lakebase-create-project` printed `[doctor] environment ok` on a 3.9.6
  machine. `parseVersion` already extracts `{major, minor}`, so the minor was parsed but never
  compared. Added an optional `minMinor` field to `PrereqSpec` (the floor becomes `minMajor.minMinor`
  when set) and set the python prereq to `minMajor: 3, minMinor: 10`; `checkPrereq` now warns when the
  major matches but the minor is short, and the messages read `3.10+`. Only `python` sets a minor
  floor; the other prereqs keep their major-line floors unchanged. Pairs with the consort `bootstrap.sh`
  fix for the same class (a present-but-below-floor tool reporting green). Test: `doctor-prereqs.test.ts`
  (+1, plus the previously-silent 3.9 case now asserted).

## 0.2.14 - 2026-08-24

The deploy-verify's `run-tests.sh` only ran the **project-root** Playwright layout (root `playwright.config.ts`). A full-stack project keeps its SPA's Playwright under `client/` (config + `client/tests/e2e/`), which CI runs as its own client-gated step – so **local acceptance skipped the client E2E entirely** and failures (a stale scaffold spec, an undeclared `uuid` import) surfaced only in CI, never at the per-story deploy gate.

- `addE2eToRunTestsScript` now appends a **client-workspace branch** mirroring CI: `cd client && playwright install chromium && playwright test --pass-with-no-tests` (reuses the deploy gate's already-running app via `reuseExistingServer`, so no rebuild; browser install is cached).
- The appender **upgrades an old block in place** (base marker present, client marker absent) rather than no-oping, so the fix retrofits without a duplicate block.
- The scaffold starter `home.spec.ts` now carries a **DELETE-when-the-home-route-is-rebuilt** note.

Full suite green (1119 passed).

## 0.2.13 - 2026-08-24

`lk` toolkit install now shows real progress and can't time out.

- **Streams what is being installed.** `install_pkg` runs npm with `--loglevel=http` and forwards its per-package fetch lines (prefixed `lk:` so the narrator relays them) as they land – falling back to an elapsed-time line only when npm is briefly between fetches. npm's progress bar is TTY-only and was silent when piped to a relay log; now the download narrates each package.
- **`./scripts/lk --refresh --detach`** (pass `--detach` after `--refresh`/`--install`) re-launches the install in its OWN session via node (setsid), returning at once – so a ~1-2 min install never hits the harness ~2min bash timeout and survives the turn ending. Progress streams to a log the caller relays poll-once with `consort-watch --since`.

Template + test only; dist unchanged.

## 0.2.12

Toolkit-install liveness (scaffolded `lk`).

- **fix(lk): heartbeat during the toolkit install so a backgrounded `--refresh` shows
  progress.** `install_pkg` printed one "Downloading…" line then ran `npm install >&2`;
  npm's progress bar is suppressed when stderr is not a TTY (exactly a backgrounded
  `--refresh` whose output is a redirected log), so the log sat silent for the whole
  1-2 min install and looked hung. `install_pkg` now runs npm in the background and
  prints an elapsed-time line every 15s until it exits, so a tailing relay shows
  liveness regardless of TTY. + a scaffold-output-contract guard.

## 0.2.11

Deploy pre-serve migrate + gitignore hygiene (scaffold templates).

- **fix(deploy): the `local` deploy target now ships a `migrate:` command.** `deploy.ts`'s
  pre-serve forward-migrate is gated on `cfg.migrate`; the scaffold's `deploy-targets.yaml`
  (the source scaffolded into projects) had no `migrate:` entry, so the gate served the
  experiment branch UNMIGRATED – DB-backed routes 500'd with `relation "..." does not exist`
  even though honest-GREEN verify (which migrates a disposable child) passed. The v0.3.8 fix
  had landed only in the consort copy of the template, not this scaffold source. Added
  `migrate: ./scripts/flyway-migrate.sh` (language-dispatches: Python→alembic, Node→knex,
  Java→flyway) + a `scaffold-output-contract` guard so it can't drift again.
- **chore(gitignore): exclude transient `.consort/drive-live.log` + `.consort/diagnostics/`.**
  The backgrounded drive's live log and the `consort-diagnose` bundles are per-run artifacts;
  a stray `git add -A` from a build commit must not carry them into history. Guarded.

## 0.2.10

Scaffold fix: `run-tests.sh` no longer reports a hollow pass when client tests can't run.

- **fix(run-tests): fail fast when client test files exist but there is no `client/package.json`.**
  The client Vitest block runs only when `client/package.json` exists, so a project scaffolded with
  no client SPA (`uiTrack`/`clientFramework=none`) whose design still authored client-owned ACs – the
  agents wrote a home-screen `*.test.tsx` / e2e `*.spec.ts` against a client that was never built ,
  had its entire client suite SILENTLY SKIPPED, greening every client-owned AC with ZERO coverage (a
  false GREEN that surfaces, if ever, only as "the home screen doesn't exist" at the acceptance gate).
  `run-tests.sh` now detects, on the authoritative full run, client test files present under `client/`
  with no `client/package.json` to run them and EXITS NON-ZERO with a loud diagnosis, before any
  backend/migration work. A genuinely backend-only project authors no client tests, so it never trips.
  Covered by `tests/bdd/run-tests-client-only.test.ts`.

## 0.2.9

Makes the `@databricks/*` bundling FORMAT-SPECIFIC – fixes the ESM regression 0.2.8 introduced.

- **fix(esm): keep `@databricks/*` EXTERNAL in the ESM build; bundle it in CJS only.**
  0.2.8 added `@databricks/*` to a single `noExternal` that applied to BOTH formats. That
  fixed the CJS/extension host (ESM-only `@databricks/lakebase` is now inlined + require-able)
  but BROKE the ESM build: esbuild inlined `@databricks/lakebase` -> `@databricks/sdk-experimental`,
  whose runtime `require("https")` (a Node built-in) became a `__require` shim that throws
  `Dynamic require of "https" is not supported` the moment an ESM CONSUMER loads the barrel.
  consort imports scm-utils as ESM, so its whole suite failed to load (116 suites). tsup is now
  an ARRAY of two format-specific configs: the ESM (`.js`) build leaves `@databricks/*` external
  (Node's ESM loader imports it fine), the CJS (`.cjs`) build bundles both `octokit` and
  `@databricks/*` (zero `require()` of any ESM-only dep). Verified: ESM barrel imports cleanly +
  consort's full suite is green; CJS barrel require()s clean, so the extension host is unaffected.
  Purely a build-config fix, no source/API change.

## 0.2.8

Completes the CJS-consumability fix (0.2.7 bundled only `octokit`).

- **fix(cjs): also bundle `@databricks/*` (`@databricks/lakebase`, `@databricks/appkit`).**
  They are ESM-only too, so after 0.2.7 the CJS build still threw `ERR_REQUIRE_ESM` on
  `require("@databricks/lakebase")` in the extension host (traced from `lakebase-scm-extension`'s
  activation log). tsup `noExternal` now covers `octokit`, `@octokit/*`, AND `@databricks/*`;
  verified ZERO `require()` of any ESM-only dep remains in the `.cjs` output, so the extension
  activates cleanly (trees + commands register). Confirmed live in Cursor before release.

## 0.2.7

CJS-consumability fix + leaner create.

- **fix(cjs): bundle `octokit` so the CJS build is require-able in a CommonJS host.**
  octokit v4 is ESM-only (`type: module`, no CJS entry), so the default-externalized
  `require("octokit")` in `dist/scripts/*.cjs` threw `ERR_REQUIRE_ESM` in a CommonJS
  runtime – which aborted `lakebase-scm-extension`'s activation (Electron extension
  host): "failed to load its substrate dependency" -> no tree views, no commands. tsup
  now `noExternal`s `octokit` + `@octokit/*`, so esbuild inlines its (self-contained)
  bundle as CJS and the `.cjs` output is self-contained + require-able. Restores the
  dual-format build's promise that the extension can consume the substrate.
- **change(create): create no longer prefetches the Consort toolkit.** The 180s-capped
  create-time warm kept getting killed on a heavy/slow install and was re-downloaded
  anyway by the post-create `./scripts/lk --refresh` (or first `lk` command, which
  installs a cold cache). Dropped the fragile double-download; the toolkit downloads
  ONCE, at that reliable point. create-project pins `kit-ref` + reports where the
  download happens; the banner drops the toolkit step (provisioning is now ~2-4 min).

## 0.2.6

Central workspace resolution + kit-download UX.

- **fix(central): every `databricks` call now auto-targets the project's workspace.**
  `buildInvocation` (the one wrapper all CLI calls go through) already read `.env`
  `DATABRICKS_CONFIG_PROFILE`; it now also reads `.env` `DATABRICKS_HOST` via a single
  `effectiveHost()` resolver (`opts.host` -> exported `DATABRICKS_HOST` -> `<cwd>/.env`
  `DATABRICKS_HOST`), threaded into both the child env and the profile host-match. So any
  in-project call – doctor, tier-cut, drive auth preflight, credential mint, the agents ,
  targets the project workspace instead of silently falling back to the DEFAULT profile.
  This closes centrally the class the doctor (0.2.2) and tier-cut (0.2.5) fixes patched
  pointwise; no caller can regress it by forgetting to thread a host.
- **feat(lk): plain-language install/refresh + narration.** `--install` / `--refresh`
  (and `--download`/`--update`/`--reinstall`) alias the old `--warm`/`--rewarm`; the
  install narrates ("Downloading the Consort toolkit … one-time, ~1-2 min … ready") and
  runs leaner (`--omit=dev --no-audit --no-fund`).
- **feat(create): create-project narrates.** An upfront one-time-provisioning plan
  (repo / Lakebase / files / runner / toolkit [/ tiers]) with the slow steps' durations,
  and plain "Consort toolkit" wording (was "warm the kit cache").

## 0.2.5

Tier-cut auth fix + recovery bin.

- **fix(tiers): `createLongRunningBranch` now forwards the workspace host to the Lakebase
  branch create.** The `databricksHost` arg was documented as forwarded but was dropped ,
  the tier-cut resolved auth ambiently and fell back to the DEFAULT profile (often an
  unrelated/expired workspace). So a `lakebase-create-project --tiers 2` / `--tiers 3`
  could silently fail to cut staging/dev and leave the project prod-only. The tier-cut now
  runs against the SAME workspace the rest of create used.
- **feat: `lakebase-cut-tier` – recover a missing tier without re-creating.** New bin that
  cuts a long-running tier (`--name staging --fork-from main`), defaulting instance + host
  from the project `.env`. Creates both the Lakebase (no-expiry) and git sides. The
  counterpart when a create-time tier-cut failed. (`lakebase-reconcile-tier` reconciles
  state; it does NOT cut a branch.)
- **create-project: a failed tier-cut is now a loud "INCOMPLETE TIERS" warning** that names
  the exact `lakebase-cut-tier` recovery command instead of a buried message.

## 0.2.4

Kit-warm UX + speed.

- **feat(lk): the runtime-kit install now narrates instead of going dark.** `install_pkg`
  (used by `lk --warm` / `--rewarm` and a cold bin run) prints a leading "installing
  <kit>@<ref> – one-time for this ref (~1-2 min)" line, streams npm's own progress to
  stderr (was `>/dev/null 2>&1`), and prints a "ready (cached ...)" line on success. A
  multi-minute first install no longer looks hung.
- **perf(lk): leaner install – `--omit=dev --no-audit --no-fund`.** The kit ships prebuilt
  `dist/`, so consumers never build; skipping the build-toolchain devDeps (tsup, vitest,
  typescript, esbuild) and the audit/fund round-trips trims the warm. Prod postinstalls
  (`@databricks/appkit`, `protobufjs`) still run.

## 0.2.3

De-sftdd drift sweep + legacy-alias deprecation.

- **deprecate(lk): the scaffolded launcher warns on legacy `lakebase-sftdd-*` /
  `lakebase-tdd-*` bin aliases.** They still route to the kit and run; the one-line
  notice points at the `consort-*` / `lakebase-*` names. Scheduled for removal in
  consort v0.4.0.
- **docs/chore: swept leftover `sftdd`/`tdd`-era drift** from doc prose, comments, and
  help/usage text (the kit is Consort). Fixed stale user-facing references to the
  actual names: `lakebase-sftdd-collapse-heads` -> `lakebase-collapse-heads`,
  `lakebase-sftdd-new-migration` -> `lakebase-new-migration`, doctor remediation
  suggestions -> `consort-experiment` / `consort-spike`, scaffolded-template gate/deploy
  names -> `consort-ux-clean` / `consort-deploy`, and stale `sftdd-config.json` comments
  -> `consort-config.json` (the file the scaffold actually writes).
- **Back-compat unchanged:** the `.sftdd` / `.tdd` artifact-root literals + migration,
  the legacy read of `sftdd-config.json`, and the `--sftdd-dir` CLI alias are all still
  honored. No behavior change.

## 0.2.2

Doctor auth fix.

- **fix(doctor): resolve the profile from the pinned host + thread the host into the auth
  checks.** When a caller pins the TARGET workspace (`create-project`'s `--databricks-host`)
  but no explicit profile, `runDoctor` now resolves the profile that matches that host up
  front and threads the host (sets `DATABRICKS_HOST`) into the `auth token` / `auth describe` /
  `current-user` probes. Previously an unset profile made `databricks auth token` fall back to
  the DEFAULT profile – whose refresh token may be stale – so the doctor failed spuriously even
  though the target workspace authenticated fine. An explicit `--profile` still wins (no
  host-based resolution). Covered by `tests/bdd/doctor-auth-host.test.ts`.

## 0.2.1

Scaffold + teardown polish.

- **fix(scaffold): the project launcher template is now `scripts/consort.sh`** (was the
  stale pre-rename `scripts/sftdd.sh`), matching the consort commands + docs;
  `lakebase-create-project`'s "Next:" hint points at `./scripts/consort.sh plan`. Existing
  scaffolded projects keep their `sftdd.sh` (still works); new scaffolds get `consort.sh`.
- **feat(cleanup): `lakebase-scm-cleanup` defaults `--instance` / `--host` from the project
  `.env`** (`LAKEBASE_PROJECT_ID` / `DATABRICKS_HOST`, what create-project records) when not
  passed, so it can be run from inside a scaffolded project without re-specifying them.
  Explicit flags still win; `--project-dir` selects the `.env`.

## 0.2.0

Adds the `lakebase-scm-cleanup` teardown bin and fixes the doctor's JDK version gate.

- **`lakebase-scm-cleanup`**: safe cleanup / destroy for a project's Lakebase resources –
  `list` (classify trunk / tier / ephemeral), `branches` (delete the ephemeral
  feature/test/uat/perf/spike branches; tiers and the trunk branch are protected), and
  `project` (destroy the whole Lakebase project, guarded by `--confirm <id>`). Dry-run by
  default (`--yes` to apply), idempotent, and partial-failure-honest.
- **fix(doctor): enforce the JDK version floor.** `java -version` writes to stderr and exits
  0, so the stdout-only runner resolved `""` and the version gate short-circuited on
  `&& version`, reporting JDK OK on any version (11 and 22 alike). The version runner now
  captures stdout+stderr, and the gate fails closed: a floored tool with an unreadable version
  warns instead of passing silently.

## 0.1.3 - 2026-08-06

fix(gitignore): ignore `.consort/` per-run files on fresh scaffolds.

The artifact root was renamed `.sftdd` -> `.consort`, but the deployed `.gitignore.base` still ignored `.sftdd/agent-log.jsonl` + `.sftdd/run-config.json`, so a fresh project did not ignore the new `.consort/agent-log.jsonl` / `.consort/run-config.json` – a stray `git add -A` from a build commit could carry one feature's per-run log onto the next branch. Now ignores the `.consort/` per-run files (legacy `.sftdd`/`.tdd` lines kept for pre-rename projects). `RUNTIME_ARTIFACT_IGNORE` (the fork/PR dirty-tree gate) also gains `.consort/`.

Existing projects were already covered by consort's migrateLegacyArtifactDir; this fixes the fresh-scaffold path.

This release was prepared by Isaac.

## 0.1.2

Renames the injected setup-hook API to the Consort name, backwards-compatibly ,
the consort kit renamed its workflow surface to Consort and this lets it drop the
last external-contract naming exception. Every old name is retained, so existing
callers keep compiling and running unchanged.

- **`SftddSetupHooks` -> `ConsortSetupHooks`.** The old type name is kept as a
  structural alias (`type SftddSetupHooks = ConsortSetupHooks`).
- **`CreateProjectArgs.sftddHooks` -> `consortHooks`.** The old field is still
  read as a fallback (`consortHooks ?? sftddHooks`).
- **`AdoptLakebaseProjectArgs.adoptSftddHook` -> `adoptConsortHook`.** The old
  field is still read as a fallback.
- No behavior change; the base scaffolder is unchanged apart from the hook names.

## 0.1.1

Upgrades the React client scaffold so a fresh project ships with a design-system
vocabulary to apply, an app-icon slot, and a reachable + styled example page ,
the pattern consort's UX gate (`lakebase-sftdd-ux-clean`) checks for, so a build
no longer hand-rolls bare, unreachable feature pages.

- **`global.css` component vocabulary.** New shared classes built entirely from
  `var(--token)`: `page`/`card`/`btn`/`field`/`table`/`badge`/`empty-state`/
  `toast`/`navbar`. Every feature page composes these instead of raw HTML.
- **Fuller `theme.css` token set.** The navy scale, semantic light-pill colors,
  the type scale, the 4px spacing scale, radius (incl the sharp-0 primary CTA),
  and navy-tinted shadows the vocabulary needs.
- **App-icon slot.** `public/favicon.svg` (a generic brandable Databricks spark
  mark), wired into `index.html` and shown in the navbar / page titles.
- **Reachable, styled example page.** `pages/AboutPage.tsx` is routed in
  `App.tsx` and linked from a navbar affordance, and `tests/e2e/about.spec.ts`
  navigates the real app to it – the reachable + styled + navigated pattern to
  model feature pages on (a bare, unrouted page is what the UX gate flags).
- `STYLE_GUIDE.md` documents the vocabulary + the icon slot.

## 0.1.0

First stable (graduated from the `0.1.0-beta` line). Ships a fail-fast fix for
expired Databricks authentication, so a dead OAuth session surfaces immediately
with the `databricks auth login` remediation instead of degrading into a
credential-mint hang.

- **Auth preflight now exercises the REFRESH token.** `checkDatabricksAuth`
  (create preflight) and the health doctor's `databricks-auth` check now run
  `databricks auth token --force-refresh` instead of `current-user me` /
  `auth describe`. Those older probes are served from the CACHED access token,
  so they reported "authenticated" even when the refresh token was expired,
  then credential minting (which needs a fresh token exchange) failed much later
  inside the app/tests and degraded into a connection hang. Forcing a refresh
  here fails up front with a clear reason.
- **The scaffolded Python app fails fast on an expired session instead of
  hanging.** `app/lakebase_credentials.py` now raises a distinct, non-retryable
  `DatabricksAuthExpired` (naming `databricks auth login`) when
  `generate-database-credential` reports an invalid refresh token, rather than
  letting a raw `CalledProcessError` bubble into the SQLAlchemy `do_connect`
  pool, where it retried and hung.

## 0.1.0-beta.11

- **`createProject` accepts a pre-existing EMPTY target directory on the
  `--no-github` path.** It previously refused any existing directory, so the
  common "I made the folder first, then ran create in it" case failed with
  `Directory already exists`. A pre-existing empty dir is now fine (mkdir is a
  no-op on it); only a non-empty directory is refused, with the clearer message
  `Directory already exists and is not empty`.
- **`tiers 2`/`3` with `--no-github` is now rejected up front, not after
  provisioning.** Cutting a long-running tier (staging/dev) pushes its git side
  to `origin`, so it requires a GitHub remote. The old behavior provisioned the
  whole tier-1 project and only then skipped the extra tiers with a post-hoc
  warning, leaving a silently under-provisioned project. The incompatible
  combination now fails in the cheap pure-input validation, before the auth
  probe or any provisioning, telling you to supply a `--github-owner` or pair
  `--no-github` with `--tiers 1`.
- Both checks move into a single `validateCreateInputs` preflight helper
  (with the github-owner requirement), so the validation lives in one place and
  is unit-tested hermetically.

## 0.1.0-beta.10

- **`lakebase-doctor` now covers the cold-start prerequisites.** Alongside the
  existing Databricks CLI version gate, the doctor version-checks Node.js 20+,
  Python 3.10+, JDK 17+, npm, and the GitHub CLI (present + authenticated), each
  emitting the same `{name,status,message,hint}` record. A wrong or missing
  prerequisite is now caught up front with a fix hint rather than failing later
  in the alembic / Flyway path or the plugin itself.
- **New `lakebase-enabled` probe.** The doctor now confirms the resolved
  workspace actually has Lakebase (database instances) enabled, rather than
  assuming it from a successful auth. A workspace without Lakebase turned on is
  the highest-consequence cold-start blocker; it now surfaces as a clear doctor
  finding instead of an opaque failure at first provisioning.
- **Fix: `--profile` is no longer threaded onto global CLI commands.** The CLI
  wrapper appended `--profile` to every invocation, which made `databricks
  --version` fail (the CLI parsed the profile as an unknown subcommand). That
  made the `databricks-cli` check report "not found" whenever a profile was set,
  cascading auth / identity / lakebase checks to skip. A new `noProfile` option
  suppresses the thread for profile-independent commands.

## 0.1.0-beta.9

- **Client scaffold now ships a working `.gitignore`.** npm strips a literal
  `.gitignore` from a packed tarball, so the React client template carried one in
  source that never reached an installed consumer; a scaffolded project therefore
  committed `client/node_modules/`, whose Vite/Vitest cache kept the tree
  perpetually dirty and made `scm-prepare-pr` refuse to open the promote PR. The
  template now ships the file as the npm-safe `.gitignore.base`, and
  `deployClientProject` renames it to `.gitignore` at scaffold time (the same
  pattern the base project's `deployGitignore` already uses).

## 0.1.0-beta.8 - 2026-07-26

Substrate deploys its own skills: deployClaudeSkills merges the substrate's discovered skills with the extension kit's (deduped), so lakebase-scm-workflows ships from scm-utils and the kit carries no duplicate.

## 0.1.0-beta.7 - 2026-07-26

Substrate fully decoupled from the extension kit:
- Discovery-based skill/agent scaffolding: the scaffolder discovers skills (SKILL.md) + agents (agents/) at the resolved root instead of naming the kit's skills.
- lk shim resolves the kit package name from a config seam (LAKEBASE_KIT_PACKAGE -> .lakebase/kit-package), not a hardcode.
scm-utils no longer references the extension by name.

## 0.1.0-beta.6 - 2026-07-26

Folds the lk routing fix on top of beta.5:
- fix(lk): route non-prefixed kit bins (lakebase-resolve-sftdd-dir, lakebase-adopt-sftdd, ...) via a substrate->kit fallback that reads ownership from each package's own bin map. Surfaced by the stockflow SFTDD replay; beta.5 (SCM-only path) never exercised an SFTDD bin.

## 0.1.0-beta.5 - 2026-07-26

Track C follow-ups on top of beta.4:
- fix(create-project): pin .lakebase/scm-utils-ref to the scaffolded substrate version
- fix(scm): resolve the git base from the tier parent so tier-1 PRs/merges work
- fix(schema-migrate): add apply-tier subcommand so merge.yml can migrate a protected parent tier
- test(integration): move the SCM-workflow live integration tests in from the kit

## 0.1.0-beta.4 - 2026-07-25

Track C Phase 4: per-package lk bin routing (sftdd/tdd -> kit, everything else -> this substrate) + CI templates follow .lakebase/scm-utils-ref. Closes the hoisting bug where kit-relative node_modules paths broke in consumer installs. FEIP-8298.

## 0.1.0-beta.3

- Add the SFTDD-decoupled base project scaffolders `createProject` and
  `adoptLakebaseProject` (+ `assertAdoptionPreflight`, `_testMakeBrownfieldFixture`)
  to the `lakebase` barrel. The base scaffolders no longer depend on the SFTDD
  orchestration or its templates: the `.sftdd/` lay-down and sftdd-config seeding
  are supplied by injected hooks (`SftddSetupHooks` / `adoptSftddHook`), which the
  SFTDD kit provides. Omitting the hooks creates a plain SCM project. This lets
  the VS Code extension consume project creation from this package directly.

## 0.1.0-beta.2

- Export the health-check doctor (`doctor.ts`) from the `lakebase` barrel under
  the unambiguous alias `runHealthDoctor` (+ `HealthDoctorReport`). The plain
  `runDoctor` in the barrel is the SCM doctor; library consumers that need the
  health-check doctor (e.g. the MCP `lakebase_doctor` tool in
  lakebase-app-dev-kit) use the alias. Fills a gap surfaced re-pointing the kit.

## 0.1.0-beta.1

Initial extraction from `lakebase-app-dev-kit`. History for the moved paths is preserved
via `git filter-repo`.

- SCM workflow state machine + CLIs (`scm-claim-feature`, `scm-prepare-pr`, `scm-wait-ci`,
  `scm-merge`, `scm-doctor`, `scm-reconcile-tier`, `scm-recover-orphans`,
  `scm-abandon-feature`, `scm-adopt-state`, `scm-state`, `scm-feature-branch`).
- Branch + connection substrate (paired branches, convention/long-running branches,
  connection + credential minting, databricks CLI wrapper, profile resolution).
- Schema migration engine (alembic / knex / flyway runners + adapters, migration layout,
  schema diff, new-migration).
- Project scaffold + deploy primitives (scaffold, deploy targets/validate/rollback,
  UC resources, spring-initializr, runner setup, detect-language).
- Shared `git` / `github` / `util` layer.
- The `lakebase-scm-workflows` agent skill.
- `scm-doctor` core no longer imports the SFTDD stale-branch finder: the standalone
  `lakebase-scm-doctor` bin drops the stale-experiment/spike finding (an SFTDD concept);
  the SFTDD kit re-adds it via injection.
