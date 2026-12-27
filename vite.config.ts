import ultraciteFormat from "ultracite/oxfmt";
import { configDefaults, defineConfig } from "vite-plus";
import { spock } from "vitest-spock/node";

import { ignorePatterns, lint } from "./lint.config.ts";

const changesItsProcess = "apps/dashboard/test/server/base-path.test.ts";

export default defineConfig({
  lint,
  fmt: {
    ...ultraciteFormat,
    ignorePatterns,
    sortTailwindcss: {
      functions: ["cn"],
      stylesheet: "packages/ui/src/styles.css",
    },
  },
  pack: {
    dts: { generator: "tsrs" },
    entry: [
      "src/{id,index,management,postgres,store,text}.ts",
      "src/sqlite/*.ts",
    ],
    fixedExtension: false,
    platform: "neutral",
    sourcemap: true,
    workspace: ["packages/{client,effect,mcp,react}"],
  },
  run: {
    tasks: {
      check: { cache: false, command: "vp check --continue-on-error" },
      demo: {
        cache: false,
        dependsOn: ["worker"],
        command: "vpx apps/worker/test/demo.run.ts",
      },
      dev: { cache: false, command: "vpx apps/worker/test/dev.run.ts" },
      docker: {
        cache: false,
        dependsOn: ["worker"],
        command:
          "docker build --file infra/docker/Dockerfile --tag louver:local .",
      },
      e2e: {
        cache: false,
        dependsOn: ["worker"],
        command: "vp run @louver/e2e#test",
      },
      fallow: {
        cache: false,
        command: [
          "fallow --fail-on-findings --no-cache --quiet",
          "fallow health --css --fail-on-findings --no-cache --quiet",
          "fallow security --fail-on-findings --no-cache --quiet",
        ],
      },
      fuzz: {
        cache: false,
        dependsOn: ["worker"],
        command: "vpx e2e/test/fuzz/fuzz.run.ts",
      },
      migrations: {
        cache: false,
        command: "vpx packages/db/migrations.run.ts",
      },
      quality: {
        cache: false,
        dependsOn: ["check", "fallow"],
        command: [
          "semguard check --no-server",
          "vp run migrations",
          "vp run settings",
          "vp pack",
        ],
      },
      ready: {
        cache: false,
        dependsOn: ["quality", "spock"],
        command: "vp test run",
      },
      settings: {
        cache: false,
        command: [
          "vp run @louver/worker#typegen",
          "git diff --exit-code apps/worker/src/env.gen.ts",
        ],
      },
      spock: {
        dependsOn: ["spock:lint", "spock:prove"],
        command: "spock fmt --check spec",
      },
      "spock:lint": { command: "spock lint spec" },
      "spock:prove": {
        command: [
          "spock prove spec --model any_number --timeout 60",
          "spock check spec",
        ],
      },
      "test:changed": { cache: false, command: "vp test run --since-last-run" },
      "web-guidance": {
        cache: false,
        command: "DISABLE_TELEMETRY=1 modern-web-guidance",
      },
      worker: { command: "vp build apps/worker" },
    },
  },
  staged: {
    "{package.json,pnpm-workspace.yaml}": () => "vp install --frozen-lockfile",
    "spec/**/*.spock": ["spock fmt", () => "vp run spock"],
    "*": [
      "vp check --fix",
      () => "fallow --fail-on-findings --no-cache --quiet",
      () => "semguard check --no-server",
      () => "vp test run test/mirror.test.ts test/near-copies.test.ts",
    ],
  },
  test: {
    allowOnly: false,
    forceRerunTriggers: [
      ...configDefaults.forceRerunTriggers,
      "**/.semguard/**",
      "**/apps/dashboard/{client-files.ts,index.html}",
      "**/apps/{dashboard,worker}/{src/**,.env.schema}",
      "**/infra/docker/**",
      "**/packages/{i18n,ui}/src/**",
      "**/semguard.toml",
      "**/spec/**",
    ],
    maxWorkers: "50%",
    projects: [
      {
        test: {
          exclude: [
            ...configDefaults.exclude,
            "**/*.integration.test.{ts,tsx}",
            changesItsProcess,
          ],
          include: ["{apps,packages}/**/*.test.{ts,tsx}", "test/**/*.test.ts"],
          isolate: false,
          name: "unit",
        },
      },
      { test: { include: [changesItsProcess], name: "process" } },
      {
        plugins: [spock({ rootDir: import.meta.dirname })],
        test: {
          globalSetup: "packages/db/test/setup/start-postgres.ts",
          include: [
            "packages/**/*.integration.test.{ts,tsx}",
            "test/**/*.integration.test.ts",
          ],
          isolate: false,
          name: "integration",
        },
      },
      {
        plugins: [spock({ rootDir: import.meta.dirname })],
        test: {
          globalSetup: "infra/test/setup/build-worker.ts",
          include: ["{apps,infra}/**/*.integration.test.{ts,tsx}"],
          name: "app",
        },
      },
    ],
  },
});
