// Kit-owned Vitest config (refreshed by the kit on upgrade; do not edit).
//
// Vitest reads this file in preference to vite.config.ts, so the settings the kit's test harness depends
// on stay current when the kit changes them. It reuses the app's vite.config.ts (plugins, aliases, server)
// and owns the `test` block entirely: a `test` block left in vite.config.ts is ignored.
import { configDefaults, defineConfig, type ViteUserConfig } from "vitest/config";
import viteConfig from "./vite.config";

export default defineConfig(async (env) => {
  // vite.config.ts may export an object, a promise, or a function of the env.
  const exported: unknown = viteConfig;
  const app = (typeof exported === "function" ? await exported(env) : await exported) as ViteUserConfig;
  const { test: _appTest, ...rest } = app;
  return {
    ...rest,
    test: {
      // Component + hook tests run against the real DOM (jsdom), never a mock renderer. Collected from
      // BOTH src/** (co-located) and tests/** (the tests/pages/ layout the design lane routes client
      // component tests to), EXCEPT tests/e2e/, which is Playwright's.
      environment: "jsdom",
      globals: true,
      setupFiles: "./tests/setup.ts",
      // Boot a REAL backend (migrated, against the paired branch) for the whole component run, so component
      // tests hit the real `/api` service, never a mock. The fetch shim in tests/setup.ts routes relative
      // `/api` to it. Torn down after. See vitest.globalSetup.ts.
      globalSetup: "./vitest.globalSetup.ts",
      // A real `/api` round-trip against a Lakebase branch whose compute can be cold (scale-to-zero, a freshly
      // forked verify branch) needs more than Vitest's 5 s default per test.
      testTimeout: 20_000,
      hookTimeout: 30_000,
      // Vitest's `default` reporter for humans, plus the Consort per-test reporter: it streams each
      // `@T<id>` test to `.consort/test-run.jsonl` for the dashboard, and prints the backend diagnostics
      // (consort-backend-diagnostics.ts) when the suite fails.
      reporters: ["default", "./consort-vitest-reporter.ts"],
      include: ["src/**/*.test.{ts,tsx}", "tests/**/*.test.{ts,tsx}"],
      exclude: [...configDefaults.exclude, "tests/e2e/**"],
      css: false,
    },
  };
});
