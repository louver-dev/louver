import ultraciteFormat from "ultracite/oxfmt";
import { configDefaults, defineConfig } from "vite-plus";
import { spock } from "vitest-spock/node";

import { ignored, lint } from "./lint/config.ts";

export default defineConfig({
  lint,
  fmt: { ...ultraciteFormat, ignorePatterns: ignored },
  pack: {
    dts: { generator: "tsrs" },
    entry: [
      "src/{embedded,id,index,management,postgres,store,text}.ts",
      "src/sqlite/*.ts",
    ],
    fixedExtension: false,
    platform: "neutral",
    sourcemap: true,
    workspace: ["packages/{client,louver,mcp,react}"],
  },
  run: {
    tasks: {
      check: {
        cache: false,
        command: [
          "vp check --continue-on-error",
          "vpx lint/check-workspaces.ts",
        ],
      },
      fallow: {
        cache: false,
        command: [
          "fallow --fail-on-issues --no-cache --quiet",
          "fallow health --css --fail-on-issues --no-cache --quiet",
          "fallow security --fail-on-issues --no-cache --quiet",
        ],
      },
      migrations: {
        cache: false,
        command: "vpx packages/db/scripts/migrations.ts",
      },
      ready: {
        cache: false,
        command: [
          "vp run check",
          "vp run fallow",
          "vp run semguard",
          "vp run spock",
          "vp run tla",
          "vp run migrations",
          "vp run settings",
          "vp run rules:off",
          "vp pack",
          "vp test run",
        ],
      },
      "rules:off": { cache: false, command: "vpx lint/rules-off.ts" },
      semguard: { cache: false, command: "semguard check --no-server" },
      settings: {
        cache: false,
        command: [
          "vp run @louver/worker#typegen",
          "git diff --exit-code apps/worker/src/env.gen.ts",
        ],
      },
      skills: { cache: false, command: "intent list" },
      spock: { cache: false, command: "vpx lint/check-spock.ts" },
      "test:changed": { cache: false, command: "vp test run --changed" },
      tla: { cache: false, command: "vpx lint/check-tla.ts" },
      "web-guidance": {
        cache: false,
        command: "DISABLE_TELEMETRY=1 modern-web-guidance",
      },
    },
  },
  staged: {
    "{package.json,pnpm-workspace.yaml}": () => "vp install --frozen-lockfile",
    "*": ["vp check --fix", () => "semguard check --no-server"],
  },
  test: {
    allowOnly: false,
    forceRerunTriggers: [
      ...configDefaults.forceRerunTriggers,
      "**/.semguard/**",
      "**/lint/**",
      "**/semguard.toml",
      "**/spec/**",
    ],
    maxWorkers: "30%",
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
          include: [
            "{apps,packages}/**/*.integration.test.{ts,tsx}",
            "test/**/*.integration.test.ts",
          ],
          name: "integration",
        },
      },
      {
        test: {
          globalSetup: "infra/test/setup/build-worker.ts",
          include: ["infra/test/*.integration.test.ts"],
          name: "infra",
        },
      },
    ],
  },
});
