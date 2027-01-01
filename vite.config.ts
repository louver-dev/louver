import ultraciteFormat from "ultracite/oxfmt";
import { configDefaults, defineConfig } from "vite-plus";
import { spock } from "vitest-spock/node";

import { ignorePatterns, lint } from "./lint.config.ts";

const buildWorker = "vp run worker";

const inEveryProject = { allowOnly: false, maxWorkers: "50%" };

const readsStyles = { css: { include: /styles\.css\?raw$/u } };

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
    entry: ["src/{errors,flag,http,index,louver,public-store}.ts"],
    fixedExtension: false,
    platform: "neutral",
    sourcemap: true,
    workspace: ["packages/{effect,js,react}"],
  },
  run: {
    tasks: {
      check: { cache: false, command: "vp check --continue-on-error" },
      demo: {
        cache: false,
        command: [buildWorker, "vpx apps/worker/test/demo.run.ts"],
      },
      dev: { cache: false, command: "vpx apps/worker/test/dev.run.ts" },
      docker: {
        cache: false,
        command: [
          buildWorker,
          "docker build --file infra/docker/Dockerfile --tag louver:local .",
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
        command: [buildWorker, "vpx fuzz/test/fuzz.run.ts"],
      },
      migrations: {
        cache: false,
        command: "vpx packages/db/migrations.run.ts",
      },
      protocol: {
        cache: false,
        command: "vpx packages/api/protocol.run.ts",
      },
      quality: {
        cache: false,
        dependsOn: ["check", "fallow", "styles"],
        command: [
          "semguard check --no-server",
          "vp run migrations",
          "vp run protocol",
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
        command: "spock check spec",
      },
      "spock:lint": {
        command: ["spock fmt --check spec", "spock lint spec"],
      },
      "spock:prove": {
        command: "spock prove spec --model any_number --timeout 60",
      },
      styles: { command: 'stylelint "{apps,packages}/**/*.css"' },
      "test:changed": { cache: false, command: "vp test run --changed" },
      "web-guidance": {
        cache: false,
        command: "DISABLE_TELEMETRY=1 modern-web-guidance",
      },
      worker: { command: "vp build apps/worker" },
    },
  },
  staged: {
    "{package.json,pnpm-workspace.yaml}": () => "vp install --frozen-lockfile",
    "*.css": "stylelint",
    "spec/**/*.spock": ["spock fmt", () => "vp run spock"],
    "*": [
      "vp check --fix",
      () => "fallow --fail-on-findings --no-cache --quiet",
      () => "semguard check --no-server",
      () =>
        "vp test run --project=unit test/mirror.test.ts test/near-copies.test.ts",
    ],
  },
  test: {
    ...inEveryProject,
    forceRerunTriggers: [
      ...configDefaults.forceRerunTriggers,
      "**/.semguard/**",
      "**/apps/dashboard/{client-files.ts,index.html}",
      "**/apps/{dashboard,worker}/{src/**,.env.schema}",
      "**/infra/docker/**",
      "**/packages/js/test/setup/{browser.config,server}.ts",
      "**/packages/{i18n,ui}/src/**",
      "**/semguard.toml",
      "**/spec/**",
    ],
    projects: [
      {
        test: {
          exclude: [
            ...configDefaults.exclude,
            "**/*.{browser,integration,isolated}.test.{ts,tsx}",
          ],
          include: ["{apps,packages}/**/*.test.{ts,tsx}", "test/**/*.test.ts"],
          isolate: false,
          ...readsStyles,
          name: "unit",
        },
      },
      {
        test: {
          include: [
            "{apps,packages}/**/*.isolated.test.{ts,tsx}",
            "test/**/*.isolated.test.ts",
          ],
          name: "isolated",
        },
      },
      {
        extends: "packages/js/test/setup/browser.config.ts",
        test: {
          ...inEveryProject,
          include: ["{apps,packages}/**/*.browser.test.{ts,tsx}"],
          name: "browser",
        },
      },
      {
        plugins: [spock({ rootDir: import.meta.dirname })],
        test: {
          include: [
            "packages/**/*.integration.test.{ts,tsx}",
            "test/**/*.integration.test.ts",
          ],
          isolate: false,
          ...readsStyles,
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
