interface Zone {
  readonly files: string[];
  readonly excludeFiles?: string[];
}

const withoutEffect = ["packages/{core,client,react}/**"];
const docs = ["apps/docs/**"];
const tooling = ["lint/**", "test/**", "*.config.ts"];

export const zones = {
  bucket: { files: ["packages/core/src/evaluate/bucket.ts"] },
  docs: { files: docs },
  effect: {
    excludeFiles: [...withoutEffect, ...docs],
    files: ["{apps,infra,packages}/**", ...tooling],
  },
  publicApi: { files: ["packages/{client,louver,mcp,react}/src/**"] },
  published: { files: ["packages/{louver,effect-ui,mcp}/src/**"] },
  react: { files: ["packages/react/**", ...docs] },
  tooling: { files: tooling },
  tests: { files: ["**/test/**", "**/*.test.{ts,tsx}"] },
  withoutEffect: { files: withoutEffect },
} satisfies Record<string, Zone>;

export const samples = {
  api: "packages/api/src/flag.ts",
  auth: "packages/auth/src/flag.ts",
  bucket: "packages/core/src/evaluate/bucket.ts",
  config: "vite.config.ts",
  contracts: "packages/contracts/src/ruleset/flag.ts",
  core: "packages/core/src/flag.ts",
  "core tests": "packages/core/test/flag.test.ts",
  dashboard: "apps/dashboard/src/page.ts",
  db: "packages/db/src/flag.ts",
  docs: "apps/docs/src/page.tsx",
  "effect-ui": "packages/effect-ui/src/flag.ts",
  infra: "infra/flag.ts",
  louver: "packages/louver/src/flag.ts",
  mcp: "packages/mcp/src/flag.ts",
  react: "packages/react/src/flag.tsx",
  "react tests": "packages/react/test/flag.test.tsx",
  rpc: "packages/rpc/src/flag.ts",
  server: "packages/server/src/flag.ts",
  "server tests": "packages/server/test/flag.test.ts",
  "test helper": "packages/server/test/setup/database.ts",
  worker: "apps/worker/src/index.ts",
};

export type ZoneName = keyof typeof samples;

export interface Reason {
  readonly reason: string;
  readonly rules: readonly string[];
  readonly zones?: readonly ZoneName[];
}
