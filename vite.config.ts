import ultraciteFormat from "ultracite/oxfmt";
import { configDefaults, defineConfig } from "vite-plus";
import { spock } from "vitest-spock/node";

import { ignorePatterns, lint } from "./lint.config.ts";

const buildWorker = "vp build apps/worker";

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
      demo: {
        cache: false,
        command: [buildWorker, "vpx apps/worker/test/demo.run.ts"],
      },
      dev: { cache: false, command: "vpx apps/worker/test/dev.run.ts" },
      docker: {
        cache: false,
        command: [
          buildWorker,
          "docker build --file infra/docker/Dockerfile --tag louver .",
        ],
      },
      e2e: {
        cache: false,
        command: [buildWorker, "vp run @louver/e2e#test"],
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
        command: [buildWorker, "vpx e2e/test/fuzz/fuzz.run.ts"],
      },
      migrations: {
        cache: false,
        command: "vpx packages/db/migrations.run.ts",
      },
      quality: {
        cache: false,
        command: [
          "vp check --continue-on-error",
          "vp run fallow",
          "semguard check --no-server",
          "vp run spock",
          "vp run migrations",
          "vp run settings",
          "vp pack",
        ],
      },
      ready: { cache: false, command: ["vp run quality", "vp test run"] },
      settings: {
        cache: false,
        command: [
          "vp run @louver/worker#typegen",
          "git diff --exit-code apps/worker/src/env.gen.ts",
        ],
      },
      spock: {
        cache: false,
        command: [
          "spock fmt --check spec",
          "spock lint spec",
          "spock prove spec --model any_number --timeout 60",
          "spock check spec",
        ],
      },
      "sdk-key": { cache: false, command: "vpx infra/cli.run.ts sdk-key" },
      setup: { cache: false, command: "vpx infra/cli.run.ts setup" },
      "test:changed": { cache: false, command: "vp test run --changed" },
      "web-guidance": {
        cache: false,
        command: "DISABLE_TELEMETRY=1 modern-web-guidance",
      },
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
          ],
          include: ["{apps,packages}/**/*.test.{ts,tsx}", "test/**/*.test.ts"],
          name: "unit",
        },
      },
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
          name: "worker",
        },
      },
    ],
  },
});
