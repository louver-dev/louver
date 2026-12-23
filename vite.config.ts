import ultraciteFormat from "ultracite/oxfmt";
import { configDefaults, defineConfig } from "vite-plus";
import type { Rolldown } from "vite-plus";
import { spock } from "vitest-spock/node";

import { ignored, lint } from "./lint/config.ts";

const packageRoot = /^.*\/packages\/[^/]+\//u;

const tildeOfImporter: Rolldown.Plugin = {
  name: "tilde-of-importer",
  resolveId: {
    filter: { id: /^~\//u },
    handler(id, importer) {
      const [root] = packageRoot.exec(importer ?? "") ?? [];

      return root === undefined
        ? null
        : this.resolve(`${root}src/${id.slice(2)}`, importer);
    },
    order: "pre",
  },
};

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
    inputOptions: (options) => ({
      ...options,
      plugins: [tildeOfImporter, options.plugins],
    }),
    platform: "neutral",
    sourcemap: true,
    workspace: ["packages/{client,louver,mcp,react}"],
  },
  resolve: { tsconfigPaths: true },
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
      spock: { cache: false, command: "spock check spec" },
      "test:changed": { cache: false, command: "vp test run --changed" },
      "web-guidance": {
        cache: false,
        command: "DISABLE_TELEMETRY=1 modern-web-guidance",
      },
    },
  },
  staged: {
    "{package.json,pnpm-workspace.yaml}": () => "vp install --frozen-lockfile",
    "*": [
      "vp check --fix",
      () => "semguard check --no-server",
      () => "vp test run test/mirror.test.ts",
    ],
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
          include: ["infra/test/**/*.integration.test.ts"],
          name: "infra",
        },
      },
    ],
  },
});
